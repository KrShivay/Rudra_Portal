import { errorTag } from "@rd/server-kit/error-tag";
import { createHash } from "node:crypto";
import { pathToFileURL } from "node:url";
import postgres from "postgres";
import fixtures from "../../load/fixtures.json" with { type: "json" };
import { serviceCodes } from "../src/core/contract/schemas.js";
import { hashPassword } from "@rd/server-kit/password";
import { loadConfig } from "../src/platform/config.js";
import { requestHash } from "../src/platform/idempotency.js";
import { createKeyring } from "../src/platform/keyring.js";
import { createRedis } from "../src/platform/redis.js";
import { seal } from "../src/platform/sealed.js";
import { createSessionStore } from "../src/platform/session.js";

function localUrl(key: string, protocols: string[], database?: string): string {
  const value = process.env[key];
  const url = URL.parse(value ?? "");
  if (
    !value ||
    !url ||
    !protocols.includes(url.protocol) ||
    !["localhost", "127.0.0.1", "[::1]"].includes(url.hostname) ||
    (database !== undefined && url.pathname !== "/" + database) ||
    url.search ||
    url.hash
  )
    throw new Error(key + " must point to the local deploy without URL options");
  return value;
}

function settings() {
  if (process.env.LOAD_SEED_ALLOW !== "local" || process.env.DEPLOY_ENV === "production")
    throw new Error("Load seed and cleanup require LOAD_SEED_ALLOW=local and a local deploy");
  const bffUrl = localUrl("DATABASE_URL", ["postgres:", "postgresql:"], "bff");
  const simUrl = localUrl("SIM_DATABASE_URL", ["postgres:", "postgresql:"], "coresim");
  localUrl("REDIS_URL", ["redis:", "rediss:"]);
  const args = process.argv.slice(2);
  const cleanup = args.length === 1 && args[0] === "--cleanup";
  const count = args.length === 0 || cleanup ? fixtures.maxAgents : Number(args[1]);
  if (
    !Number.isInteger(count) ||
    count < 1 ||
    count > fixtures.maxAgents ||
    (!cleanup && args.length !== 0 && (args.length !== 2 || args[0] !== "--count"))
  )
    throw new Error("Usage: seed-load.ts [--count N | --cleanup]");
  return { bffUrl, simUrl, count, cleanup };
}

const uuid = (prefix: string, index: number) =>
  `${prefix}-0000-4000-8000-${String(index).padStart(12, "0")}`;
function identity(index: number) {
  const mobile = String(fixtures.mobileBase + index);
  const number = "91" + mobile;
  return {
    id: uuid("110ad700", index),
    mobile,
    name: "Fictional Load Agent " + index,
    beneficiaryId: uuid("110ad701", index),
    accountId: uuid("110ad702", index),
    number,
    accountHash: createHash("sha256").update(number).digest("hex"),
    masked: "X".repeat(number.length - 4) + number.slice(-4),
    billHash: requestHash({ billerId: "cedar-power", params: { accountNumber: "88" + mobile } }),
    latencyMs: 100 + ((index * 137) % 301),
  };
}
type Identity = ReturnType<typeof identity>;
const ifsc = "FICT0000001";
const bank = "Fictional Bank";
const holder = "FICTIONAL ACCOUNT HOLDER";

export function settlementAccountRow(
  {
    id,
    accountId,
    accountHash,
    number,
  }: Pick<Identity, "id" | "accountId" | "accountHash" | "number">,
  now: number,
) {
  return {
    id: accountId,
    agent_id: id,
    account_hash: accountHash,
    account_masked: "XXXXXX" + number.slice(-4),
    bank_name: bank,
    ifsc,
    holder_name: holder,
    added_at: new Date(now - 25 * 3_600_000),
    payout_allowed_at: new Date(now - 3_600_000),
  };
}

async function loadOwners(tx: postgres.TransactionSql, agents: Identity[]) {
  const byId = new Map(agents.map((agent) => [agent.id, agent]));
  const rows = await tx<{ id: string; mobile: string; name: string }[]>`
    select id, mobile, name from agents
    where id = any(${tx.array(agents.map(({ id }) => id))}::uuid[])
       or mobile = any(${tx.array(agents.map(({ mobile }) => mobile))}::text[])
    for update`;
  return rows.map(({ id, mobile, name }) => {
    const owner = byId.get(id);
    if (!owner || owner.mobile !== mobile || owner.name !== name)
      throw Object.assign(
        new Error("The reserved load identity range conflicts with existing agents"),
        {
          code: "LOAD_RANGE_IN_USE",
        },
      );
    return owner;
  });
}

