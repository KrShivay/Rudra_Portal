import { createHash, randomUUID } from "node:crypto";
import type postgres from "postgres";
import { z } from "zod";
import { ApplicationError } from "../../platform/errors.js";
import {
  subAgentDetailSchema,
  subAgentPageSchema,
  type CreateSubAgent,
  type SubAgentQuery,
  type SubAgentServicesInput,
  type SubAgentStatusInput,
} from "../contract/subagents.js";
import { encodeCursor } from "./helpers.js";

type Sql = postgres.Sql;
type Row = postgres.Row;

// Deterministic fictional behaviour (see docs/CORE_CONTRACT.md, "FOS / sub-agent management").
const subAgentStates = [
  ["AN", "Andaman and Nicobar Islands"],
  ["AP", "Andhra Pradesh"],
  ["AR", "Arunachal Pradesh"],
  ["AS", "Assam"],
  ["BR", "Bihar"],
  ["CH", "Chandigarh"],
  ["CG", "Chhattisgarh"],
  ["DN", "Dadra and Nagar Haveli and Daman and Diu"],
  ["DL", "Delhi"],
  ["GA", "Goa"],
  ["GJ", "Gujarat"],
  ["HR", "Haryana"],
  ["HP", "Himachal Pradesh"],
  ["JK", "Jammu and Kashmir"],
  ["JH", "Jharkhand"],
  ["KA", "Karnataka"],
  ["KL", "Kerala"],
  ["LA", "Ladakh"],
  ["LD", "Lakshadweep"],
  ["MP", "Madhya Pradesh"],
  ["MH", "Maharashtra"],
  ["MN", "Manipur"],
  ["ML", "Meghalaya"],
  ["MZ", "Mizoram"],
  ["NL", "Nagaland"],
  ["OD", "Odisha"],
  ["PY", "Puducherry"],
  ["PB", "Punjab"],
  ["RJ", "Rajasthan"],
  ["SK", "Sikkim"],
  ["TN", "Tamil Nadu"],
  ["TS", "Telangana"],
  ["TR", "Tripura"],
  ["UP", "Uttar Pradesh"],
  ["UK", "Uttarakhand"],
  ["WB", "West Bengal"],
] as const;
export const simulatorSubAgentStates = {
  items: subAgentStates.map(([code, name]) => ({ code, name })),
};
const stateNames = new Map<string, string>(subAgentStates);
const serviceNames: Record<string, string> = {
  recharge: "Recharge",
  bbps: "Bill payments",
  bc: "Money transfer",
  aeps: "AePS",
  settlement: "Settlement",
};
const defaultManager = {
  limit: 10_000_000,
  services: ["recharge", "bbps", "bc", "aeps"],
};
// Test triggers: a PIN code ending in 000 is rejected as unknown.
const unknownPin = /000$/;

const fail = (reason: string, status: number, code: string, message: string): never => {
  throw new ApplicationError(status, code, message, { reason });
};
const iso = (value: unknown) => (value as Date).toISOString();
const mask = (mobile: string) => `XXXXXX${mobile.slice(-4)}`;
const stateOf = (code: string) => ({ code, name: stateNames.get(code) ?? code });

async function manager(sql: Sql, agentId: string) {
  const [row] = await sql`select * from subagent_managers where agent_id=${agentId}`;
  if (!row)
    return fail(
      "SIM_SUBAGENT_MANAGER_RECORD_MISSING",
      403,
      "SUBAGENT_NOT_MANAGER",
      "This agent does not manage sub-agents",
    );
  return { limit: Number(row.limit), services: row.services as string[] };
}

function summary(row: Row) {
  return {
    id: row.id,
    name: `${row.first_name} ${row.last_name}`,
    mobileMasked: mask(row.mobile),
    status: row.status,
    createdAt: iso(row.created_at),
    enabledServices: row.services,
  };
}

function detail(row: Row, owner: { limit: number; services: string[] }) {
  return subAgentDetailSchema.parse({
    ...summary(row),
    firstName: row.first_name,
    lastName: row.last_name,
    address: row.address,
    state: stateOf(row.state_code),
    pinCode: row.pin_code,
    limit: Number(row.limit),
    managerLimit: owner.limit,
    services: owner.services.map((code) => ({
      code,
      name: serviceNames[code] ?? code,
      enabled: (row.services as string[]).includes(code),
    })),
  });
}

