import { requestGeoJson } from "../../platform/request-geo.js";
import { randomUUID } from "node:crypto";
import type postgres from "postgres";
import type { z } from "zod";
import type {
  coreNetworkTransferSchema,
  networkConsentInputSchema,
  networkLookupSchema,
  networkMembersQuerySchema,
  networkQuoteRequestSchema,
  NetworkHistoryQuery,
  NetworkQuote,
  NetworkRecipient,
  NetworkTransfer,
} from "../contract/network.js";
import { ApplicationError } from "../../platform/errors.js";

const termsVersion = "1";
const terms =
  "Allow your current distributor to send credit to your wallet. You can withdraw consent for future credits at any time.";
const reversalTermsVersion = "reversal-1";
const reversalTerms =
  "Allow your current distributor to pull funds from your wallet. You can withdraw consent for future reversals at any time.";
const minAmount = 100;
const maxAmount = 500_000;
const expiryMs = 5 * 60_000;

type Recipient = {
  id: string;
  manager_agent_id: string;
  status: NetworkRecipient["status"];
  first_name: string;
  last_name: string;
  mobile: string;
};
type Transfer = {
  id: string;
  quote_id: string;
  sender_id: string;
  recipient_id: string;
  recipient_name: string;
  recipient_mobile: string;
  sender_name: string | null;
  sender_mobile: string | null;
  kind: NetworkTransfer["kind"];
  amount: string;
  fee: string;
  remarks: string | null;
  status: NetworkTransfer["status"];
  reason: NetworkTransfer["reason"];
  created_at: Date;
  completed_at: Date | null;
  resolves_at: Date | null;
};
type Quote = {
  id: string;
  recipient_id: string;
  kind: NetworkQuote["kind"];
  amount: string;
  fee: string;
  expires_at: Date;
};

async function senderLimit(sql: postgres.Sql, agentId: string) {
  const [manager] = await sql<
    { limit: string }[]
  >`select "limit" from subagent_managers where agent_id=${agentId}`;
  if (!manager)
    throw new ApplicationError(403, "NETWORK_NOT_SENDER", "Account cannot send transfers", {
      reason: "SIM_NETWORK_SENDER_MANAGER_RECORD_MISSING",
    });
  return Math.min(maxAmount, Number(manager.limit));
}

function party(row: Recipient) {
  return { id: row.id, name: `${row.first_name} ${row.last_name}`, mobile: row.mobile };
}

async function consent(sql: postgres.Sql, row: Recipient, version = termsVersion) {
  const [record] = await sql<{ accepted: boolean; updated_at: Date }[]>`select accepted,updated_at
    from network_consents where agent_id=${row.id} and manager_id=${row.manager_agent_id}
    and terms_version=${version}`;
  return record;
}

async function checkRecipient(
  sql: postgres.Sql,
  row: Recipient | undefined,
  sender: string,
  kind: NetworkQuote["kind"],
) {
  if (kind === "reversal" && (!row || row.id === sender || row.manager_agent_id !== sender))
    throw new ApplicationError(404, "NETWORK_NOT_DIRECT_MEMBER", "Agent is not a direct member", {
      reason: "SIM_NETWORK_REVERSAL_MEMBER_OUTSIDE_SCOPE",
    });
  if (!row || row.id === sender || (row.manager_agent_id === sender) !== (kind !== "inter_network"))
    throw new ApplicationError(404, "NETWORK_RECIPIENT_NOT_FOUND", "Recipient not found", {
      reason: "SIM_NETWORK_QUOTE_RECIPIENT_OUTSIDE_SCOPE",
    });
  if (row.status !== "active")
    throw new ApplicationError(409, "NETWORK_RECIPIENT_INACTIVE", "Recipient is inactive", {
      reason: "SIM_NETWORK_QUOTE_RECIPIENT_NOT_ACTIVE",
    });
  if (kind === "credit" && !(await consent(sql, row))?.accepted)
    throw new ApplicationError(409, "NETWORK_NOT_CONSENTED", "Recipient has not consented", {
      reason: "SIM_NETWORK_CREDIT_RECIPIENT_CONSENT_MISSING",
    });
  if (kind === "reversal" && !(await consent(sql, row, reversalTermsVersion))?.accepted)
    throw new ApplicationError(
      409,
      "NETWORK_REVERSAL_NOT_CONSENTED",
      "Agent has not accepted reversal consent",
      {
        reason: "SIM_NETWORK_REVERSAL_CONSENT_MISSING",
      },
    );
  return row;
}

