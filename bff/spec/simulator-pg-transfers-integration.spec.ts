import { randomUUID } from "node:crypto";
import { PostgreSqlContainer, type StartedPostgreSqlContainer } from "@testcontainers/postgresql";
import postgres from "postgres";
import { getContainerRuntimeClient } from "testcontainers";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { buildSimulator } from "../src/core/simulator/app.js";
import { simulatorConfigSchema } from "../src/core/simulator/config.js";
import { migrateSimulator } from "../src/core/simulator/migrate.js";
import { defaultPgTransferConfig } from "../src/core/simulator/pg-transfer-money.js";
import { istToday } from "./conformance/harness.js";

const docker = await getContainerRuntimeClient().then(
  () => true,
  () => false,
);
const fictionalMobile = () =>
  "9" + String(parseInt(randomUUID().slice(0, 8), 16) % 1_000_000_000).padStart(9, "0");

describe.skipIf(!docker)("PG transfer simulator", () => {
  let container: StartedPostgreSqlContainer;
  let app: Awaited<ReturnType<typeof buildSimulator>>;
  let sql: postgres.Sql;
  const root = (agent: string) => `/v1/agents/${agent}/pg`;
  const report = (agent: string, name: string) =>
    `${root(agent)}/reports/${name}?from=${istToday()}&to=${istToday()}`;

  beforeAll(async () => {
    container = await new PostgreSqlContainer("postgres:16").start();
    const url = container.getConnectionUri();
    await migrateSimulator(url);
    sql = postgres(url);
    app = await buildSimulator(
      simulatorConfigSchema.parse({
        NODE_ENV: "test",
        SIM_DATABASE_URL: url,
        LOG_LEVEL: "silent",
        SIM_PG_TRANSFER_CONFIG: {
          ...defaultPgTransferConfig,
          imps: { ...defaultPgTransferConfig.imps, dailyLimit: 15_000 },
        },
      }),
    );
  }, 120_000);
  afterAll(async () => {
    await app?.close();
    await sql?.end();
    await container?.stop();
  });

  const post = (agent: string, path: string, payload: object, clientRef?: string) =>
    app.inject({
      method: "POST",
      url: root(agent) + path,
      payload: clientRef ? { ...payload, clientRef } : payload,
      headers: clientRef ? { "idempotency-key": clientRef } : undefined,
    });
  const balance = async (agent: string) =>
    (await app.inject(root(agent) + "/wallet")).json().balance as number;
  const funds = (agent: string, amount: number) =>
    post(
      agent,
      "/add-funds/sessions",
      {
        amount,
        returnUrl: "https://portal.example.test/pg/return",
      },
      randomUUID(),
    );
  const confirm = (redirectUrl: string) =>
    app.inject({
      method: "POST",
      url: new URL(redirectUrl).pathname,
      headers: { "content-type": "text/plain" },
      payload: "",
    });
  async function fund(agent: string, amount: number) {
    const response = await funds(agent, amount);
    expect(response.statusCode, response.body).toBe(201);
    expect((await confirm(response.json().redirectUrl)).statusCode).toBe(303);
  }

  it("enforces top-up steps, prevents foreign status reads and credits concurrent checkout once", async () => {
    const agent = randomUUID();
    for (const amount of [19_900, 20_100, 510_000])
      expect((await funds(agent, amount)).json().code).toBe("AMOUNT_OUT_OF_RANGE");
    const body = { amount: 20_000, returnUrl: "https://portal.example.test/pg/return" };
    const key = randomUUID();
    const create = () => post(agent, "/add-funds/sessions", body, key);
    const session = await create();
    expect(session.statusCode, session.body).toBe(201);
    const { id, redirectUrl } = session.json();
    expect((await app.inject(root(randomUUID()) + "/add-funds/sessions/" + id)).statusCode).toBe(
      404,
    );
    expect(await balance(agent)).toBe(0);
    const confirms = await Promise.all([confirm(redirectUrl), confirm(redirectUrl)]);
    for (const response of confirms)
      expect(response.headers.location).toBe(body.returnUrl + "?topUpId=" + id);
    expect(await balance(agent)).toBe(20_000);
    expect((await create()).json()).toMatchObject({ id, redirectUrl: null, status: "success" });
    expect(
      (await post(agent, "/add-funds/sessions", { ...body, amount: 30_000 }, key)).statusCode,
    ).toBe(409);
    expect((await app.inject(report(agent, "ledger"))).json().rows[1]).toContain("200.00");
  });

  it("scopes sender access and beneficiaries, binds OTPs and keeps failed IMPS receipts out of reports", async () => {
    const agent = randomUUID();
    const other = randomUUID();
    await fund(agent, 100_000);
    const mobile = fictionalMobile();
    const sender = { mobile, service: "SENDER_TRANSFER" };
    const registration = {
      firstName: "Ravi",
      lastName: "Fictional",
      dob: "1988-01-01",
      gender: "male",
      pincode: "411001",
      stateName: "Maharashtra",
      address1: "12 Sample Street",
      district: "Pune",
      city: "Pune",
      documentType: "voter_id",
      idNumber: "EXAMPLE1234",
    };
    expect((await post(agent, "/imps/senders/lookup", sender)).json()).toEqual({
      status: "registration_required",
    });
    expect(
      (await post(agent, "/imps/senders", { ...sender, ...registration, dob: "2024-01-01" })).json()
        .code,
    ).toBe("PG_IMPS_AGE");
    expect((await post(agent, "/imps/senders", { ...sender, ...registration })).json().status).toBe(
      "found",
    );
    expect((await post(other, "/imps/senders/lookup", sender)).json()).toEqual({
      status: "otp_required",
    });
    const view = (await post(other, "/imps/otp", { ...sender, purpose: "view" })).json();
    const verify = (by: string, scope: object, otpRef: string, otp: string) =>
      post(by, "/imps/otp/verify", { ...scope, otpRef, otp });
    expect((await verify(agent, sender, view.otpRef, "123456")).statusCode).toBe(409);
    expect((await verify(other, sender, view.otpRef, "123456")).json().purpose).toBe("view");
    expect((await post(other, "/imps/senders/lookup", sender)).json().status).toBe("found");

    const add = async (scope: typeof sender, accountNumber: string) => {
      const fees = (await post(agent, "/imps/penny-drop/quote", scope)).json();
      const data = {
        ...scope,
        accountNumber,
        bankName: "Fictional Bank",
        ifsc: "FICT0000001",
        nickname: "Nickname",
        expectedCharges: fees.totalCharges,
      };
      const ref = randomUUID();
      const check = await post(agent, "/imps/penny-drop", data, ref);
      expect(check.statusCode, check.body).toBe(201);
      const { verificationId, holderName } = check.json();
      expect(holderName).not.toBe(data.nickname);
      expect((await post(agent, "/imps/penny-drop", data, ref)).statusCode).toBe(200);
      const proof = { ...scope, verificationId };
      expect((await post(other, "/imps/beneficiaries", proof)).statusCode).toBe(409);
      const confirmed = await post(agent, "/imps/beneficiaries", proof);
      expect(confirmed.statusCode, confirmed.body).toBe(200);
      return confirmed.json().id as string;
    };
    const pay = async (scope: typeof sender, beneficiaryId: string, isMerchantOtp: boolean) => {
      const input = { ...scope, beneficiaryId, amount: 10_000 };
      const quote = await post(agent, "/imps/quote", input);
      expect(quote.statusCode, quote.body).toBe(200);
      const intent = {
        ...input,
        nickname: "Nickname",
        expectedCharges: quote.json().totalCharges,
        isMerchantOtp,
      };
      const challenge = await post(agent, "/imps/otp", { ...intent, purpose: "transfer" });
      expect(challenge.statusCode, challenge.body).toBe(200);
      const { otpRef } = challenge.json();
      if (isMerchantOtp)
        expect((await verify(agent, scope, otpRef, "123456")).json().code).toBe("OTP_INVALID");
      expect(
        (await verify(agent, scope, otpRef, isMerchantOtp ? "654321" : "123456")).json().purpose,
      ).toBe("transfer");
      const clientRef = randomUUID();
      expect(
        (
          await post(
            agent,
            "/imps/transfers",
            { ...intent, nickname: "Different", otpRef },
            clientRef,
          )
        ).json().code,
      ).toBe("PG_OTP_REQUIRED");
      const result = await post(agent, "/imps/transfers", { ...intent, otpRef }, clientRef);
      expect(result.statusCode, result.body).toBe(201);
      const replay = await post(agent, "/imps/transfers", { ...intent, otpRef }, clientRef);
      expect(replay.statusCode).toBe(200);
      expect(replay.json()).toEqual(result.json());
      return result.json();
    };
    const beneficiaryId = await add(sender, "0123456789");
    const receipt = await pay(sender, beneficiaryId, true);
    expect(receipt.status).toBe("success");
    expect(await balance(agent)).toBe(89_646);
    expect(
      (await post(agent, "/imps/quote", { ...sender, beneficiaryId, amount: 10_000 })).json().code,
    ).toBe("AMOUNT_OUT_OF_RANGE");
    expect((await app.inject(root(other) + "/imps/transfers/" + receipt.id)).statusCode).toBe(404);
    const removal = await app.inject({
      method: "PUT",
      url: root(agent) + "/imps/beneficiaries/status",
      payload: { ...sender, beneficiaryId },
    });
    expect(removal.json().status).toBe("inactive");
    expect(
      (await post(agent, "/imps/quote", { ...sender, beneficiaryId, amount: 10_000 })).statusCode,
    ).toBe(404);

    const vendor = { ...sender, service: "VENDOR_TRANSFER" };
    expect((await post(agent, "/imps/senders/lookup", vendor)).json().status).toBe(
      "registration_required",
    );
    await post(agent, "/imps/senders", { ...vendor, ...registration });
    const decline = await pay(vendor, await add(vendor, "0123456701"), false);
    expect(decline).toMatchObject({ status: "failed", reason: "PARTNER_DECLINED" });
    expect(await balance(agent)).toBe(89_410);
    expect(
      (await app.inject(root(agent) + "/imps/transfers?service=VENDOR_TRANSFER")).json().items,
    ).toEqual([]);
    expect((await app.inject(root(agent) + "/imps/transfers/" + decline.id)).json().id).toBe(
      decline.id,
    );
    const history = (await app.inject(report(agent, "dmp"))).json();
    expect(history.rows).toHaveLength(2);
    expect(history.actions[0].actions[0]).toMatchObject({ name: "invoice", reference: receipt.id });
  });

  it("posts the Intra FT net amount and enforces mapped ownership and concurrent Inter FT pull limits", async () => {
    const agent = randomUUID();
    const child = randomUUID();
    const parentMobile = fictionalMobile();
    const childMobile = fictionalMobile();
    await sql`insert into sub_agents
      (id,manager_agent_id,mobile,first_name,last_name,address,state_code,pin_code,status,services)
      values (${agent},${randomUUID()},${parentMobile},'Parent','Fixture','Sample Street','MH','411001','active','[]'),
        (${child},${agent},${childMobile},'Child','Fixture','Sample Street','MH','411001','active','[]')`;
    await fund(agent, 100_000);
    expect((await post(agent, "/intra-ft/recipient", { mobile: parentMobile })).json().code).toBe(
      "PG_SELF_TRANSFER",
    );
    expect((await post(agent, "/intra-ft/recipient", { mobile: childMobile })).json().id).toBe(
      child,
    );
    const intra = { recipientId: child, amount: 9999, customBasisPoints: 33 };
    const quote = (await post(agent, "/intra-ft/quote", intra)).json();
    expect(quote).toMatchObject({ fixedCharge: 20, customCharge: 33, finalAmount: 9946 });
    expect(
      (await post(agent, "/intra-ft/quote", { ...intra, customBasisPoints: 10000 })).json().code,
    ).toBe("PG_CUSTOM_CHARGE_INVALID");
    const done = await post(
      agent,
      "/intra-ft/transfers",
      { ...intra, expectedFinalAmount: 9946 },
      randomUUID(),
    );
    expect(done.statusCode, done.body).toBe(201);
    expect(await balance(child)).toBe(9946);

    expect((await app.inject(root(agent) + "/inter-ft/agents")).json().items).toEqual([
      expect.objectContaining({ id: child, relationship: "sub_agent", balance: 9946 }),
    ]);
    expect(
      (await post(child, "/inter-ft/agents/search", { mobile: parentMobile })).json(),
    ).toMatchObject({ id: agent, relationship: "parent" });
    expect(
      (
        await post(
          child,
          "/inter-ft/transfers",
          { counterpartyId: agent, mode: "pull_any", amount: 100 },
          randomUUID(),
        )
      ).json().code,
    ).toBe("PG_RECIPIENT_INVALID");
    const push = await post(
      agent,
      "/inter-ft/transfers",
      { counterpartyId: child, mode: "push", amount: 15_000 },
      randomUUID(),
    );
    expect(push.statusCode, push.body).toBe(201);
    const pull = {
      counterpartyId: child,
      mode: "pull",
      amount: 10_000,
      originalTransferId: push.json().id,
    };
    const pulls = await Promise.all([
      post(agent, "/inter-ft/transfers", pull, randomUUID()),
      post(agent, "/inter-ft/transfers", pull, randomUUID()),
    ]);
    expect(pulls.map((response) => response.statusCode).sort()).toEqual([201, 422]);
    expect(await balance(child)).toBe(14_946);
    expect(
      (
        await post(
          agent,
          "/inter-ft/transfers",
          { mode: "pull_any", counterpartyId: child, amount: 15_000 },
          randomUUID(),
        )
      ).json().code,
    ).toBe("INSUFFICIENT_BALANCE");
    expect(
      (
        await post(
          agent,
          "/inter-ft/transfers",
          { mode: "pull_any", counterpartyId: child, amount: 14_900 },
          randomUUID(),
        )
      ).statusCode,
    ).toBe(201);
    expect(await balance(child)).toBe(46);
    expect(await balance(agent)).toBe(99_954);
    const interReport = (await app.inject(report(agent, "inter-ft"))).json();
    expect(interReport.rows).toHaveLength(4);
    expect(interReport.actions).toEqual([
      {
        rowIndex: interReport.rows.findIndex(([id]: string[]) => id === pull.originalTransferId),
        actions: [
          {
            name: "pull",
            label: "Pull funds",
            reference: pull.originalTransferId,
            context: { counterpartyId: child, remainingPaise: 5000 },
          },
        ],
      },
    ]);
    expect((await app.inject(report(child, "intra-ft"))).json().rows[1]).toContain("99.46");
  });

  it("credits PG only after credit approval and leaves main-wallet credit outside the PG report", async () => {
    const agentId = randomUUID();
    const createCredit = async (wallet?: "pg") => {
      const clientRef = randomUUID();
      const response = await app.inject({
        method: "POST",
        url: "/v1/transactions",
        headers: { "idempotency-key": clientRef },
        payload: {
          clientRef,
          agentId,
          service: "credit",
          amount: 20_000,
          deadline: new Date(Date.now() + 60_000).toISOString(),
          details: {
            mode: "imps",
            accountRef: "SIM-BANK",
            utr: "SIM" + clientRef.slice(0, 8),
            depositDate: istToday(),
            wallet,
          },
        },
      });
      expect(response.statusCode, response.body).toBe(201);
      return response.json();
    };
    const approve = (id: string) =>
      app.inject({
        method: "POST",
        url: "/v1/transactions/" + id + "/decision",
        payload: { decision: "approve", decidedBy: randomUUID() },
      });
    const pgCredit = await createCredit("pg");
    expect(await balance(agentId)).toBe(0);
    expect((await app.inject(report(agentId, "credit-request"))).json().rows).toHaveLength(1);
    expect((await approve(pgCredit.id)).statusCode).toBe(200);
    expect((await approve(pgCredit.id)).statusCode).toBe(200);
    expect(await balance(agentId)).toBe(20_000);
    expect((await approve((await createCredit()).id)).statusCode).toBe(200);
    expect(await balance(agentId)).toBe(20_000);
    const pgReport = (await app.inject(report(agentId, "credit-request"))).json();
    expect(pgReport.rows).toHaveLength(2);
    expect(pgReport.rows[1][0]).toBe(pgCredit.clientRef);
  });
});