async function seedSimulator(sim: postgres.Sql, agents: Identity[]) {
  await sim.begin(async (tx) => {
    const walletRows = agents.map(({ id }) => ({ agent_id: id, balance: 1_000_000_000 }));
    await tx`insert into wallets ${tx(walletRows, "agent_id", "balance")}
      on conflict (agent_id) do nothing`;
    const consents = agents.map(({ id }) => ({ agent_id: id, accepted_at: new Date() }));
    await tx`insert into bbps_consents ${tx(consents)} on conflict (agent_id) do nothing`;
    const senders = agents.map(({ id, mobile, name }) => ({
      mobile,
      agent_id: id,
      name,
      status: "active",
      kyc: "verified",
    }));
    await tx`insert into dmt_senders ${tx(senders, "mobile", "agent_id", "name", "status", "kyc")}
      on conflict (mobile) do nothing`;
    const owners = await tx<{ mobile: string; agent_id: string }[]>`
      select mobile, agent_id from dmt_senders where mobile = any(${tx.array(agents.map(({ mobile }) => mobile))}::text[])`;
    const ownerByMobile = new Map(owners.map(({ mobile, agent_id }) => [mobile, agent_id]));
    if (agents.some(({ mobile, id }) => ownerByMobile.get(mobile) !== id))
      throw new Error("Fictional DMT sender range is already in use");

    const beneficiaries = agents.map(({ mobile, beneficiaryId, accountHash, masked }) => ({
      id: beneficiaryId,
      sender_mobile: mobile,
      name: holder,
      bank_name: bank,
      ifsc,
      account_masked: masked,
      account_hash: accountHash,
      verified_name: holder,
    }));
    await tx`insert into dmt_beneficiaries ${tx(beneficiaries)} on conflict (id) do nothing`;

    const now = Date.now();
    const accounts = agents.map((agent) => settlementAccountRow(agent, now));
    // Repair masks from earlier load seeds without changing account state or cooldown.
    await tx`insert into settlement_accounts ${tx(accounts)}
      on conflict (id) do update set account_masked = excluded.account_masked
      where settlement_accounts.agent_id = excluded.agent_id
        and settlement_accounts.account_hash = excluded.account_hash
        and settlement_accounts.account_masked = 'XX' || excluded.account_masked`;
    // Each load agent gets an independent success rule. Keep rules for other agents intact.
    await tx`delete from scenario_rules where agent_id = any(${tx.array(agents.map(({ id }) => id))}::uuid[])
      and service is null and scenario = 'success' and remaining is null`;
    const rules = agents.map(({ id, latencyMs }) => ({
      agent_id: id,
      scenario: "success",
      pending_ms: 3000,
      latency_ms: latencyMs,
    }));
    await tx`insert into scenario_rules ${tx(rules, "agent_id", "scenario", "pending_ms", "latency_ms")}`;
  });
}

async function removeSimulator(sim: postgres.Sql, agents: Identity[]) {
  const ids = agents.map(({ id }) => id);
  await sim.begin(async (tx) => {
    const senders = tx`select mobile from dmt_senders where agent_id = any(${tx.array(ids)}::uuid[])
      and mobile = any(${tx.array(agents.map(({ mobile }) => mobile))}::text[])`;
    const transactions = tx`select id from transactions where agent_id = any(${tx.array(ids)}::uuid[])`;
    await tx`delete from changes where transaction_id in (${transactions})`;
    await tx`delete from ledger_entries where transaction_id in (${transactions})
      or account = any(${tx.array(ids.map((id) => "wallet:" + id))}::text[])`;
    await tx`delete from dmt_transfers where transaction_id in (${transactions})`;
    await tx`delete from dmt_quotes where sender_mobile in (${senders})`;
    await tx`delete from dmt_otp_requests where mobile in (${senders})`;
    await tx`delete from dmt_beneficiaries where sender_mobile in (${senders})`;
    await tx`delete from dmt_senders where mobile in (${senders})`;
    await tx`delete from settlement_verifications where agent_id = any(${tx.array(ids)}::uuid[])`;
    await tx`delete from settlement_quotes where agent_id = any(${tx.array(ids)}::uuid[])`;
    await tx`delete from settlement_accounts where agent_id = any(${tx.array(ids)}::uuid[])`;
    await tx`delete from aeps_agent_auth where agent_id = any(${tx.array(ids)}::uuid[])`;
    await tx`delete from bbps_consents where agent_id = any(${tx.array(ids)}::uuid[])`;
    await tx`delete from bbps_fetches where request_hash = any(${tx.array(agents.map(({ billHash }) => billHash))}::text[])`;
    await tx`delete from transactions where agent_id = any(${tx.array(ids)}::uuid[])`;
    await tx`delete from wallets where agent_id = any(${tx.array(ids)}::uuid[])`;
    await tx`delete from scenario_rules where agent_id = any(${tx.array(ids)}::uuid[])`;
  });
}