async function owned(sql: Sql | postgres.TransactionSql, agentId: string, id: string) {
  const [row] = await sql`select * from sub_agents where id=${id} and manager_agent_id=${agentId}`;
  // A sub-agent of another manager looks the same as a missing one.
  if (!row)
    return fail("SIM_SUBAGENT_ID_NOT_MANAGED", 404, "SUBAGENT_NOT_FOUND", "Sub-agent not found");
  return row;
}

const hashOf = (input: Omit<CreateSubAgent, "clientRef">) =>
  createHash("sha256")
    .update(JSON.stringify(Object.entries(input).sort()))
    .digest("hex");

export async function getSubAgent(sql: Sql, agentId: string, id: string) {
  const owner = await manager(sql, agentId);
  return detail(await owned(sql, agentId, id), owner);
}

export async function createSubAgent(sql: Sql, agentId: string, body: CreateSubAgent) {
  const owner = await manager(sql, agentId);
  const { clientRef, ...input } = body;
  const hash = hashOf(input);
  const [existing] = await sql`select * from sub_agents where client_ref=${clientRef}`;
  if (existing) {
    if (existing.manager_agent_id !== agentId || existing.request_hash !== hash)
      return fail(
        "SIM_SUBAGENT_CREATE_REPLAY_REQUEST_MISMATCH",
        409,
        "IDEMPOTENCY_CONFLICT",
        "Idempotency conflict",
      );
    return { subAgent: detail(existing, owner), replayed: true };
  }
  if (!stateNames.has(input.state))
    return fail(
      "SIM_SUBAGENT_ADDRESS_STATE_UNKNOWN",
      422,
      "SUBAGENT_STATE_INVALID",
      "State is not valid",
    );
  if (unknownPin.test(input.pinCode))
    return fail(
      "SIM_SUBAGENT_ADDRESS_PINCODE_UNKNOWN",
      422,
      "SUBAGENT_PIN_INVALID",
      "PIN code is not valid",
    );
  const [taken] = await sql`select 1 from sub_agents where mobile=${input.mobile}`;
  if (taken)
    return fail(
      "SIM_SUBAGENT_CREATE_MOBILE_ALREADY_REGISTERED",
      409,
      "SUBAGENT_MOBILE_REGISTERED",
      "This mobile number is already registered",
    );
  const id = randomUUID();
  const inserted = await sql`insert into sub_agents
    (id,manager_agent_id,client_ref,request_hash,mobile,first_name,last_name,address,state_code,pin_code,status,"limit",services)
    values (${id},${agentId},${clientRef},${hash},${input.mobile},${input.firstName},${input.lastName},
    ${input.address},${input.state},${input.pinCode},'pending',0,${sql.json([])})
    on conflict do nothing returning *`;
  // A parallel create of the same mobile or key lost the race: answer as the sequential call would.
  if (!inserted[0])
    return fail(
      "SIM_SUBAGENT_CREATE_MOBILE_INSERT_CONFLICT",
      409,
      "SUBAGENT_MOBILE_REGISTERED",
      "This mobile number is already registered",
    );
  return { subAgent: detail(inserted[0], owner), replayed: false };
}

const cursorSchema = z.tuple([z.iso.datetime(), z.uuid()]);
export async function listSubAgents(sql: Sql, agentId: string, query: SubAgentQuery) {
  await manager(sql, agentId);
  let after: z.infer<typeof cursorSchema> | undefined;
  if (query.cursor) {
    try {
      after = cursorSchema.parse(
        JSON.parse(Buffer.from(query.cursor, "base64url").toString("utf8")),
      );
    } catch {
      return fail(
        "SIM_SUBAGENT_LIST_CURSOR_OUTSIDE_SCOPE",
        422,
        "VALIDATION_ERROR",
        "Invalid sub-agent cursor",
      );
    }
  }
  const search = query.search?.replace(/[\\%_]/g, "\\$&");
  const rows = await sql`select * from sub_agents where manager_agent_id=${agentId}
    ${query.status ? sql`and status=${query.status}` : sql``}
    ${
      search
        ? sql`and (concat(first_name,' ',last_name) ilike ${"%" + search + "%"} or mobile like ${"%" + search})`
        : sql``
    }
    ${after ? sql`and (created_at,id) < (${after[0]}::timestamptz,${after[1]})` : sql``}
    order by created_at desc,id desc limit ${query.limit + 1}`;
  const page = rows.slice(0, query.limit);
  const last = page.at(-1);
  return subAgentPageSchema.parse({
    items: page.map(summary),
    nextCursor:
      last && rows.length > query.limit ? encodeCursor(iso(last.created_at), last.id) : null,
  });
}

