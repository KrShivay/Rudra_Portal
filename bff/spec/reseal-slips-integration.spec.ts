import { createHash, randomUUID } from "node:crypto";
import { PostgreSqlContainer, type StartedPostgreSqlContainer } from "@testcontainers/postgresql";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import { getContainerRuntimeClient } from "testcontainers";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { resealSlips } from "../src/modules/credit/reseal.js";
import {
  resealOnboardingBindings,
  resealOnboardingDocuments,
} from "../src/modules/onboarding/reseal.js";
import { createKeyring } from "../src/platform/keyring.js";
import { seal, unseal } from "../src/platform/sealed.js";
import { testConfig } from "./helpers.js";

let available = true;
try {
  await getContainerRuntimeClient();
} catch {
  available = false;
}
describe.skipIf(!available)("credit slip reseal", () => {
  let pg: StartedPostgreSqlContainer;
  let pool: postgres.Sql;
  beforeAll(async () => {
    pg = await new PostgreSqlContainer("postgres:16").start();
    pool = postgres(pg.getConnectionUri(), { max: 1 });
    await migrate(drizzle(pool), { migrationsFolder: "./drizzle" });
  });
  afterAll(async () => {
    await pool?.end();
    await pg?.stop();
  });
  it("verifies legacy slips, is idempotent, and rotates old envelopes", async () => {
    const config = testConfig();
    config.DATA_KEY_V2 = "ab".repeat(32);
    const oldKeyring = createKeyring({ ...config });
    config.DATA_KEY_CURRENT_VERSION = "2";
    const keyring = createKeyring(config);
    const agent = randomUUID();
    const [good, bad, old] = [randomUUID(), randomUUID(), randomUUID()];
    const bytes = Buffer.from("legacy slip");
    const digest = createHash("sha256").update(bytes).digest("hex");
    await pool`insert into agents (id, name, mobile, status) values (${agent}, 'Agent', '9999000010', 'active')`;
    await pool`insert into credit_slips (id, agent_id, content_type, size, sha256, data, data_enc) values
      (${good}, ${agent}, 'application/pdf', ${bytes.length}, ${digest}, ${bytes}, null),
      (${bad}, ${agent}, 'application/pdf', ${bytes.length}, ${"0".repeat(64)}, ${bytes}, null),
      (${old}, ${agent}, 'application/pdf', ${bytes.length}, ${digest}, null, ${seal(oldKeyring, bytes.toString("base64"))})`;
    const logFailure = vi.fn();
    expect(await resealSlips(pool, keyring, "2", { logFailure })).toEqual({
      resealed: 1,
      skipped: 1,
      failed: 1,
    });
    expect(await resealSlips(pool, keyring, "2", { rotate: true, logFailure })).toEqual({
      resealed: 1,
      skipped: 1,
      failed: 1,
    });
    expect(await resealSlips(pool, keyring, "2", { rotate: true, logFailure })).toEqual({
      resealed: 0,
      skipped: 2,
      failed: 1,
    });
    expect(logFailure.mock.calls).toEqual([[bad], [bad], [bad]]);
    const rows = await pool<
      { id: string; data: Buffer | null; data_enc: string | null }[]
    >`select id, data, data_enc from credit_slips`;
    for (const id of [good, old]) {
      const row = rows.find((item) => item.id === id)!;
      expect(row.data).toBeNull();
      expect(row.data_enc).toMatch(/^2\./);
      expect(Buffer.from(unseal(keyring, row.data_enc!), "base64")).toEqual(bytes);
    }
    expect(rows.find((row) => row.id === bad)).toMatchObject({ data: bytes, data_enc: null });
  });
  it("rotates onboarding documents and reports corrupt rows", async () => {
    const config = testConfig();
    config.DATA_KEY_V2 = "ab".repeat(32);
    const oldKeyring = createKeyring({ ...config });
    config.DATA_KEY_CURRENT_VERSION = "2";
    const keyring = createKeyring(config);
    const [appA, appB] = [randomUUID(), randomUUID()];
    const bytes = Buffer.from("onboarding doc");
    const digest = createHash("sha256").update(bytes).digest("hex");
    await pool`insert into onboarding_bindings (scope, application_id) values ('s-a', ${appA}), ('s-b', ${appB})`;
    await pool`insert into onboarding_documents (application_id, type, sha256, data_enc) values
      (${appA}, 'pan', ${digest}, ${seal(oldKeyring, bytes.toString("base64"))}),
      (${appA}, 'photo', ${digest}, ${seal(keyring, bytes.toString("base64"))}),
      (${appB}, 'pan', ${"0".repeat(64)}, ${seal(oldKeyring, bytes.toString("base64"))})`;
    const logFailure = vi.fn();
    expect(await resealOnboardingDocuments(pool, keyring, "2", { logFailure })).toEqual({
      resealed: 0,
      skipped: 3,
      failed: 0,
    });
    expect(
      await resealOnboardingDocuments(pool, keyring, "2", { rotate: true, logFailure }),
    ).toEqual({ resealed: 1, skipped: 1, failed: 1 });
    expect(
      await resealOnboardingDocuments(pool, keyring, "2", { rotate: true, logFailure }),
    ).toEqual({ resealed: 0, skipped: 2, failed: 1 });
    expect(logFailure.mock.calls).toEqual([[`${appB}/pan`], [`${appB}/pan`]]);
    const rows = await pool<
      { type: string; data_enc: string }[]
    >`select type, data_enc from onboarding_documents where application_id = ${appA}`;
    for (const row of rows) {
      expect(row.data_enc).toMatch(/^2\./);
      expect(Buffer.from(unseal(keyring, row.data_enc), "base64")).toEqual(bytes);
    }
  });
  it("rotates sealed onboarding binding fields and reports corrupt values", async () => {
    const config = testConfig();
    config.DATA_KEY_V2 = "ab".repeat(32);
    const oldKeyring = createKeyring({ ...config });
    config.DATA_KEY_CURRENT_VERSION = "2";
    const keyring = createKeyring(config);
    await pool`delete from onboarding_documents`;
    await pool`delete from onboarding_bindings`;
    await pool`insert into onboarding_bindings (scope, pending_enc, verified_email_enc) values
      ('b-old', ${seal(oldKeyring, "pending")}, ${seal(oldKeyring, "a@example.test")}),
      ('b-new', ${seal(keyring, "pending")}, null),
      ('b-bad', 'not-an-envelope', ${seal(oldKeyring, "b@example.test")}),
      ('b-empty', null, null)`;
    const logFailure = vi.fn();
    expect(await resealOnboardingBindings(pool, keyring, "2", { logFailure })).toEqual({
      resealed: 0,
      skipped: 5,
      failed: 0,
    });
    expect(
      await resealOnboardingBindings(pool, keyring, "2", { rotate: true, logFailure }),
    ).toEqual({ resealed: 3, skipped: 1, failed: 1 });
    expect(
      await resealOnboardingBindings(pool, keyring, "2", { rotate: true, logFailure }),
    ).toEqual({ resealed: 0, skipped: 4, failed: 1 });
    expect(logFailure).toHaveBeenCalledTimes(2);
    expect(logFailure.mock.calls[0]![0]).toMatch(/^[0-9a-f]{12}\/pending_enc$/);
    const rows = await pool<
      { scope: string; pending_enc: string | null; verified_email_enc: string | null }[]
    >`select scope, pending_enc, verified_email_enc from onboarding_bindings order by scope`;
    const by = Object.fromEntries(rows.map((row) => [row.scope, row]));
    expect(unseal(keyring, by["b-old"]!.pending_enc!)).toBe("pending");
    expect(unseal(keyring, by["b-old"]!.verified_email_enc!)).toBe("a@example.test");
    expect(by["b-old"]!.pending_enc).toMatch(/^2\./);
    expect(by["b-bad"]!.pending_enc).toBe("not-an-envelope");
    expect(unseal(keyring, by["b-bad"]!.verified_email_enc!)).toBe("b@example.test");
    expect(by["b-empty"]).toMatchObject({ pending_enc: null, verified_email_enc: null });
  });
});
