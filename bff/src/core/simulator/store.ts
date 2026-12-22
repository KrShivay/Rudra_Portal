import { requestGeoJson } from "../../platform/request-geo.js";
import { resolveDueNetwork } from "./network.js";
import { resolveDueCms } from "./cms.js";
import { resolveDueLic } from "./insurance.js";
import { resolveDuePg } from "./pg.js";
import { pgCredit } from "./pg-transfer-money.js";
import { createHash, randomUUID } from "node:crypto";
import postgres from "postgres";
import { z } from "zod";
import { requestHash as hashEdit } from "../../platform/idempotency.js";
import { ApplicationError } from "../../platform/errors.js";
import {
  listTransactionsQuerySchema,
  type CreateTransaction,
  type DecideTransaction,
  type StatementQuery,
  type updateCreditRequestSchema,
} from "../contract/schemas.js";
import type { Scenario, ScenarioRule } from "../contract/simulator-control.js";
import type { SimulatorConfig } from "./config.js";
import { decodeCursor, encodeCursor, requestHash, selectScenario } from "./helpers.js";

import type { CreateDeviceBooking } from "../contract/devices.js";
import { prepareDeviceBooking, recordDeviceBooking } from "./devices.js";
import { prepareAeps, simulateAepsResult } from "./aeps.js";
import { acceptedBbpsQuote } from "./bbps.js";
import { finalizeBcSuccess, prepareBc, recordBc } from "./bc.js";
import { mismatchedRechargePlan } from "./recharge.js";
import {
  prepareSettlement,
  recordSettlement,
  settlementLimitExceeded,
  settlementResult,
} from "./settlement.js";

const fail = (reason: string, status: number, code: string, message: string): never => {
  throw new ApplicationError(status, code, message, { reason });
};
type Row = postgres.Row;
const paymentDirection = (service: string, amount: number, aepsKind?: string) =>
  service === "aeps" && aepsKind !== "cash_deposit" ? (amount === 0 ? 0 : 1) : -1;
const simulatorRef = () => `SIMREF${Date.now()}${Math.floor(Math.random() * 100000)}`;
const iso = (v: unknown) => (v == null ? null : new Date(v as string).toISOString());
const listCursorSchema = z.tuple([listTransactionsQuerySchema.shape.updatedFrom, z.uuid()]);
function view(r: Row) {
  const bbpsResult =
    r.service === "bbps" && r.partner_ref
      ? { ...r.result, bbpsRef: r.partner_ref, approvalRef: `APP-${r.id}` }
      : undefined;
  return {
    id: r.id,
    clientRef: r.client_ref,
    agentId: r.agent_id,
    service: r.service,
    amount: Number(r.amount),
    state: r.state,
    reason: r.reason_code ? { code: r.reason_code, message: r.reason_message } : null,
    partnerRef: r.partner_ref,
    result:
      r.service === "recharge" && r.partner_ref
        ? { operatorRef: r.partner_ref }
        : (bbpsResult ??
          (r.service === "bbps" ||
          ((r.service === "aeps" || r.service === "settlement") && r.state === "pending")
            ? null
            : r.result)),
    ...(r.aeps_kind === "withdrawal" &&
      r.state === "failed" &&
      r.reason_code === "PARTNER_DECLINED" && {
        handoff: { service: "upi_cash_withdrawal", amount: Number(r.amount) },
      }),
    createdAt: iso(r.created_at),
    updatedAt: iso(r.updated_at),
    completedAt: iso(r.completed_at),
    reversedAt: iso(r.reversed_at),
  };
}