export async function listNetworkMembers(
  sql: postgres.Sql,
  sender: string,
  query: z.output<typeof networkMembersQuerySchema>,
) {
  await senderLimit(sql, sender);
  if (query.cursor) {
    const [after] =
      await sql`select 1 from sub_agents where manager_agent_id=${sender} and id=${query.cursor}`;
    if (!after)
      throw new ApplicationError(422, "VALIDATION_ERROR", "Invalid member cursor", {
        reason: "SIM_NETWORK_MEMBER_CURSOR_OUTSIDE_SCOPE",
      });
  }
  const search = "%" + (query.search ?? "").replace(/[\\%_]/g, "\\$&") + "%";
  const rows = await sql<
    (Recipient & { accepted: boolean; reversal_accepted: boolean; available: string })[]
  >`select a.*, coalesce(c.accepted,false) as accepted,
      coalesce(rc.accepted,false) as reversal_accepted,
      greatest(coalesce(w.balance-w.held,0),0) as available
    from sub_agents a left join network_consents c on c.agent_id=a.id
      and c.manager_id=a.manager_agent_id and c.terms_version=${termsVersion}
    left join network_consents rc on rc.agent_id=a.id
      and rc.manager_id=a.manager_agent_id and rc.terms_version=${reversalTermsVersion}
    left join wallets w on w.agent_id=a.id
    where a.manager_agent_id=${sender}
      and (concat(a.first_name,' ',a.last_name) ilike ${search} or a.mobile like ${search} or a.id::text=${query.search ?? ""})
      and (${query.cursor ?? null}::uuid is null or a.id > ${query.cursor ?? null}::uuid)
    order by a.id limit ${query.limit + 1}`;
  const page = rows.slice(0, query.limit);
  return {
    items: page.map((row) => ({
      ...party(row),
      status: row.status,
      consented: row.accepted,
      balance: Number(row.available),
      reversible: row.reversal_accepted,
    })),
    nextCursor: rows.length > query.limit ? page.at(-1)!.id : null,
  };
}

export async function lookupNetworkRecipient(
  sql: postgres.Sql,
  sender: string,
  { identifier }: z.infer<typeof networkLookupSchema>,
) {
  await senderLimit(sql, sender);
  const [row] = await sql<Recipient[]>`select * from sub_agents where ${
    identifier.length === 10 ? sql`mobile=${identifier}` : sql`id=${identifier}`
  }`;
  if (!row || row.id === sender || row.manager_agent_id === sender)
    throw new ApplicationError(404, "NETWORK_RECIPIENT_NOT_FOUND", "Recipient not found", {
      reason: "SIM_NETWORK_SEARCH_RECIPIENT_OUTSIDE_SCOPE",
    });
  // Inter-network lookup does not disclose consent given to another distributor.
  return { ...party(row), status: row.status, consented: false };
}

function checkLimit(amount: number, max: number, reversal: boolean) {
  if (amount < minAmount || amount > max || (reversal && amount % 100 !== 0))
    throw new ApplicationError(
      422,
      "NETWORK_LIMIT_EXCEEDED",
      "Amount is outside the transfer limit",
      { reason: "SIM_NETWORK_AMOUNT_OUTSIDE_SENDER_LIMIT" },
    );
}

export async function quoteNetworkTransfer(
  sql: postgres.Sql,
  sender: string,
  input: z.infer<typeof networkQuoteRequestSchema>,
): Promise<NetworkQuote> {
  const max = await senderLimit(sql, sender);
  const [row] = await sql<Recipient[]>`select * from sub_agents where id=${input.recipientId}`;
  const recipient = await checkRecipient(sql, row, sender, input.kind);
  checkLimit(input.amount, max, input.kind === "reversal");
  const fee = input.kind === "inter_network" ? 200 : 0;
  const id = randomUUID();
  const expires = new Date(Date.now() + expiryMs);
  await sql.begin(async (tx) => {
    await tx`delete from network_quotes where sender_id=${sender} and expires_at <= now()`;
    await tx`insert into network_quotes (id,sender_id,recipient_id,kind,amount,fee,expires_at)
      values (${id},${sender},${recipient.id},${input.kind},${input.amount},${fee},${expires})`;
  });
  return {
    ...input,
    recipientId: recipient.id,
    id,
    recipient: party(recipient),
    fee,
    total: input.amount + fee,
    minAmount,
    maxAmount: max,
    expiresAt: expires.toISOString(),
  };
}