async function removeBff(tx: postgres.TransactionSql, agents: Identity[]) {
  const ids = agents.map(({ id }) => id);
  await tx`delete from credit_decisions where request_id in
    (select id from credit_requests where agent_id = any(${tx.array(ids)}::uuid[]))`;
  await tx`delete from credit_requests where agent_id = any(${tx.array(ids)}::uuid[])`;
  await tx`delete from credit_slips where agent_id = any(${tx.array(ids)}::uuid[])`;
  await tx`delete from idempotency_keys where agent_id = any(${tx.array(ids)}::uuid[])`;
  await tx`delete from transactions where agent_id = any(${tx.array(ids)}::uuid[])`;
  await tx`delete from settlement_accounts where agent_id = any(${tx.array(ids)}::uuid[])`;
  await tx`delete from dmt_beneficiary_accounts where beneficiary_id =
    any(${tx.array(agents.map(({ beneficiaryId }) => beneficiaryId))}::uuid[])`;
  await tx`delete from push_tokens where agent_id = any(${tx.array(ids)}::uuid[])`;
  await tx`delete from devices where agent_id = any(${tx.array(ids)}::uuid[])`;
  await tx`delete from entitlements where agent_id = any(${tx.array(ids)}::uuid[])`;
  await tx`delete from agent_identity_proofs where agent_id = any(${tx.array(ids)}::uuid[])`;
  await tx`delete from agent_credentials where agent_id = any(${tx.array(ids)}::uuid[])`;
  await tx`delete from agents where id = any(${tx.array(ids)}::uuid[])`;
}

async function run({ bffUrl, simUrl, count, cleanup }: ReturnType<typeof settings>) {
  const config = loadConfig();
  const keyring = createKeyring(config);
  const bff = postgres(bffUrl, { max: 1, connect_timeout: 3, max_lifetime: null });
  const sim = postgres(simUrl, { max: 1, connect_timeout: 3 });
  const redis = cleanup ? createRedis(config) : null;
  try {
    if (redis) await redis.connect();
    const sessions = redis && createSessionStore(redis, config);
    const [passwordHash, pinHash, tpinHash] = cleanup
      ? []
      : await Promise.all([fixtures.password, fixtures.pin, fixtures.tpin].map(hashPassword));
    // Serialize seed and cleanup across both databases. Closing the connection releases the lock.
    await bff`select pg_advisory_lock(hashtextextended('rudra-load-fixtures', 0))`;
    let processed = 0;
    for (let start = 0; start < count; start += 250) {
      const agents = Array.from({ length: Math.min(250, count - start) }, (_, i) =>
        identity(start + i + 1),
      );
      const owned = await bff.begin(async (tx) => {
        if (!cleanup) {
          const rows = agents.map(({ id, mobile, name }) => ({
            id,
            mobile,
            name,
            status: "active",
          }));
          await tx`insert into agents ${tx(rows)} on conflict do nothing`;
        }
        const owned = await loadOwners(tx, agents);
        if (!owned.length) return owned;
        if (sessions) {
          for (const { id } of owned) await sessions.revokeAll(id);
          // Keep the BFF identity until simulator cleanup commits so cleanup can be retried.
          await removeSimulator(sim, owned);
          await removeBff(tx, owned);
        } else {
          const credentials = owned.map(({ id }) => ({
            agent_id: id,
            password_hash: passwordHash!,
            pin_hash: pinHash!,
            tpin_hash: tpinHash!,
            tpin_changed_at: new Date(),
          }));
          await tx`insert into agent_credentials ${tx(credentials)} on conflict (agent_id) do nothing`;
          const accounts = owned.map(({ id, accountId, number }) => ({
            account_id: accountId,
            agent_id: id,
            account_number_enc: seal(keyring, number),
          }));
          await tx`insert into settlement_accounts ${tx(accounts)} on conflict (account_id) do nothing`;
          const beneficiaries = owned.map(({ beneficiaryId, number }) => ({
            beneficiary_id: beneficiaryId,
            account_number_enc: seal(keyring, number),
          }));
          await tx`insert into dmt_beneficiary_accounts ${tx(beneficiaries)}
            on conflict (beneficiary_id) do nothing`;
          const grants = owned.flatMap(({ id }) =>
            serviceCodes.map((code) => ({ agent_id: id, service_code: code, enabled: true })),
          );
          await tx`insert into entitlements ${tx(grants)}
            on conflict (agent_id, service_code) do update set enabled = true`;
        }
        return owned;
      });
      if (!cleanup) await seedSimulator(sim, owned);
      processed += owned.length;
    }
    console.log(`${cleanup ? "Removed" : "Seeded"} ${processed} load agents`);
  } finally {
    redis?.disconnect();
    await Promise.all([bff.end({ timeout: 5 }), sim.end({ timeout: 5 })]);
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  let options: ReturnType<typeof settings>;
  try {
    options = settings();
  } catch (error) {
    console.error((error as Error).message);
    process.exit(1);
  }
  try {
    await run(options);
  } catch (error) {
    // Driver errors can carry credentials or SQL values, so print only the type and code.
    const { errorName, errorCode } = errorTag(error);
    console.error(
      `${errorName ?? "Error"} ${errorCode ?? ""}`.trim(),
      "Load fixture operation failed. Check local database access, migrations and reserved identities.",
    );
    process.exitCode = 1;
  }
}