export function createSimulatorStore(config: SimulatorConfig) {
  const sql = postgres(config.SIM_DATABASE_URL, { max: config.SIM_DB_POOL_MAX });
  const wallet = (r: Row) => ({
    agentId: r.agent_id,
    currency: "INR",
    balance: Number(r.balance),
    held: Number(r.held),
    available: Number(r.balance) - Number(r.held),
    asOf: new Date().toISOString(),
  });
  async function ensureWallet(tx: postgres.TransactionSql, agentId: string) {
    if (config.SIM_AUTO_WALLETS)
      await tx`insert into wallets (agent_id,balance) values (${agentId},${config.SIM_OPENING_BALANCE}) on conflict do nothing`;
    const [row] = await tx`select * from wallets where agent_id=${agentId} for update`;
    if (!row)
      return fail("SIM_WALLET_AGENT_ROW_MISSING", 404, "WALLET_NOT_FOUND", "Wallet not found");
    return row;
  }
  async function ledger(tx: postgres.TransactionSql, row: Row, balance: number, reverse = false) {
    const direction =
      paymentDirection(row.service, Number(row.amount), row.aeps_kind) * (reverse ? -1 : 1);
    const walletDirection = direction > 0 ? "credit" : "debit";
    const partnerDirection = direction > 0 ? "debit" : "credit";
    const at = new Date();
    await tx`insert into ledger_entries (transaction_id,account,direction,amount,balance_after,narration,at) values (${row.id},${"wallet:" + row.agent_id},${walletDirection},${Number(row.amount)},${balance},${reverse ? "Reversal" : "Payment"},${at}), (${row.id},${"partner:" + row.service},${partnerDirection},${Number(row.amount)},null,${reverse ? "Reversal" : "Payment"},${at})`;
  }
  async function getWallet(agentId: string) {
    return sql.begin(async (tx) => wallet(await ensureWallet(tx, agentId)));
  }
  async function createCredit(
    tx: postgres.TransactionSql,
    input: Extract<CreateTransaction, { service: "credit" }>,
    hash: string,
  ) {
    await ensureWallet(tx, input.agentId);
    const { accountRef, mode, utr = null, wallet = "main" } = input.details;
    const id = randomUUID();
    const now = new Date();
    let reason = now.getTime() > Date.parse(input.deadline) ? "DEADLINE_EXCEEDED" : null;
    if (!reason && utr !== null) {
      await tx`select pg_advisory_xact_lock(hashtextextended(${`credit:${accountRef}:${utr}`}, 0))`;
      const [duplicate] =
        await tx`select 1 from transactions where service='credit' and credit_account_ref=${accountRef} and credit_utr=${utr} and state in ('pending','success') limit 1`;
      if (duplicate) reason = "DUPLICATE_UTR";
    }
    // The required scenario column distinguishes cash at approval without storing the details.
    const scenario = mode === "cash" ? "credit_cash" : "credit";
    const [row] =
      await tx`insert into transactions (geo,id,client_ref,agent_id,service,amount,request_hash,state,reason_code,reason_message,deadline,scenario,credit_account_ref,credit_utr,credit_deposit_date,credit_wallet,created_at,updated_at,completed_at) values (${requestGeoJson(tx)},${id},${input.clientRef},${input.agentId},'credit',${input.amount},${hash},${reason ? "failed" : "pending"},${reason},${reason},${input.deadline},${scenario},${accountRef},${utr},${input.details.depositDate},${wallet},${now},${now},${reason ? now : null}) returning *`;
    if (!row) throw new Error("Insert failed");
    await tx`insert into changes (transaction_id,at) values (${id},${now})`;
    return { transaction: view(row), replayed: false, latencyMs: 0 };
  }
  async function publishDmtBatch(tx: postgres.TransactionSql, id: string, now: Date) {
    const rows = await tx`select t.*, d.amount as principal from transactions t
      join dmt_transfers d on d.transaction_id=t.id
      where dmt_parent_id=${id} order by dmt_chunk_index`;
    const chunks = rows.map((row) => ({
      id: row.id,
      amount: Number(row.principal),
      fee: Number(row.amount) - Number(row.principal),
      reference: row.partner_ref ?? `DMT-${row.id}`,
      state: row.state,
      reasonCode: row.reason_code,
      completedAt: iso(row.completed_at),
    }));
    const successful = rows.find((row) => row.state === "success");
    const reversed = rows.find((row) => row.state === "reversed");
    const state = rows.some((row) => row.state === "pending")
      ? "pending"
      : successful
        ? "success"
        : reversed
          ? "reversed"
          : "failed";
    const bankRef = successful?.partner_ref ?? reversed?.partner_ref ?? null;
    const reason =
      state === "failed" ? rows[0]?.reason_code : state === "reversed" ? "PARTNER_REVERSED" : null;
    const [row] = await tx`update transactions set state=${state}, reason_code=${reason},
      reason_message=${reason}, partner_ref=${bankRef}, result=${tx.json({
        chunks,
        ...(bankRef && { bankRef, utr: (successful ?? reversed)?.result?.utr }),
      })}, completed_at=${state === "pending" ? null : now},
      reversed_at=${state === "reversed" ? now : null}, updated_at=${now}
      where id=${id} returning *`;
    await tx`insert into changes (transaction_id,at) values (${id},${now})`;
    return row!;
  }

  async function createDmtBatch(
    tx: postgres.TransactionSql,
    input: Extract<CreateTransaction, { service: "bc" }>,
    bc: Awaited<ReturnType<typeof prepareBc>>,
    hash: string,
    selected: ScenarioRule,
    explicitScenario: boolean,
    wallet: Row,
    now: Date,
  ) {
    const id = randomUUID();
    let balance = Number(wallet.balance);
    let held = Number(wallet.held);
    const blocked =
      now.getTime() > Date.parse(input.deadline)
        ? "DEADLINE_EXCEEDED"
        : balance - held < input.amount
          ? "INSUFFICIENT_BALANCE"
          : bc.limitExceeded
            ? "LIMIT_EXCEEDED"
            : null;
    const chunks = bc.chunks!;
    const partial =
      !explicitScenario &&
      chunks.length > 1 &&
      String(bc.beneficiary?.account_masked).endsWith("73");
    const due = new Date(now.getTime() + selected.pendingMs);
    await tx`insert into transactions
      (geo,id,client_ref,agent_id,service,amount,request_hash,state,deadline,scenario,created_at,updated_at)
      values (${requestGeoJson(tx)},${id},${input.clientRef},${input.agentId},'bc',${input.amount},${hash},'pending',
        ${input.deadline},'dmt_batch',${now},${now})`;
    for (const [index, chunk] of chunks.entries()) {
      // Derive a UUID from the parent client reference and ordinal for partner idempotency.
      const hex = createHash("sha256")
        .update(`dmt:${input.agentId}:${input.clientRef}:${index}`)
        .digest("hex");
      const childId = `${hex.slice(0, 8)}-${hex.slice(8, 12)}-8${hex.slice(13, 16)}-8${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
      const scenario: Scenario =
        partial && index === 1
          ? "pending_success"
          : partial && index === 2
            ? "failure"
            : selected.scenario;
      const reason = blocked ?? (scenario === "failure" ? "PARTNER_DECLINED" : null);
      const pending =
        !reason && ["pending_success", "pending_failure", "timeout"].includes(scenario);
      const state = reason ? "failed" : pending ? "pending" : "success";
      const total = chunk.amount + chunk.fee;
      const [child] = await tx`insert into transactions
        (geo,id,client_ref,agent_id,service,amount,request_hash,state,reason_code,reason_message,
         partner_ref,deadline,scenario,resolve_at,reverse_at,created_at,updated_at,completed_at,
         dmt_parent_id,dmt_chunk_index)
        values (${requestGeoJson(tx)},${childId},${childId},${input.agentId},'bc',${total},${hash},${state},
          ${reason},${reason},${`DMT-${childId}`},${input.deadline},${scenario},${pending ? due : null},
          ${state === "success" && scenario === "reversal" ? due : null},${now},${now},${pending ? null : now},
          ${id},${index}) returning *`;
      await recordBc(tx, child!, { ...bc, transferAmount: chunk.amount, quoteRef: null }, childId);
      if (pending) held += total;
      if (state === "success") {
        balance -= total;
        await ledger(tx, child!, balance);
      }
    }
    await tx`update dmt_quotes set used_by=${input.clientRef} where ref=${bc.quoteRef}`;
    await tx`update wallets set balance=${balance}, held=${held}, updated_at=${now}
      where agent_id=${input.agentId}`;
    return {
      transaction: view(await publishDmtBatch(tx, id, now)),
      replayed: false,
      latencyMs: selected.latencyMs,
    };
  }

  async function create(
    input:
      | CreateTransaction
      | {
          service: "devices";
          details: CreateDeviceBooking;
          clientRef: string;
          agentId: string;
          amount: number;
          deadline: string;
        },
  ) {
    const hash = requestHash(
      input.service === "devices"
        ? {
            ...input,
            details: {
              modelId: input.details.modelId,
              quantity: input.details.quantity,
              address: input.details.address,
            },
          }
        : input,
    );
    const agentId =
      input.service === "settlement" || input.service === "devices"
        ? input.agentId.toLowerCase()
        : input.agentId;
    const replay = (r: Row) => {
      if (r.request_hash !== hash || r.agent_id !== agentId)
        return fail(
          "SIM_TRANSACTION_CREATE_REPLAY_REQUEST_MISMATCH",
          409,
          "IDEMPOTENCY_CONFLICT",
          "Idempotency conflict",
        );
      return { transaction: view(r), replayed: true, latencyMs: 0 };
    };
    try {
      return await sql.begin(async (tx) => {
        // Serialize feed writers through commit so sequence order is commit order.
        await tx`select pg_advisory_xact_lock(726115402)`;
        // Serialize all uses of a client reference, including different agents.
        await tx`select pg_advisory_xact_lock(hashtextextended(${input.clientRef}, 0))`;
        const [existing] = await tx`select * from transactions where client_ref=${input.clientRef}`;
        if (existing) return replay(existing);
        if (input.service === "credit") return createCredit(tx, input, hash);
        // Validates sender, beneficiary and quote; HTTP errors here create nothing.
        const bc = input.service === "bc" ? await prepareBc(tx, input) : undefined;
        const settlement =
          input.service === "settlement" ? await prepareSettlement(tx, input) : undefined;
        const device =
          input.service === "devices" ? prepareDeviceBooking(input.details) : undefined;
        const payoutAmount = settlement?.kind === "payout" ? settlement.transferAmount : null;
        const aepsKind = input.service === "aeps" ? input.details.kind : null;
        const bbps = input.service === "bbps" ? await acceptedBbpsQuote(tx, input) : undefined;
        const direction = paymentDirection(input.service, input.amount, aepsKind ?? undefined);
        const [rule] =
          direction === 0
            ? []
            : await tx`select * from scenario_rules where (agent_id is null or agent_id=${input.agentId}) and (service is null or service=${input.service}) order by id desc limit 1 for update`;
        const selected = selectScenario(
          rule
            ? [
                {
                  scenario: rule.scenario,
                  pendingMs: rule.pending_ms,
                  latencyMs: rule.latency_ms,
                } as ScenarioRule,
              ]
            : [],
          input.agentId,
          input.service,
          // Amount-triggered scenarios use the principal for quoted payments.
          bbps?.billAmount ??
            payoutAmount ??
            bc?.verificationTrigger ??
            (bc?.transferAmount || input.amount),
        );
        if (rule?.remaining != null) {
          if (rule.remaining === 1) await tx`delete from scenario_rules where id=${rule.id}`;
          else await tx`update scenario_rules set remaining=remaining-1 where id=${rule.id}`;
        }
        if (selected.scenario === "unavailable") return { unavailable: true as const };
        const bankName =
          input.service === "aeps" ? await prepareAeps(tx, input, config.SIM_AEPS_CONFIG) : null;
        const w = await ensureWallet(tx, input.agentId);
        const now = new Date();
        if (input.service === "bc" && bc?.chunks && bc.chunks.length > 1)
          return createDmtBatch(tx, input, bc, hash, selected, Boolean(rule), w, now);
        const expired = now.getTime() > Date.parse(input.deadline);
        const insufficient = direction < 0 && Number(w.balance) - Number(w.held) < input.amount;
        const payoutLimitExceeded =
          payoutAmount !== null &&
          (await settlementLimitExceeded(tx, input.agentId, payoutAmount, now));
        const failed =
          expired ||
          insufficient ||
          bc?.limitExceeded ||
          payoutLimitExceeded ||
          (settlement?.kind === "verify" && settlement.declined) ||
          selected.scenario === "failure" ||
          (input.service === "aeps" &&
            input.details.kind === "withdrawal" &&
            input.details.aadhaar.endsWith("0013")) ||
          (input.service === "recharge" && mismatchedRechargePlan(input.details, input.amount)) ||
          (input.service === "bbps" && !bbps);
        const pending =
          !failed && ["pending_success", "pending_failure", "timeout"].includes(selected.scenario);
        const state = failed ? "failed" : pending ? "pending" : "success";
        const reason = expired
          ? "DEADLINE_EXCEEDED"
          : insufficient && !payoutLimitExceeded
            ? "INSUFFICIENT_BALANCE"
            : payoutLimitExceeded || bc?.limitExceeded
              ? "LIMIT_EXCEEDED"
              : failed
                ? "PARTNER_DECLINED"
                : null;
        const id = randomUUID();
        const due = new Date(now.getTime() + selected.pendingMs);
        const aepsResult =
          input.service === "aeps" && bankName && !failed
            ? simulateAepsResult(input.details, bankName, input.amount, simulatorRef(), now)
            : null;
        const settlementOutcome =
          settlement && !failed ? settlementResult(settlement, simulatorRef(), id) : null;
        const bbpsAmounts = bbps && !failed ? { billAmount: bbps.billAmount, fee: bbps.fee } : null;
        const result = aepsResult ?? settlementOutcome ?? bbpsAmounts;
        const partnerRef =
          state === "success"
            ? (settlementOutcome?.bankRef ?? aepsResult?.rrn ?? simulatorRef())
            : null;
        const [inserted] =
          await tx`insert into transactions (geo,id,client_ref,agent_id,service,amount,request_hash,state,reason_code,reason_message,partner_ref,result,deadline,scenario,resolve_at,reverse_at,created_at,updated_at,completed_at,settlement_transfer_amount,aeps_kind) values (${requestGeoJson(tx)},${id},${input.clientRef},${input.agentId},${input.service},${input.amount},${hash},${state},${reason},${reason},${partnerRef},${result ? tx.json(result) : null},${input.deadline},${selected.scenario},${pending ? due : null},${state === "success" && selected.scenario === "reversal" ? due : null},${now},${now},${state === "pending" ? null : now},${payoutAmount},${aepsKind}) returning *`;
        if (!inserted) throw new Error("Insert failed");
        const row = bc ? await recordBc(tx, inserted, bc, input.clientRef) : inserted;
        if (settlement) await recordSettlement(tx, row, settlement);
        if (device && input.service === "devices")
          await recordDeviceBooking(tx, id, device, input.details);
        if (pending && direction < 0)
          await tx`update wallets set held=held+${input.amount},updated_at=${now} where agent_id=${input.agentId}`;
        if (state === "success" && direction !== 0) {
          const balance = Number(w.balance) + direction * input.amount;
          await tx`update wallets set balance=${balance},updated_at=${now} where agent_id=${input.agentId}`;
          await ledger(tx, row, balance);
        }
        await tx`insert into changes (transaction_id,at) values (${id},${now})`;
        return { transaction: view(row), replayed: false, latencyMs: selected.latencyMs };
      });
    } catch (error) {
      if (error instanceof postgres.PostgresError && error.code === "23505") {
        const [row] = await sql`select * from transactions where client_ref=${input.clientRef}`;
        if (row) return replay(row);
      }
      throw error;
    }
  }
  async function updateCredit(id: string, input: z.infer<typeof updateCreditRequestSchema>) {
    const { agentId, clientRef, depositDate, utr } = input;
    const hash = hashEdit(input);
    await sql.begin(async (tx) => {
      // Use the same lock order as credit creates and decisions.
      await tx`select pg_advisory_xact_lock(726115402)`;
      const [edit] = await tx`select transaction_id, request_hash from credit_request_edits
        where agent_id=${agentId} and client_ref=${clientRef}`;
      if (edit) {
        if (edit.transaction_id !== id || edit.request_hash !== hash)
          fail(
            "SIM_CREDIT_DECISION_REPLAY_REQUEST_MISMATCH",
            409,
            "IDEMPOTENCY_CONFLICT",
            "Idempotency conflict",
          );
        return;
      }

      const [row] = await tx`select * from transactions
        where id=${id} and agent_id=${agentId} and service='credit' for update`;
      if (!row)
        return fail(
          "SIM_CREDIT_DECISION_REQUEST_ID_UNKNOWN",
          404,
          "TRANSACTION_NOT_FOUND",
          "Credit request not found",
        );
      if (row.state !== "pending")
        return fail(
          "SIM_CREDIT_DECISION_REQUEST_STATE_FINAL",
          409,
          "ALREADY_DECIDED",
          "Credit request already decided",
        );
      if (utr === null && row.scenario !== "credit_cash")
        return fail(
          "SIM_CREDIT_DECISION_BANK_UTR_MISSING",
          422,
          "VALIDATION_ERROR",
          "Bank transfers require a UTR",
        );
      if (utr !== null) {
        const [duplicate] = await tx`select 1 from transactions where service='credit'
          and credit_account_ref=${row.credit_account_ref} and credit_utr=${utr}
          and id<>${id} and state in ('pending','success') limit 1`;
        if (duplicate)
          return fail(
            "SIM_CREDIT_DECISION_UTR_ALREADY_USED",
            409,
            "DUPLICATE_UTR",
            "Reference already used for this account",
          );
      }

      await tx`insert into credit_request_edits
        (geo,client_ref,transaction_id,agent_id,request_hash,previous_utr,previous_deposit_date,utr,deposit_date)
        values (${requestGeoJson(tx)},${clientRef},${id},${agentId},${hash},${row.credit_utr},${row.credit_deposit_date},${utr},${depositDate})`;
      await tx`update transactions set credit_utr=${utr},credit_deposit_date=${depositDate},
        updated_at=clock_timestamp() where id=${id}`;
    });
  }

  async function decide(id: string, input: DecideTransaction) {
    return sql.begin(async (tx) => {
      // Use the same lock order as create: feed, transaction, then wallet.
      await tx`select pg_advisory_xact_lock(726115402)`;
      const [row] = await tx`select * from transactions where id=${id} for update`;
      if (!row)
        return fail(
          "SIM_CREDIT_UPDATE_TRANSACTION_ID_UNKNOWN",
          404,
          "TRANSACTION_NOT_FOUND",
          "Transaction not found",
        );
      if (row.service !== "credit")
        return fail(
          "SIM_CREDIT_UPDATE_TRANSACTION_WRONG_SERVICE",
          422,
          "VALIDATION_ERROR",
          "Only credit requests can be decided",
        );

      const approved = input.decision === "approve";
      const state = approved ? "success" : "failed";
      const reason = input.decision === "cancel" ? "CANCELLED" : (input.reasonCode ?? null);
      if (row.state !== "pending") {
        if (row.decided_by !== null && row.state === state && row.reason_code === reason)
          return view(row);
        return fail(
          "SIM_CREDIT_UPDATE_REQUEST_STATE_FINAL",
          409,
          "ALREADY_DECIDED",
          "Credit request already decided",
        );
      }

      const now = new Date();
      if (approved && row.credit_wallet === "pg") {
        await pgCredit(tx, row.agent_id, Number(row.amount), "PG wallet credit request");
      } else if (approved) {
        const [updatedWallet] =
          await tx`update wallets set balance=balance+${row.amount},updated_at=${now} where agent_id=${row.agent_id} returning balance`;
        await tx`insert into ledger_entries (transaction_id,account,direction,amount,balance_after,narration,at) values (${id},${"wallet:" + row.agent_id},'credit',${row.amount},${updatedWallet!.balance},'Wallet credit request',${now})`;
      }
      const partnerRef = approved && row.scenario !== "credit_cash" ? row.credit_utr : null;
      const [updated] =
        await tx`update transactions set state=${state},reason_code=${reason},reason_message=${reason},partner_ref=${partnerRef},decided_by=${input.decidedBy},decision_note=${input.note ?? null},updated_at=${now},completed_at=${now} where id=${id} returning *`;
      if (!updated) throw new Error("Update failed");
      await tx`insert into changes (transaction_id,at) values (${id},${now})`;
      return view(updated);
    });
  }
  async function list(query: z.output<typeof listTransactionsQuerySchema>) {
    const { service, updatedFrom, updatedTo, limit } = query;
    const window = Date.parse(updatedTo) - Date.parse(updatedFrom);
    if (window < 0 || window > 31 * 86_400_000)
      return fail(
        "SIM_TRANSACTION_LIST_DATE_WINDOW_INVALID",
        422,
        "VALIDATION_ERROR",
        "Invalid transaction window",
      );

    let cursor: z.infer<typeof listCursorSchema> | undefined;
    try {
      if (query.cursor !== undefined)
        cursor = listCursorSchema.parse(
          JSON.parse(Buffer.from(query.cursor, "base64url").toString("utf8")),
        );
    } catch {
      return fail(
        "SIM_TRANSACTION_LIST_CURSOR_DECODE_FAILED",
        422,
        "VALIDATION_ERROR",
        "Invalid cursor",
      );
    }
    const rows =
      await sql`select * from transactions where service=${service} and dmt_parent_id is null and updated_at >= ${updatedFrom}::timestamptz and updated_at <= ${updatedTo}::timestamptz ${cursor ? sql`and (updated_at,id) > (${cursor[0]}::timestamptz,${cursor[1]})` : sql``} order by updated_at,id limit ${limit + 1}`;
    const page = rows.slice(0, limit);
    const last = page.at(-1);
    return {
      items: page.map(view),
      nextCursor:
        rows.length > limit && last ? encodeCursor(last.updated_at.toISOString(), last.id) : null,
    };
  }
  async function resolveDue(now: Date) {
    return sql.begin(async (tx) => {
      // Serialize sequence allocation with creates and decisions through commit.
      await tx`select pg_advisory_xact_lock(726115402)`;
      const rows =
        await tx`select * from transactions where service <> 'credit' and ((state='pending' and resolve_at <= ${now}) or (state='success' and reverse_at <= ${now})) order by coalesce(resolve_at,reverse_at),id for update skip locked`;
      let resolved = 0;
      for (const row of rows) {
        const [w] = await tx`select * from wallets where agent_id=${row.agent_id} for update`;
        if (!w) throw new Error("Missing wallet");
        const amount = Number(row.amount);
        const direction = paymentDirection(row.service, amount, row.aeps_kind);
        if (row.state === "pending") {
          const failed = row.scenario === "pending_failure";
          const balance = Number(w.balance) + (failed ? 0 : direction * amount);
          if (direction < 0 || (!failed && direction > 0)) {
            const released = direction < 0 ? amount : 0;
            await tx`update wallets set balance=${balance}, held=held-${released}, updated_at=${now} where agent_id=${row.agent_id}`;
            if (!failed) await ledger(tx, row, balance);
          }
          const partnerRef = failed
            ? null
            : ((row.dmt_parent_id
                ? row.partner_ref
                : row.service === "settlement"
                  ? row.result?.bankRef
                  : row.result?.rrn) ?? simulatorRef());
          await tx`update transactions set state=${failed ? "failed" : "success"},reason_code=${failed ? "PARTNER_DECLINED" : null},reason_message=${failed ? "PARTNER_DECLINED" : null},partner_ref=${partnerRef},result=case when ${failed} then null else result end,resolve_at=null,updated_at=${now},completed_at=${now} where id=${row.id}`;
          if (!failed && row.service === "bc") await finalizeBcSuccess(tx, row.id);
        } else {
          const balance = Number(w.balance) - direction * amount;
          // A credit reversal may wait if the agent has already spent or held the funds.
          if (balance < Number(w.held)) continue;
          await tx`update wallets set balance=${balance},updated_at=${now} where agent_id=${row.agent_id}`;
          await ledger(tx, row, balance, true);
          await tx`update transactions set state='reversed',reason_code='PARTNER_REVERSED',reason_message='PARTNER_REVERSED',reverse_at=null,updated_at=${now},reversed_at=${now} where id=${row.id}`;
        }
        if (row.dmt_parent_id) await publishDmtBatch(tx, row.dmt_parent_id, now);
        else {
          if (row.service === "bc" && row.result?.chunks?.length === 1) {
            await tx`update transactions set result=coalesce(result,'{}'::jsonb) || jsonb_build_object(
              'chunks', jsonb_build_array(${tx.json(row.result.chunks[0])}::jsonb ||
                jsonb_build_object('state',state,'reference',${row.result.chunks[0].reference}::text,
                  'reasonCode',reason_code,'completedAt',${now.toISOString()}::text)))
              where id=${row.id}`;
          }
          await tx`insert into changes (transaction_id,at) values (${row.id},${now})`;
        }
        resolved++;
      }
      return resolved;
    });
  }
  async function statement(agentId: string, query: StatementQuery) {
    const from = new Date(query.from),
      to = new Date(query.to);
    if (from > to || to.getTime() - from.getTime() > 93 * 86400000)
      return fail(
        "SIM_WALLET_STATEMENT_DATE_WINDOW_INVALID",
        422,
        "VALIDATION_ERROR",
        "Invalid statement window",
      );
    let cursor: [string, string] | undefined;
    try {
      cursor = query.cursor ? decodeCursor(query.cursor) : undefined;
    } catch {
      return fail(
        "SIM_WALLET_STATEMENT_CURSOR_DECODE_FAILED",
        422,
        "VALIDATION_ERROR",
        "Invalid cursor",
      );
    }
    await getWallet(agentId);
    const rows =
      await sql`select * from ledger_entries where account=${"wallet:" + agentId} and at >= ${from} and at <= ${to} and (${cursor ? new Date(cursor[0]) : null}::timestamptz is null or (at,id) < (${cursor ? new Date(cursor[0]) : null}::timestamptz,${cursor?.[1] ?? null}::bigint)) order by at desc,id desc limit ${query.limit + 1}`;
    const page = rows.slice(0, query.limit),
      last = page.at(-1);
    return {
      items: page.map((r) => ({
        id: String(r.id),
        transactionId: r.transaction_id,
        direction: r.direction,
        amount: Number(r.amount),
        balanceAfter: Number(r.balance_after),
        narration: r.narration,
        at: iso(r.at),
      })),
      nextCursor:
        rows.length > query.limit && last
          ? encodeCursor(new Date(last.at).toISOString(), String(last.id))
          : null,
    };
  }
  async function lookup(field: "id" | "client_ref", value: string) {
    const [r] = await sql`select * from transactions where ${sql(field)}=${value}`;
    if (!r)
      return fail(
        "SIM_TRANSACTION_DETAIL_ID_NOT_OWNED",
        404,
        "TRANSACTION_NOT_FOUND",
        "Transaction not found",
      );
    return view(r);
  }
  async function changes(after: string | undefined, limit: number) {
    const cursor = after ?? "0";
    if (!/^\d{1,18}$/.test(cursor))
      return fail(
        "SIM_TRANSACTION_CHANGES_CURSOR_MALFORMED",
        422,
        "VALIDATION_ERROR",
        "Invalid cursor",
      );
    const rows =
      await sql`select t.*,c.seq from changes c join transactions t on t.id=c.transaction_id where c.seq > ${cursor}::bigint order by c.seq limit ${limit}`;
    return {
      items: rows.map(view),
      nextCursor: rows.length ? String(rows[rows.length - 1]?.seq) : cursor,
    };
  }
  async function seed(agentId: string, balance: number) {
    return sql.begin(async (tx) => {
      await tx`insert into wallets (agent_id,balance) values (${agentId},0) on conflict do nothing`;
      const [w] = await tx`select * from wallets where agent_id=${agentId} for update`;
      if (!w) throw new Error("Missing wallet");
      if (balance < Number(w.held))
        return fail(
          "SIM_WALLET_BALANCE_BELOW_HELD_FUNDS",
          422,
          "VALIDATION_ERROR",
          "Balance below held funds",
        );
      const delta = balance - Number(w.balance);
      if (delta)
        await tx`insert into ledger_entries (account,direction,amount,balance_after,narration,at) values (${"wallet:" + agentId},${delta > 0 ? "credit" : "debit"},${Math.abs(delta)},${balance},'Adjustment',${new Date()})`;
      const [updated] =
        await tx`update wallets set balance=${balance},updated_at=now() where agent_id=${agentId} returning *`;
      if (!updated) throw new Error("Missing wallet");
      return wallet(updated);
    });
  }
  return {
    sql,
    create,
    updateCredit,
    decide,
    list,
    getWallet,
    statement,
    lookup,
    changes,
    seed,
    async resolveDue(now: Date) {
      const resolved = await resolveDue(now);
      return (
        resolved +
        (await resolveDuePg(sql, now)) +
        (await resolveDueLic(sql, now)) +
        (await resolveDueCms(sql, now)) +
        (await resolveDueNetwork(sql, now))
      );
    },
    close: () => sql.end(),
  };
}
export type SimulatorStore = ReturnType<typeof createSimulatorStore>;

export async function resolveDue(store: SimulatorStore, now: Date): Promise<number> {
  return store.resolveDue(now);
}