function view(row: Transfer, agentId: string): NetworkTransfer {
  const reversal = row.kind === "reversal";
  // Reversals keep the distributor as the initiator and debit the member.
  const initiator = agentId === row.sender_id;
  const sent = reversal ? !initiator : initiator;
  const amount = Number(row.amount);
  const fee = sent ? Number(row.fee) : 0;
  return {
    id: row.id,
    kind: row.kind,
    direction: sent ? "sent" : "received",
    amount,
    fee,
    total: amount + fee,
    counterparty: initiator
      ? { id: row.recipient_id, name: row.recipient_name, mobile: row.recipient_mobile }
      : { id: row.sender_id, name: row.sender_name, mobile: row.sender_mobile },
    remarks: row.remarks,
    status: row.status,
    reason: row.reason,
    createdAt: row.created_at.toISOString(),
    completedAt: row.completed_at?.toISOString() ?? null,
  };
}

type Wallet = { agent_id: string; balance: string; held: string };
async function lockWallets(tx: postgres.TransactionSql, sender: string, recipient: string) {
  const ids = [sender, recipient].sort();
  await tx`insert into wallets (agent_id,balance) values (${ids[0]!},0),(${ids[1]!},0) on conflict do nothing`;
  const rows = await tx<
    Wallet[]
  >`select agent_id,balance,held from wallets where agent_id in (${sender},${recipient})
    order by agent_id for update`;
  return rows.find((row) => row.agent_id === sender)!;
}

async function postTransfer(
  tx: postgres.TransactionSql,
  row: Transfer,
  release: number,
  now: Date,
) {
  const debitId = row.kind === "reversal" ? row.recipient_id : row.sender_id;
  const creditId = row.kind === "reversal" ? row.sender_id : row.recipient_id;
  const amount = Number(row.amount);
  const fee = Number(row.fee);
  const total = amount + fee;
  const [sender] = await tx<
    Wallet[]
  >`update wallets set balance=balance-${total},held=held-${release},updated_at=${now}
    where agent_id=${debitId} returning balance`;
  const [recipient] = await tx<
    Wallet[]
  >`update wallets set balance=balance+${amount},updated_at=${now}
    where agent_id=${creditId} returning balance`;
  const narration =
    row.kind === "reversal"
      ? "Network reversal"
      : row.kind === "credit"
        ? "Credit to network"
        : "Inter-network transfer";
  await tx`insert into ledger_entries (account,direction,amount,balance_after,narration,at)
    values (${"wallet:" + debitId},'debit',${total},${sender!.balance},${narration},${now}),
           (${"wallet:" + creditId},'credit',${amount},${recipient!.balance},${narration},${now})`;
  if (fee)
    await tx`insert into ledger_entries (account,direction,amount,balance_after,narration,at)
      values ('fee:network','credit',${fee},null,'Network transfer fee',${now})`;
}