export async function setSubAgentStatus(
  sql: Sql,
  agentId: string,
  id: string,
  body: SubAgentStatusInput,
) {
  const owner = await manager(sql, agentId);
  const row = await owned(sql, agentId, id);
  if (row.status === "pending")
    return fail(
      "SIM_SUBAGENT_STATUS_CHANGE_TARGET_PENDING",
      409,
      "SUBAGENT_STATUS_LOCKED",
      "A pending sub-agent cannot be changed yet",
    );
  if (row.status === body.status) return detail(row, owner);
  const [updated] = await sql`update sub_agents set status=${body.status}, updated_at=now()
    where id=${id} returning *`;
  return detail(updated!, owner);
}

export async function updateSubAgentServices(
  sql: Sql,
  agentId: string,
  id: string,
  body: SubAgentServicesInput,
) {
  const owner = await manager(sql, agentId);
  const row = await owned(sql, agentId, id);
  if (body.services.some(({ code }) => !owner.services.includes(code)))
    return fail(
      "SIM_SUBAGENT_SERVICE_MANAGER_ENTITLEMENT_MISSING",
      422,
      "SUBAGENT_SERVICE_NOT_ALLOWED",
      "The manager does not have this service",
    );
  if (body.limit !== undefined && body.limit > owner.limit)
    return fail(
      "SIM_SUBAGENT_LIMIT_ABOVE_MANAGER_LIMIT",
      422,
      "SUBAGENT_LIMIT_TOO_HIGH",
      "The limit is above the manager's own limit",
    );
  const enabled = new Set(row.services as string[]);
  for (const { code, enabled: on } of body.services) {
    if (on) enabled.add(code);
    else enabled.delete(code);
  }
  const ordered = owner.services.filter((code) => enabled.has(code));
  const [updated] = await sql`update sub_agents set services=${sql.json(ordered)},
    "limit"=${body.limit ?? Number(row.limit)}, updated_at=now() where id=${id} returning *`;
  return detail(updated!, owner);
}

export const subAgentSeedSchema = z.object({
  agentId: z.uuid(),
  networkFixture: z.object({ id: z.uuid(), mobile: z.string().regex(/^[6-9]\d{9}$/) }).optional(),
  limit: z.number().int().nonnegative().max(100_000_000).optional(),
  services: z
    .array(z.enum(["recharge", "bbps", "bc", "aeps", "settlement"]))
    .max(5)
    .optional(),
});

const seedItems = [
  ["Asha", "Fictional", "active", ["recharge", "bbps"], 2_500_000],
  ["Bharat", "Sample", "active", ["recharge"], 1_000_000],
  ["Chitra", "Demo", "inactive", [], 500_000],
  ["Dev", "Pending", "pending", [], 0],
] as const;

// Test control: make the agent a manager and give it four sub-agents in each status. Mobiles
// derive from the agent id so two managers never collide.
export async function seedSubAgents(sql: Sql, input: z.infer<typeof subAgentSeedSchema>) {
  const { agentId } = input;
  const base = parseInt(agentId.replaceAll("-", "").slice(0, 6), 16) % 90_000;
  const now = Date.now();
  await sql.begin(async (tx) => {
    await tx`delete from sub_agents where manager_agent_id=${agentId}`;
    await tx`insert into subagent_managers (agent_id,"limit",services)
      values (${agentId},${input.limit ?? defaultManager.limit},${tx.json(input.services ?? defaultManager.services)})
      on conflict (agent_id) do update set "limit"=excluded."limit", services=excluded.services`;
    for (const [index, [first, last, status, services, limit]] of seedItems.entries()) {
      const mobile = `9${String(base).padStart(5, "0")}${String(index + 1).padStart(4, "0")}`;
      await tx`insert into sub_agents
        (id,manager_agent_id,mobile,first_name,last_name,address,state_code,pin_code,status,"limit",services,created_at,updated_at)
        values (${randomUUID()},${agentId},${mobile},${first},${last},${"12 Sample Street"},'MH','411001',
        ${status},${limit},${tx.json([...services])},${new Date(now - index * 86_400_000)},${new Date(now - index * 86_400_000)})`;
    }
    if (input.networkFixture) {
      const { id, mobile } = input.networkFixture;
      await tx`delete from network_consents where agent_id=${id} and manager_id=${agentId}`;
      await tx`insert into sub_agents
        (id,manager_agent_id,mobile,first_name,last_name,address,state_code,pin_code,status,"limit",services)
        values (${id},${agentId},${mobile},'Ready','Agent','12 Sample Street','MH','411001','active',1000000,${tx.json([])})`;
    }
  });
}
