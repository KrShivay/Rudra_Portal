import { randomUUID } from "node:crypto";
import { PostgreSqlContainer, type StartedPostgreSqlContainer } from "@testcontainers/postgresql";
import { getContainerRuntimeClient } from "testcontainers";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import {
  networkConsentSchema,
  networkMembersSchema,
  networkQuoteSchema,
  networkTransferSchema,
} from "../src/core/contract/network.js";
import { buildSimulator } from "../src/core/simulator/app.js";
import { simulatorConfigSchema } from "../src/core/simulator/config.js";
import { migrateSimulator } from "../src/core/simulator/migrate.js";

const docker = await getContainerRuntimeClient().then(
  () => true,
  () => false,
);

describe.skipIf(!docker)("Network transfer simulator", () => {
  let container: StartedPostgreSqlContainer;
  let app: Awaited<ReturnType<typeof buildSimulator>>;

  beforeAll(async () => {
    container = await new PostgreSqlContainer("postgres:16").start();
    const url = container.getConnectionUri();
    await migrateSimulator(url);
    app = await buildSimulator(
      simulatorConfigSchema.parse({ NODE_ENV: "test", SIM_DATABASE_URL: url, LOG_LEVEL: "silent" }),
    );
  }, 120_000);
  afterAll(async () => {
    await app?.close();
    await container?.stop();
  });

  const base = (agent: string) => `/v1/agents/${agent}/network`;
  const post = (url: string, payload: object) => app.inject({ method: "POST", url, payload });
  const wallet = async (agent: string) =>
    (await app.inject(`/v1/agents/${agent}/wallet`)).json() as { balance: number; held: number };
  async function manager(balance = 5_000_000) {
    const agentId = randomUUID();
    expect((await post("/_sim/subagents/seed", { agentId })).statusCode).toBe(204);
    await post("/_sim/wallets", { agentId, balance });
    const members = networkMembersSchema.parse(
      (await post(`${base(agentId)}/members/search`, { limit: 10 })).json(),
    );
    // Seeded mobiles end 01 (declined), 02 (pending), 03 (inactive), 04 (pending activation).
    const byEnding = (ending: string) =>
      members.items.find((item) => item.mobile.endsWith(ending))!;
    return { agentId, byEnding, members };
  }
  const consent = (member: string, managerId: string, accepted: boolean) =>
    app.inject({
      method: "PUT",
      url: `${base(member)}/consent`,
      payload: { accepted, managerId, termsVersion: "1" },
    });
  const quote = (agent: string, kind: string, recipientId: string, amount: number) =>
    post(`${base(agent)}/quote`, { kind, recipientId, amount });
  const send = (
    agent: string,
    q: { id: string; total: number },
    clientRef: string = randomUUID(),
  ) =>
    app.inject({
      method: "POST",
      url: `${base(agent)}/transfers`,
      headers: { "idempotency-key": clientRef },
      payload: { clientRef, quoteId: q.id, expectedTotal: q.total },
    });

  it("lists members with consent state and refuses agents that are not distributors", async () => {
    const { agentId, byEnding, members } = await manager();
    expect(members.items).toHaveLength(4);
    expect(members.items.every((item) => !item.consented)).toBe(true);
    const search = networkMembersSchema.parse(
      (await post(`${base(agentId)}/members/search`, { search: "Asha" })).json(),
    );
    expect(search.items.map((item) => item.id)).toEqual([byEnding("01").id]);
    const stranger = randomUUID();
    const refused = await post(`${base(stranger)}/members/search`, {});
    expect([refused.statusCode, refused.json().code]).toEqual([403, "NETWORK_NOT_SENDER"]);
  });

  it("requires consent, which the agent can accept and withdraw", async () => {
    const { agentId, byEnding } = await manager();
    const bharat = byEnding("02");
    expect((await quote(agentId, "credit", bharat.id, 10_000)).json().code).toBe(
      "NETWORK_NOT_CONSENTED",
    );
    expect((await quote(agentId, "credit", byEnding("03").id, 10_000)).json().code).toBe(
      "NETWORK_RECIPIENT_INACTIVE",
    );
    expect((await consent(bharat.id, randomUUID(), true)).json().code).toBe(
      "NETWORK_CONSENT_CHANGED",
    );
    const accepted = networkConsentSchema.parse((await consent(bharat.id, agentId, true)).json());
    expect(accepted).toMatchObject({ accepted: true, managerId: agentId });
    expect((await quote(agentId, "credit", bharat.id, 10_000)).statusCode).toBe(200);
    expect(
      networkConsentSchema.parse((await consent(bharat.id, agentId, false)).json()).accepted,
    ).toBe(false);
    expect((await quote(agentId, "credit", bharat.id, 10_000)).json().code).toBe(
      "NETWORK_NOT_CONSENTED",
    );
  });

  it("holds a pending credit, then posts the sender debit and receiver credit once", async () => {
    const { agentId, byEnding } = await manager();
    const bharat = byEnding("02");
    await consent(bharat.id, agentId, true);
    const q = networkQuoteSchema.parse((await quote(agentId, "credit", bharat.id, 20_000)).json());
    expect(q).toMatchObject({ fee: 0, total: 20_000, maxAmount: 500_000 });
    const [first, second] = await Promise.all([send(agentId, q, q.id), send(agentId, q, q.id)]);
    expect([first.statusCode, second.statusCode].sort()).toEqual([200, 201]);
    const transfer = networkTransferSchema.parse(first.json());
    expect(transfer).toMatchObject({
      status: "pending",
      direction: "sent",
      counterparty: { id: bharat.id },
    });
    expect(await wallet(agentId)).toMatchObject({ balance: 5_000_000, held: 20_000 });
    expect((await send(agentId, q, randomUUID())).json().code).toBe("QUOTE_INVALID");
    expect((await send(agentId, { ...q, total: 30_000 }, q.id)).json().code).toBe(
      "IDEMPOTENCY_CONFLICT",
    );
    await vi.waitFor(
      async () => {
        const found = await app.inject(`${base(agentId)}/transfers/${transfer.id}`);
        expect(found.json().status).toBe("success");
      },
      { timeout: 12_000, interval: 250 },
    );
    expect(await wallet(agentId)).toMatchObject({ balance: 4_980_000, held: 0 });
    expect(await wallet(bharat.id)).toMatchObject({ balance: 20_000 });
    const received = await app.inject(`${base(bharat.id)}/transfers/${transfer.id}`);
    expect(received.json()).toMatchObject({
      direction: "received",
      fee: 0,
      counterparty: { id: agentId },
    });
    const day = new Date(Date.now() + 19_800_000).toISOString().slice(0, 10);
    const list = await app.inject({
      url: `${base(bharat.id)}/transfers`,
      query: { from: day, to: day, direction: "received" },
    });
    expect(list.json().items).toEqual([
      expect.objectContaining({ id: transfer.id, direction: "received" }),
    ]);
    expect((await app.inject(`${base(randomUUID())}/transfers/${transfer.id}`)).statusCode).toBe(
      404,
    );
  });

  it("returns deterministic declines, limits and insufficient balance without moving money", async () => {
    const { agentId, byEnding } = await manager(30_000);
    const asha = byEnding("01");
    await consent(asha.id, agentId, true);
    expect((await quote(agentId, "credit", asha.id, 600_000)).json().code).toBe(
      "NETWORK_LIMIT_EXCEEDED",
    );
    const declined = await send(
      agentId,
      networkQuoteSchema.parse((await quote(agentId, "credit", asha.id, 10_000)).json()),
    );
    expect(declined.json()).toMatchObject({ status: "failed", reason: "PARTNER_DECLINED" });
    const short = await send(
      agentId,
      networkQuoteSchema.parse((await quote(agentId, "credit", asha.id, 100_000)).json()),
    );
    expect(short.json()).toMatchObject({ status: "failed", reason: "INSUFFICIENT_BALANCE" });
    expect(await wallet(agentId)).toMatchObject({ balance: 30_000, held: 0 });
    // Failed transfers are not visible to the receiver.
    expect((await app.inject(`${base(asha.id)}/transfers/${declined.json().id}`)).statusCode).toBe(
      404,
    );
  });

  it("holds the member balance for a reversal and posts each side exactly once", async () => {
    const { agentId, byEnding } = await manager();
    const member = byEnding("02");
    const unrelated = await manager();
    const updateConsent = (accepted: boolean) =>
      app.inject({
        method: "PUT",
        url: `${base(member.id)}/reversal-consent`,
        payload: { accepted, managerId: agentId, termsVersion: "reversal-1" },
      });
    const reverse = (q: { id: string; total: number }, ref: string = randomUUID()) =>
      app.inject({
        method: "POST",
        url: `${base(agentId)}/reversals`,
        headers: { "idempotency-key": ref },
        payload: { clientRef: ref, quoteId: q.id, expectedTotal: q.total },
      });
    await post("/_sim/wallets", { agentId: member.id, balance: 30_000 });
    await consent(member.id, agentId, true);
    expect((await quote(agentId, "reversal", member.id, 20_000)).json().code).toBe(
      "NETWORK_REVERSAL_NOT_CONSENTED",
    );
    expect((await quote(unrelated.agentId, "reversal", member.id, 20_000)).json().code).toBe(
      "NETWORK_NOT_DIRECT_MEMBER",
    );
    expect((await updateConsent(true)).statusCode).toBe(200);
    expect((await quote(agentId, "reversal", member.id, 20_001)).json().code).toBe(
      "NETWORK_LIMIT_EXCEEDED",
    );
    const q = networkQuoteSchema.parse(
      (await quote(agentId, "reversal", member.id, 20_000)).json(),
    );
    expect(q).toMatchObject({ fee: 0, amount: 20_000, total: 20_000 });
    expect((await send(agentId, q)).json().code).toBe("QUOTE_INVALID");
    expect((await updateConsent(false)).statusCode).toBe(200);
    expect((await reverse(q)).json().code).toBe("NETWORK_REVERSAL_NOT_CONSENTED");
    expect((await updateConsent(true)).statusCode).toBe(200);
    const [a, b] = await Promise.all([reverse(q, q.id), reverse(q, q.id)]);
    expect([a.statusCode, b.statusCode].sort()).toEqual([200, 201]);
    const reversal = networkTransferSchema.parse(a.json());
    expect(reversal).toMatchObject({
      kind: "reversal",
      direction: "received",
      status: "pending",
      counterparty: { id: member.id },
    });
    expect(await wallet(member.id)).toMatchObject({ balance: 30_000, held: 20_000 });
    expect(await wallet(agentId)).toMatchObject({ balance: 5_000_000, held: 0 });
    const list = networkMembersSchema.parse(
      (await post(`${base(agentId)}/members/search`, {})).json(),
    );
    expect(list.items.find(({ id }) => id === member.id)).toMatchObject({
      balance: 10_000,
      reversible: true,
    });
    const over = networkQuoteSchema.parse(
      (await quote(agentId, "reversal", member.id, 15_000)).json(),
    );
    expect((await reverse(over)).json()).toMatchObject({
      status: "failed",
      reason: "NETWORK_MEMBER_BALANCE_INSUFFICIENT",
    });
    await vi.waitFor(
      async () => {
        const read = await app.inject(`${base(agentId)}/transfers/by-client-ref/${q.id}`);
        expect(read.json()).toMatchObject({ status: "success", id: reversal.id });
      },
      { timeout: 14_000, interval: 300 },
    );
    const day = new Date(Date.now() + 19_800_000).toISOString().slice(0, 10);
    const history = await app.inject(
      `${base(member.id)}/transfers?from=${day}&to=${day}&kind=reversal&direction=sent`,
    );
    expect(history.json().items).toMatchObject([
      { id: reversal.id, direction: "sent", counterparty: { id: agentId } },
    ]);
    expect(await wallet(member.id)).toMatchObject({ balance: 10_000, held: 0 });
    expect(await wallet(agentId)).toMatchObject({ balance: 5_020_000, held: 0 });
  }, 25_000);

  it("looks up an agent in another network and charges a fee", async () => {
    const sender = await manager();
    const other = await manager();
    const target = other.byEnding("03");
    const lookup = await post(`${base(sender.agentId)}/lookup`, {
      identifier: other.byEnding("04").mobile,
    });
    expect(lookup.json()).toMatchObject({
      id: other.byEnding("04").id,
      status: "pending",
      consented: false,
    });
    expect(
      (
        await post(`${base(sender.agentId)}/lookup`, { identifier: sender.byEnding("01").mobile })
      ).json().code,
    ).toBe("NETWORK_RECIPIENT_NOT_FOUND");
    expect(
      (await quote(sender.agentId, "credit", other.byEnding("01").id, 10_000)).json().code,
    ).toBe("NETWORK_RECIPIENT_NOT_FOUND");
    expect((await quote(sender.agentId, "inter_network", target.id, 10_000)).json().code).toBe(
      "NETWORK_RECIPIENT_INACTIVE",
    );
    const active = other.byEnding("02");
    const q = networkQuoteSchema.parse(
      (await quote(sender.agentId, "inter_network", active.id, 10_000)).json(),
    );
    expect(q).toMatchObject({ fee: 200, total: 10_200 });
    expect((await send(sender.agentId, q)).statusCode).toBe(201);
  });
});