export async function createNetworkTransfer(
  sql: postgres.Sql,
  sender: string,
  input: z.infer<typeof coreNetworkTransferSchema>,
  reversal = false,
) {
  sender = sender.toLowerCase();
  const remarks = input.remarks || null;
  return sql.begin(async (tx) => {
    await tx`select pg_advisory_xact_lock(hashtextextended(${"network:" + input.clientRef.toLowerCase()},0))`;
    const [existing] = await tx<
      Transfer[]
    >`select * from network_transfers where client_ref=${input.clientRef}`;
    if (existing) {
      if (
        existing.sender_id !== sender ||
        (existing.kind === "reversal") !== reversal ||
        existing.quote_id !== input.quoteId.toLowerCase() ||
        Number(existing.amount) + Number(existing.fee) !== input.expectedTotal ||
        existing.remarks !== remarks
      )
        throw new ApplicationError(409, "IDEMPOTENCY_CONFLICT", "Transfer details changed", {
          reason: "SIM_NETWORK_TRANSFER_REPLAY_MISMATCH",
        });
      return { transfer: view(existing, sender), replayed: true };
    }
    const max = await senderLimit(tx, sender);
    const [quote] = await tx<Quote[]>`select * from network_quotes where id=${input.quoteId}
      and sender_id=${sender} and expires_at > now() for update`;
    const [used] = await tx`select 1 from network_transfers where quote_id=${input.quoteId}`;
    if (
      !quote ||
      used ||
      (quote.kind === "reversal") !== reversal ||
      Number(quote.amount) + Number(quote.fee) !== input.expectedTotal
    )
      throw new ApplicationError(422, "QUOTE_INVALID", "Review a fresh quote", {
        reason: "SIM_NETWORK_SUBMISSION_QUOTE_MISMATCH_OR_USED",
      });
    const [row] = await tx<
      Recipient[]
    >`select * from sub_agents where id=${quote.recipient_id} for update`;
    const recipient = await checkRecipient(tx, row, sender, quote.kind);
    checkLimit(Number(quote.amount), max, reversal);
    if (reversal && remarks && !/^[A-Za-z0-9 ]{1,30}$/.test(remarks))
      throw new ApplicationError(422, "VALIDATION_ERROR", "Invalid reversal remarks", {
        reason: "SIM_NETWORK_REVERSAL_REMARKS_INVALID",
      });
    const [senderContact] = await tx<Recipient[]>`select * from sub_agents where id=${sender}`;
    const debitId = reversal ? recipient.id : sender;
    const creditId = reversal ? sender : recipient.id;
    const wallet = await lockWallets(tx, debitId, creditId);
    const now = new Date();
    if (quote.expires_at <= now)
      throw new ApplicationError(422, "QUOTE_INVALID", "Review a fresh quote", {
        reason: "SIM_NETWORK_SUBMISSION_QUOTE_EXPIRED",
      });
    const reason =
      Number(wallet.balance) - Number(wallet.held) < input.expectedTotal
        ? reversal
          ? "NETWORK_MEMBER_BALANCE_INSUFFICIENT"
          : "INSUFFICIENT_BALANCE"
        : recipient.mobile.endsWith("01") || Number(quote.amount) === 9901
          ? "PARTNER_DECLINED"
          : null;
    const status = reason
      ? "failed"
      : recipient.mobile.endsWith("02") || Number(quote.amount) === 9902
        ? "pending"
        : "success";
    const [transfer] = await tx<Transfer[]>`insert into network_transfers
      (geo,id,client_ref,quote_id,sender_id,recipient_id,recipient_name,recipient_mobile,sender_name,sender_mobile,
       kind,amount,fee,remarks,status,reason,created_at,completed_at,resolves_at)
      values (${requestGeoJson(tx)},${randomUUID()},${input.clientRef},${quote.id},${sender},${recipient.id},${party(recipient).name},${recipient.mobile},
      ${senderContact ? party(senderContact).name : null},${senderContact?.mobile ?? null},${quote.kind},${quote.amount},${quote.fee},
      ${remarks},${status},${reason},${now},${status === "pending" ? null : now},${status === "pending" ? new Date(now.getTime() + 8000) : null})
      returning *`;
    if (status === "success") await postTransfer(tx, transfer!, 0, now);
    if (status === "pending")
      await tx`update wallets set held=held+${input.expectedTotal},updated_at=${now} where agent_id=${debitId}`;
    return { transfer: view(transfer!, sender), replayed: false };
  });
}

export async function resolveDueNetwork(sql: postgres.Sql, now: Date) {
  const due = await sql<
    { id: string }[]
  >`select id from network_transfers where status='pending' and resolves_at <= ${now}
    order by resolves_at,id limit 50`;
  let resolved = 0;
  for (const { id } of due) {
    resolved += await sql.begin(async (tx) => {
      const [row] = await tx<
        Transfer[]
      >`select * from network_transfers where id=${id} and status='pending' for update skip locked`;
      if (!row) return 0;
      await lockWallets(tx, row.sender_id, row.recipient_id);
      await postTransfer(tx, row, Number(row.amount) + Number(row.fee), now);
      await tx`update network_transfers set status='success',completed_at=${now},resolves_at=null where id=${id}`;
      return 1;
    });
  }
  return resolved;
}

function visible(sql: postgres.Sql, agentId: string, direction?: NetworkTransfer["direction"]) {
  const initiator = sql`sender_id=${agentId}`;
  const member = sql`recipient_id=${agentId} and status='success'`;
  if (direction === "sent")
    return sql`((kind <> 'reversal' and ${initiator}) or (kind = 'reversal' and ${member}))`;
  if (direction === "received")
    return sql`((kind = 'reversal' and ${initiator}) or (kind <> 'reversal' and ${member}))`;
  return sql`(${initiator} or (${member}))`;
}

export async function getNetworkTransfer(sql: postgres.Sql, agentId: string, id: string) {
  const [row] = await sql<
    Transfer[]
  >`select * from network_transfers where id=${id} and ${visible(sql, agentId)}`;
  if (!row)
    throw new ApplicationError(404, "NETWORK_TRANSFER_NOT_FOUND", "Transfer not found", {
      reason: "SIM_NETWORK_TRANSFER_ID_NOT_VISIBLE",
    });
  return view(row, agentId.toLowerCase());
}

export async function findNetworkTransfer(sql: postgres.Sql, agentId: string, clientRef: string) {
  const [row] = await sql<
    Transfer[]
  >`select * from network_transfers where client_ref=${clientRef.toLowerCase()} and ${visible(sql, agentId)}`;
  if (!row)
    throw new ApplicationError(404, "NETWORK_TRANSFER_NOT_FOUND", "Transfer not found", {
      reason: "SIM_NETWORK_TRANSFER_CLIENT_REF_NOT_VISIBLE",
    });
  return view(row, agentId.toLowerCase());
}

export async function listNetworkTransfers(
  sql: postgres.Sql,
  agentId: string,
  query: NetworkHistoryQuery,
) {
  const { from, to, kind, direction, cursor, limit } = query;
  const rowsInView = sql`${visible(sql, agentId, direction)}
    and status='success'
    and created_at >= (${from}::date::timestamp at time zone 'Asia/Kolkata')
    and created_at < ((${to}::date + 1)::timestamp at time zone 'Asia/Kolkata')
    ${kind ? sql`and kind=${kind}` : sql``}`;
  const [after] = cursor
    ? await sql<Transfer[]>`select * from network_transfers where id=${cursor} and ${rowsInView}`
    : [];
  if (cursor && !after)
    throw new ApplicationError(422, "VALIDATION_ERROR", "Invalid transfer cursor", {
      reason: "SIM_NETWORK_TRANSFER_CURSOR_NOT_VISIBLE",
    });
  const rows = await sql<Transfer[]>`select * from network_transfers where ${rowsInView}
    ${after ? sql`and (created_at,id) < (${after.created_at},${after.id})` : sql``}
    order by created_at desc,id desc limit ${limit + 1}`;
  const page = rows.slice(0, limit);
  return {
    items: page.map((row) => view(row, agentId.toLowerCase())),
    nextCursor: rows.length > limit ? page.at(-1)!.id : null,
  };
}

export async function getNetworkConsent(sql: postgres.Sql, agentId: string) {
  const [row] = await sql<Recipient[]>`select * from sub_agents where id=${agentId}`;
  const current = row ? await consent(sql, row) : undefined;
  const reversal = row ? await consent(sql, row, reversalTermsVersion) : undefined;
  return {
    terms,
    termsVersion,
    managerId: row?.manager_agent_id ?? null,
    accepted: current?.accepted ?? false,
    updatedAt: current?.updated_at.toISOString() ?? null,
    reversal: {
      terms: reversalTerms,
      termsVersion: reversalTermsVersion,
      accepted: reversal?.accepted ?? false,
      updatedAt: reversal?.updated_at.toISOString() ?? null,
    },
  };
}

export async function setNetworkConsent(
  sql: postgres.Sql,
  agentId: string,
  input: z.infer<typeof networkConsentInputSchema>,
  reversal = false,
) {
  const version = reversal ? reversalTermsVersion : termsVersion;
  return sql.begin(async (tx) => {
    const [row] = await tx<Recipient[]>`select * from sub_agents where id=${agentId} for update`;
    if (
      !row ||
      row.manager_agent_id !== input.managerId.toLowerCase() ||
      input.termsVersion !== version
    )
      throw new ApplicationError(
        409,
        "NETWORK_CONSENT_CHANGED",
        "Review the current network consent terms",
        { reason: "SIM_NETWORK_CONSENT_TERMS_MISMATCH" },
      );
    await tx`insert into network_consents (agent_id,manager_id,terms_version,accepted,updated_at)
      values (${agentId},${row.manager_agent_id},${version},${input.accepted},now())
      on conflict (agent_id,manager_id,terms_version) do update set accepted=excluded.accepted,updated_at=excluded.updated_at
      where network_consents.accepted <> excluded.accepted`;
    return getNetworkConsent(tx, agentId);
  });
}
