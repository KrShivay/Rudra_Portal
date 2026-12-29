import { PassThrough } from "node:stream";
import { execFile } from "node:child_process";
import { createHash, randomUUID } from "node:crypto";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { fileURLToPath } from "node:url";
import { PostgreSqlContainer, type StartedPostgreSqlContainer } from "@testcontainers/postgresql";
import { and, desc, eq, sql } from "drizzle-orm";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import type { InjectOptions } from "fastify";
import postgres from "postgres";
import {
  GenericContainer,
  getContainerRuntimeClient,
  type StartedTestContainer,
} from "testcontainers";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { buildApp } from "../src/app.js";
import { createCoreReviews } from "../src/modules/kyc/core.js";
import type { ReviewDetail } from "../src/modules/kyc/core-schemas.js";
import { createCoreTransport } from "../src/platform/core.js";
import { createCoreKyc } from "../src/modules/agents/kyc.js";
import type { Role } from "../src/platform/audit.js";
import { createDatabase, type Database } from "../src/platform/db.js";
import {
  agentCredentials,
  agentIdentityProofs,
  agents,
  auditLog,
  backofficeUsers,
  banners,
  creditAccounts,
  creditDecisions,
  defaultServices,
  kycAssignments,
  kycReviews,
  kycSync,
  notices,
  outbox,
} from "../src/platform/db-schema.js";
import { createRedisOutboxDispatcher, type OutboxDispatchResult } from "../src/platform/outbox.js";
import { createSealer } from "../src/platform/sealed.js";
import {
  defaultOnboardingConfig,
  onboardingConfigChannel,
} from "@rd/server-kit/onboarding-config-server";
import { hashPassword, verifyPassword } from "@rd/server-kit/password";
import { createRedis } from "../src/platform/redis.js";
import { limitLoginEmail } from "../src/platform/security.js";
import { createSessionStore } from "../src/platform/session.js";
import { dobHmac, fakeEnv, panHmac, testConfig } from "./helpers.js";

let available = true;
try {
  await getContainerRuntimeClient();
} catch {
  if (process.env.CI) throw new Error("Admin integration requires Docker in CI");
  available = false;
  console.warn("SKIP admin integration: Docker/container runtime is unavailable.");
}

const fakePassword = "Fictional-staff-password!42";
const newPassword = "Monsoon-Lantern-82";
const content = {
  title: "Scheduled downtime",
  body: "Test notice",
  startsAt: "2027-01-01T00:00:00Z",
};
const config = { ...testConfig(), DATA_KEY_V2: "92".repeat(32) };
function mapAdminPath(path: string): string {
  if (/^\/(login|logout|me|password\/change|bootstrap)\b/.test(path))
    return `/admin/auth/v1${path}`;
  if (/^\/brand\b/.test(path)) return `/admin/config/v1${path}`;
  if (path.startsWith("/kyc/")) return `/kyc/cases/v1${path.slice(4)}`;
  if (path.startsWith("/money-submissions/")) return `/admin/money-submissions/v1${path.slice(18)}`;
  return path.replace(
    /^\/(agents|banners|credit|downloads|iibf|incidents|notices|onboarding-config|settings|support|users)(\/|\?|$)/,
    "/admin/$1/v1$2",
  );
}

const csrf = { origin: config.ADMIN_WEB_ORIGIN, "x-requested-with": "admin" };
const roles: Role[] = ["admin", "manager", "officer", "support"];

function cookieOf(response: {
  headers: { [name: string]: string | string[] | number | undefined };
}) {
  const value = String(response.headers["set-cookie"]);
  expect(value).toMatch(/^__Host-asid=/);
  return value.split(";")[0]!;
}

describe.skipIf(!available)("admin API as admin_app on Postgres 16 and Redis 7", () => {
  let pg: StartedPostgreSqlContainer | undefined;
  let cache: StartedTestContainer | undefined;
  let database: Database;
  let portal: ReturnType<typeof postgres>;
  let redis: ReturnType<typeof createRedis>;
  let app: Awaited<ReturnType<typeof buildApp>>;
  let passwordHash: string;
  let adminUri: string;
  let redisUri: string;
  let serial = 0;
  let lastDispatchedPassword = "";
  let nextDeliveryOverride: OutboxDispatchResult | undefined;

  async function migrateWithGrants(uri: string, createRoles = false) {
    const owner = createDatabase({ ...config, DATABASE_URL: uri });
    const connection = postgres(uri, { max: 1 });
    try {
      await migrate(owner.db, {
        migrationsFolder: fileURLToPath(new URL("../../../bff/drizzle", import.meta.url)),
      });
      if (createRoles) {
        await connection`CREATE ROLE admin_app LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE PASSWORD 'fake-admin'`;
        await connection`CREATE ROLE app LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE PASSWORD 'fake-portal'`;
      }
      for (const file of ["runtime-grants.sql", "admin-runtime-grants.sql"])
        await connection
          .unsafe(await readFile(new URL(`../../../deploy/sql/${file}`, import.meta.url), "utf8"))
          .simple();
    } finally {
      await connection.end();
      await owner.close();
    }
  }

  beforeAll(async () => {
    pg = await new PostgreSqlContainer("postgres:16").start();
    cache = await new GenericContainer("redis:7").withExposedPorts(6379).start();
    await migrateWithGrants(pg.getConnectionUri(), true);
    const uri = (user: string, password: string) => {
      const url = new URL(pg!.getConnectionUri());
      url.username = user;
      url.password = password;
      return url.href;
    };
    portal = postgres(uri("app", "fake-portal"), { max: 1 });
    adminUri = uri("admin_app", "fake-admin");
    database = createDatabase({ ...config, DATABASE_URL: adminUri });
    redisUri = `redis://${cache.getHost()}:${cache.getMappedPort(6379)}`;
    redis = createRedis({ ...config, REDIS_URL: redisUri });
    await redis.connect();
    passwordHash = await hashPassword(fakePassword);
    app = await buildApp(config, {
      database,
      redis,
      outboxDispatcher: async (outboxId, contact) => {
        const [row] = await database.db.select().from(outbox).where(eq(outbox.id, outboxId));
        expect(row).toBeDefined();
        expect(row!.topic).toBe("admin.temp_password");
        const envelope = String((row!.payload as { envelope: string }).envelope);
        const secret = JSON.parse(createSealer(config).unseal(envelope)) as {
          temporaryPassword: string;
        };
        expect(JSON.stringify(row!.payload)).not.toContain(secret.temporaryPassword);
        lastDispatchedPassword = secret.temporaryPassword;
        if (nextDeliveryOverride) {
          const override = nextDeliveryOverride;
          nextDeliveryOverride = undefined;
          return override;
        }
        return {
          email: contact.hasEmail ? "sent" : "none",
          sms: contact.hasMobile ? "sent" : "none",
        };
      },
    });
  });

  afterAll(async () => {
    await app?.close();
    redis?.disconnect();
    await database?.close();
    await portal?.end();
    await cache?.stop();
    await pg?.stop();
  });

  it("versions, publishes and restores onboarding config once per reviewed base", async () => {
    const editor = await staff("admin");
    const publisher = await staff("admin");
    const editorCookie = cookieOf(await login(editor.email));
    const publisherCookie = cookieOf(await login(publisher.email));
    const path = "/onboarding-config";
    const created = await call("POST", path, editorCookie, {});
    expect(created.statusCode).toBe(201);
    const first = created.json();
    const listed = (await call("GET", path, editorCookie)).json();
    const seed = listed.find((row: { status: string }) => row.status === "published");
    expect(seed).toMatchObject({
      version: 1,
      createdBy: "system:seed",
      publishedBy: "system:seed",
    });
    expect(listed.every((row: object) => !Object.hasOwn(row, "body"))).toBe(true);
    const second = (await call("POST", path, editorCookie, { sourceId: first.id })).json();
    expect(second.version).toBe(first.version + 1);

    const body = structuredClone(defaultOnboardingConfig);
    body.fields["personal.name"].label.en = "Name on PAN";
    const saved = await call("PATCH", `${path}/${first.id}`, editorCookie, {
      body,
      expectedChecksum: first.checksum,
    });
    expect(saved.statusCode).toBe(200);
    const compared = await call(
      "GET",
      `${path}/diff?fromId=${seed.id}&toId=${first.id}`,
      editorCookie,
    );
    expect(compared.json()).toMatchObject({
      fromVersion: seed.version,
      toChecksum: saved.json().checksum,
      changes: [{ path: "/fields/personal.name/label/en", after: "Name on PAN" }],
    });
    expect(
      (
        await call("POST", `${path}/${first.id}/publish`, publisherCookie, {
          expectedCurrentVersion: seed.version,
          expectedChecksum: first.checksum,
        })
      ).statusCode,
    ).toBe(409);

    const listener = redis.duplicate();
    const events: string[] = [];
    const channel = onboardingConfigChannel(config.DEPLOY_ENV);
    listener.on("message", (_name, message) => events.push(message));
    try {
      await listener.connect();
      await listener.subscribe(channel);
      const publish = (id: string, expectedChecksum: string) =>
        call("POST", `${path}/${id}/publish`, publisherCookie, {
          expectedCurrentVersion: seed.version,
          expectedChecksum,
        });
      const attempt = await Promise.all([
        publish(first.id, saved.json().checksum),
        publish(second.id, second.checksum),
      ]);
      expect(attempt.map((response) => response.statusCode).sort()).toEqual([200, 409]);
      const winnerResponse = attempt.find((response) => response.statusCode === 200)!;
      const winner = winnerResponse.json();
      expect((await call("GET", `${path}/${winner.id}`, editorCookie)).json()).toMatchObject({
        id: winner.id,
        body: winner.id === first.id ? body : defaultOnboardingConfig,
        createdBy: editor.id,
        publishedBy: publisher.id,
      });
      expect((await call("PATCH", `${path}/${winner.id}`, editorCookie, { body })).statusCode).toBe(
        409,
      );

      const restored = await call("POST", `${path}/${seed.id}/rollback`, publisherCookie, {
        expectedCurrentVersion: winner.version,
      });
      expect(restored.statusCode).toBe(201);
      expect(restored.json().version).toBe(second.version + 1);
      const after = (await call("GET", path, editorCookie)).json();
      expect(after.map(({ status }: { status: string }) => status).sort()).toEqual([
        "draft",
        "published",
        "retired",
        "retired",
      ]);
      expect(
        (await call("GET", `${path}/${restored.json().id}`, editorCookie)).json().body,
      ).toEqual(defaultOnboardingConfig);
      await expect
        .poll(() => events)
        .toEqual([String(winner.version), String(restored.json().version)]);

      const mutations = [created, saved, winnerResponse, restored];
      const actions = ["create", "update", "publish", "rollback"];
      for (const [index, mutation] of mutations.entries()) {
        const [audit] = await database.db
          .select()
          .from(auditLog)
          .where(eq(auditLog.requestId, String(mutation.headers["x-request-id"])));
        expect(audit).toMatchObject({
          action: `admin.onboarding_config.${actions[index]}`,
          target: mutation.json().id,
          meta: { actor: "backoffice", role: "admin" },
        });
        expect(JSON.stringify(audit?.meta)).not.toContain("Name on PAN");
        expect(audit?.meta).not.toHaveProperty("body");
      }
      const grant = await database.db.execute(
        sql`select has_table_privilege('public.onboarding_configs', 'DELETE') as allowed`,
      );
      expect(grant[0]?.allowed).toBe(false);
    } finally {
      listener.disconnect();
    }
  });

  it("creates, saves, publishes and rolls back an SDK brand as the runtime database user", async () => {
    const editor = cookieOf(await login((await staff("admin")).email));
    const path = "/admin/sdk-config/v1/configs";
    const send = (method: InjectOptions["method"], url: string, payload?: object) =>
      app.inject({ method, url, headers: { ...csrf, cookie: editor }, payload });
    const created = await send("POST", path, { kind: "brand", key: "fictional-brand" });
    expect(created.statusCode).toBe(201);
    const first = created.json();
    const { body } = (await send("GET", `${path}/${first.id}`)).json();
    const saved = await send("PATCH", `${path}/${first.id}`, {
      body: { ...body, appName: { ...body.appName, en: "Fictional app" } },
      expectedChecksum: first.checksum,
    });
    expect(saved.statusCode).toBe(200);
    const published = await send("POST", `${path}/${first.id}/publish`, {
      expectedCurrentVersion: null,
      expectedChecksum: saved.json().checksum,
    });
    expect(published.statusCode).toBe(200);
    const second = (
      await send("POST", path, { kind: "brand", key: "fictional-brand", sourceId: first.id })
    ).json();
    const replaced = await send("POST", `${path}/${second.id}/publish`, {
      expectedCurrentVersion: published.json().version,
      expectedChecksum: second.checksum,
    });
    expect(replaced.statusCode).toBe(200);
    const restored = await send("POST", `${path}/${first.id}/rollback`, {
      expectedCurrentVersion: second.version,
    });
    expect(restored.statusCode).toBe(201);
    const listed = await send("GET", `${path}?kind=brand&key=fictional-brand`);
    expect(listed.json().map(({ status }: { status: string }) => status)).toEqual([
      "published",
      "retired",
      "retired",
    ]);
    const grant = await database.db.execute(
      sql`select has_table_privilege('public.sdk_configs', 'DELETE') as allowed`,
    );
    expect(grant[0]?.allowed).toBe(false);
  });

  async function staff(
    role: Role,
    values: Partial<
      Pick<
        typeof backofficeUsers.$inferInsert,
        "name" | "mustChange" | "disabledAt" | "temporaryExpiresAt" | "grants"
      >
    > = {},
    target = database,
  ) {
    const [user] = await target.db
      .insert(backofficeUsers)
      .values({
        role,
        email: `fixture-${++serial}@backoffice.example`,
        name: "Fictional staff",
        passwordHash,
        mustChange: false,
        ...values,
      })
      .returning();
    return user!;
  }

  async function agent(target = database) {
    const [row] = await target.db
      .insert(agents)
      .values({
        name: "Fictional agent",
        mobile: mobile(),
        status: "approved",
      })
      .returning();
    const [credential] = await target.db
      .insert(agentCredentials)
      .values({
        agentId: row!.id,
        passwordHash,
        pinHash: passwordHash,
        pinFailedCount: 3,
        pinFailedDay: "2026-11-18",
        pinLockedAt: new Date(),
        tpinHash: passwordHash,
        tpinFailedCount: 3,
        tpinFailedDay: "2026-11-18",
        tpinLockedAt: new Date(),
        tpinChangedAt: new Date(),
        moneyBlockedUntil: new Date(Date.now() + 3_600_000),
        failedCount: 5,
        lockedUntil: new Date(Date.now() + 3_600_000),
      })
      .returning();
    return { ...row!, credential: credential! };
  }

  function mobile() {
    return `90000${String(++serial).padStart(5, "0")}`;
  }

  const call = (
    method: InjectOptions["method"],
    url: string,
    cookie?: string,
    payload?: object,
    remoteAddress?: string,
  ) =>
    app.inject({
      method,
      url: mapAdminPath(url),
      headers: { ...csrf, ...(cookie ? { cookie } : {}) },
      payload,
      remoteAddress,
    });
  const login = (email: string, password = fakePassword, cookie?: string) =>
    call("POST", "/login", cookie, { email, password }, `198.51.100.${(serial % 250) + 1}`);
  const credential = async (agentId: string) =>
    (
      await database.db.select().from(agentCredentials).where(eq(agentCredentials.agentId, agentId))
    )[0]!;

  // Check the row for this exact HTTP request, so an unrelated audit can't satisfy a write.
  async function expectAudit(
    response: { headers: { [name: string]: string | string[] | number | undefined } },
    action: string,
    actorId: string,
    role: Role,
    target: string,
    secrets: string[] = [],
    targetDb = database,
  ) {
    const [event] = await targetDb.db
      .select()
      .from(auditLog)
      .where(
        and(
          eq(auditLog.requestId, String(response.headers["x-request-id"])),
          eq(auditLog.action, `admin.${action}`),
        ),
      );
    expect(event).toMatchObject({ actorId, target, meta: { actor: "backoffice", role } });
    for (const secret of secrets) expect(JSON.stringify(event)).not.toContain(secret);
  }

  it("restricts auth settings to admins, enforces the range, and audits changes", async () => {
    const admin = await staff("admin");
    const manager = await staff("manager");
    const sid = cookieOf(await login(admin.email));
    const managerSid = cookieOf(await login(manager.email));
    const path = "/settings/auth";
    const read = await call("GET", path, sid);
    expect(read.json()).toEqual({ passwordResetCoolOffMinutes: null });
    expect((await call("GET", path, managerSid)).statusCode).toBe(403);
    expect(
      (await call("PUT", path, managerSid, { passwordResetCoolOffMinutes: 0 })).statusCode,
    ).toBe(403);
    for (const value of [-1, 4321, 2.5])
      expect(
        (await call("PUT", path, sid, { passwordResetCoolOffMinutes: value })).statusCode,
      ).toBe(422);
    const changed = await call("PUT", path, sid, { passwordResetCoolOffMinutes: 0 });
    expect(changed.json()).toEqual({ passwordResetCoolOffMinutes: 0 });
    expect((await call("GET", path, sid)).json()).toEqual(changed.json());
    await expectAudit(
      read,
      "auth_settings.read",
      admin.id,
      "admin",
      "password_reset_cool_off_minutes",
    );
    await expectAudit(
      changed,
      "auth_settings.update",
      admin.id,
      "admin",
      "password_reset_cool_off_minutes",
    );
  });

  it("restricts default service settings to admins, validates service codes, retains disabled rows, audits, and blocks DELETE on admin_app", async () => {
    const admin = await staff("admin");
    const manager = await staff("manager");
    const sid = cookieOf(await login(admin.email));
    const managerSid = cookieOf(await login(manager.email));
    const path = "/settings/default-services";

    const read = await call("GET", path, sid);
    expect(read.statusCode).toBe(200);
    expect(read.json()).toEqual({
      agent: ["bbps", "network", "recharge"],
      distributor: ["bbps", "network", "recharge"],
    });
    expect((await call("GET", path, managerSid)).statusCode).toBe(403);
    expect(
      (await call("PUT", `${path}/agent`, managerSid, { services: ["bbps"] })).statusCode,
    ).toBe(403);

    // Validation failures: unknown service code, invalid agentType, extra body field
    expect((await call("PUT", `${path}/agent`, sid, { services: ["dmt"] })).statusCode).toBe(422);
    expect((await call("PUT", `${path}/agent`, sid, { services: ["unknown"] })).statusCode).toBe(
      422,
    );
    expect((await call("PUT", `${path}/superadmin`, sid, { services: ["bbps"] })).statusCode).toBe(
      422,
    );
    expect(
      (await call("PUT", `${path}/agent`, sid, { services: ["bbps"], extra: true })).statusCode,
    ).toBe(422);

    const updated = await call("PUT", `${path}/agent`, sid, {
      services: ["settlement", "bbps", "bbps"],
    });
    expect(updated.statusCode).toBe(200);
    expect(updated.json()).toEqual({
      agentType: "agent",
      services: ["bbps", "settlement"],
    });
    expect((await call("GET", path, sid)).json()).toEqual({
      agent: ["bbps", "settlement"],
      distributor: ["bbps", "network", "recharge"],
    });

    // Rows are never deleted; disabled services remain with enabled = false.
    const agentRows = await database.db
      .select()
      .from(defaultServices)
      .where(eq(defaultServices.agentType, "agent"));
    expect(agentRows.map((r) => [r.serviceCode, r.enabled]).sort()).toEqual([
      ["bbps", true],
      ["network", false],
      ["recharge", false],
      ["settlement", true],
    ]);

    await expectAudit(read, "default_services.read", admin.id, "admin", "default_services");
    await expectAudit(updated, "default_services.update", admin.id, "admin", "agent");

    // Restricted admin_app role cannot DELETE from default_services.
    let deleteError: unknown;
    try {
      await database.db.delete(defaultServices);
    } catch (err) {
      deleteError = err;
    }
    expect(deleteError).toBeDefined();
    const detail =
      deleteError && typeof deleteError === "object" && "cause" in deleteError
        ? String((deleteError as { cause?: unknown }).cause)
        : String(deleteError);
    expect(detail).toMatch(/permission denied/i);
  });

  it("uses a generic credential error for wrong, missing and disabled users, and locks after five failures", async () => {
    const user = await staff("manager");
    const disabled = await staff("manager", { disabledAt: new Date() });
    const wrong = await login(user.email, "wrong");
    const missing = await login("missing@backoffice.example", "wrong");
    const blocked = await login(disabled.email);
    for (const response of [wrong, missing, blocked]) {
      expect(response.statusCode).toBe(401);
      expect(response.json()).toMatchObject({
        code: "INVALID_CREDENTIALS",
        detail: "Invalid credentials",
      });
    }
    for (let i = 0; i < 3; i++) expect((await login(user.email, "wrong")).statusCode).toBe(401);
    const fifth = await login(user.email, "wrong");
    expect(fifth.statusCode).toBe(423);
    expect(fifth.json().code).toBe("ACCOUNT_LOCKED");
    await expectAudit(fifth, "auth.login", user.id, user.role, user.id, [
      fakePassword,
      passwordHash,
      "wrong",
    ]);
    const [locked] = await database.db
      .select()
      .from(backofficeUsers)
      .where(eq(backofficeUsers.id, user.id));
    expect(locked!.failedCount).toBe(5);
    expect(locked!.lockedUntil!.getTime() - Date.now()).toBeGreaterThan(3_590_000);
    expect(locked!.lockedUntil!.getTime() - Date.now()).toBeLessThanOrEqual(3_600_000);
    expect((await login(user.email)).statusCode).toBe(423);
    await database.db
      .update(backofficeUsers)
      .set({ lockedUntil: new Date(0) })
      .where(eq(backofficeUsers.id, user.id));
    expect((await login(user.email)).statusCode).toBe(200);
  });

  it("applies the 8–20 rule to a staff change and keeps a 30-character password working", async () => {
    const existing = "Fictional-old-passphrase-2026!";
    expect(existing).toHaveLength(30);
    const user = await staff("support");
    await database.db
      .update(backofficeUsers)
      .set({ passwordHash: await hashPassword(existing) })
      .where(eq(backofficeUsers.id, user.id));
    const signedIn = await login(user.email, existing);
    expect(signedIn.statusCode).toBe(200);
    const cookie = cookieOf(signedIn);
    const change = (replacement: string) =>
      call("POST", "/password/change", cookie, {
        currentPassword: existing,
        newPassword: replacement,
      });
    for (const [replacement, fieldCode] of [
      ["abcde12", "FIELD_PASSWORD_LENGTH"],
      ["abcdefghij12345678901", "FIELD_PASSWORD_LENGTH"],
      ["abcdefgh", "FIELD_PASSWORD_COMPOSITION"],
      ["12345678", "FIELD_PASSWORD_COMPOSITION"],
    ] as const) {
      const response = await change(replacement);
      expect(response.statusCode, replacement).toBe(422);
      expect(response.json().fieldErrors).toEqual({ newPassword: fieldCode });
    }
    expect((await change("password1")).json().code).toBe("WEAK_PASSWORD");
    const changed = await change("kv7!mq2z");
    expect(changed.statusCode).toBe(200);
    expect((await login(user.email, "kv7!mq2z")).statusCode).toBe(200);
  });

  it("rotates on login and password change, enforces forced change and revokes on logout", async () => {
    const user = await staff("admin", {
      mustChange: true,
      temporaryExpiresAt: new Date(Date.now() + 3_600_000),
    });
    const first = await login(user.email);
    const oldCookie = cookieOf(first);
    const second = await login(user.email.toUpperCase(), fakePassword, oldCookie);
    expect(second.statusCode).toBe(200);
    const cookie = cookieOf(second);
    const flags = String(second.headers["set-cookie"]);
    for (const flag of ["Secure", "HttpOnly", "SameSite=Strict", "Path=/"])
      expect(flags).toContain(flag);
    expect(flags).not.toMatch(/Domain=/i);
    expect(cookie).not.toBe(oldCookie);
    expect((await call("GET", "/me", oldCookie)).statusCode).toBe(401);
    expect((await call("GET", "/me", cookie)).json()).toMatchObject({
      id: user.id,
      mustChange: true,
    });
    expect((await call("GET", "/users", cookie)).json().code).toBe("PASSWORD_CHANGE_REQUIRED");

    const wrong = await call("POST", "/password/change", cookie, {
      currentPassword: "wrong",
      newPassword,
    });
    expect(wrong.statusCode).toBe(401);
    const [failed] = await database.db
      .select()
      .from(backofficeUsers)
      .where(eq(backofficeUsers.id, user.id));
    expect(failed!.failedCount).toBe(1);

    const weak = await call("POST", "/password/change", cookie, {
      currentPassword: fakePassword,
      newPassword: "Fictional-Lant-82", // gitleaks:allow
    });
    expect(weak.statusCode).toBe(422);
    expect(weak.json()).toMatchObject({ code: "WEAK_PASSWORD", invalidFields: ["newPassword"] });
    expect(weak.headers["set-cookie"]).toBeUndefined();
    expect((await call("GET", "/me", cookie)).json().mustChange).toBe(true);

    const change = await call("POST", "/password/change", cookie, {
      currentPassword: fakePassword,
      newPassword,
    });
    expect(change.statusCode).toBe(200);
    expect(change.json().mustChange).toBe(false);
    const [updated] = await database.db
      .select({ temporaryExpiresAt: backofficeUsers.temporaryExpiresAt })
      .from(backofficeUsers)
      .where(eq(backofficeUsers.id, user.id));
    expect(updated?.temporaryExpiresAt).toBeNull();
    const rotated = cookieOf(change);
    expect(rotated).not.toBe(cookie);
    expect((await call("GET", "/me", cookie)).statusCode).toBe(401);
    expect((await call("GET", "/users", rotated)).statusCode).toBe(200);
    await expectAudit(second, "auth.login", user.id, user.role, user.id, [
      fakePassword,
      passwordHash,
    ]);
    await expectAudit(change, "auth.password_change", user.id, user.role, user.id, [
      fakePassword,
      newPassword,
    ]);
    expect((await login(user.email, newPassword)).statusCode).toBe(200);
    const logout = await call("POST", "/logout", rotated);
    expect(logout.statusCode).toBe(200);
    expect(logout.headers["set-cookie"]).toContain("1970");
    await expectAudit(logout, "auth.logout", user.id, user.role, user.id);
    expect((await call("GET", "/me", rotated)).statusCode).toBe(401);
    const mustChange = await staff("support", { mustChange: true });
    expect(
      (await call("POST", "/logout", cookieOf(await login(mustChange.email)))).statusCode,
    ).toBe(200);
  });

  it("denies expired temporary passwords only after verification and audits the denial", async () => {
    const user = await staff("support", { mustChange: true, temporaryExpiresAt: new Date(0) });
    const wrong = await login(user.email, "wrong");
    expect(wrong.statusCode).toBe(401);
    expect(wrong.json().code).toBe("INVALID_CREDENTIALS");

    const expired = await login(user.email);
    expect(expired.statusCode).toBe(401);
    expect(expired.json()).toMatchObject({
      code: "TEMPORARY_PASSWORD_EXPIRED",
      detail: "Temporary password expired. Ask support to reissue it.",
    });
    expect(expired.headers["set-cookie"]).toBeUndefined();
    await expectAudit(expired, "auth.login", user.id, user.role, user.id, [fakePassword]);
    const [event] = await database.db
      .select({ meta: auditLog.meta })
      .from(auditLog)
      .where(eq(auditLog.requestId, expired.json().requestId));
    expect(event?.meta).toMatchObject({ reason: "temporary_expired" });
  });

  it("counts password-change failures to the same lockout", async () => {
    const user = await staff("officer");
    const cookie = cookieOf(await login(user.email));
    for (let i = 0; i < 5; i++) {
      const response = await call("POST", "/password/change", cookie, {
        currentPassword: "wrong",
        newPassword,
      });
      expect(response.statusCode).toBe(i === 4 ? 423 : 401);
    }
    expect((await login(user.email)).json().code).toBe("ACCOUNT_LOCKED");
  });

  it("rate limits login by normalized email across IPs and by IP across emails", async () => {
    const loginAt = (email: string, ip: string) =>
      call("POST", "/login", undefined, { email, password: "wrong" }, ip);
    for (let i = 1; i <= 11; i++) {
      const response = await loginAt(
        i % 2 ? "quota@backoffice.example" : "QUOTA@backoffice.example",
        `203.0.113.${i}`,
      );
      expect(response.statusCode).toBe(i === 11 ? 429 : 401);
      if (i === 11) expect(Number(response.headers["retry-after"])).toBeGreaterThan(0);
    }
    for (let i = 1; i <= 61; i++) {
      const response = await loginAt(`quota-${i}@backoffice.example`, "203.0.113.200");
      expect(response.statusCode).toBe(i === 61 ? 429 : 401);
    }
    expect(await redis.keys("admin:login:email:*")).not.toHaveLength(0);
    expect(await redis.keys("admin:login:ip:*")).not.toHaveLength(0);
  });

  it("stores only hashed session identifiers, touches the idle TTL and preserves the absolute deadline", async () => {
    let now = Date.now();
    const store = createSessionStore(
      redis,
      {
        ...config,
        ADMIN_SESSION_IDLE_SECONDS: 5,
        ADMIN_SESSION_ABSOLUTE_SECONDS: 60,
      },
      () => now,
    );
    const user = await staff("support");
    const id = (await store.login(undefined, user.id, 0))!;
    const existing = await redis.keys("admin:session:*");
    const session = (await store.read(id))!;
    expect(session).toEqual({ userId: user.id, generation: 0, expiresAt: now + 60_000 });
    expect(existing.some((key) => key.includes(id))).toBe(false);
    const next = (await store.rotate(id, session, 1))!;
    expect(await store.read(id)).toBeNull();
    expect(await store.read(next)).toEqual({ ...session, generation: 1 });
    now += 60_000;
    expect(await store.read(next)).toBeNull();

    const prior = await redis.keys("admin:session:*");
    const idleId = (await store.login(undefined, user.id, 0))!;
    const key = (await redis.keys("admin:session:*")).find(
      (candidate) => !prior.includes(candidate),
    )!;
    const unprefixed = key.slice("admin:".length);
    expect(await redis.pttl(unprefixed)).toBeGreaterThan(0);
    await redis.pexpire(unprefixed, 500);
    expect(await store.read(idleId)).not.toBeNull();
    expect(await redis.pttl(unprefixed)).toBeGreaterThan(4000);
    await redis.pexpire(unprefixed, 1);
    await new Promise((resolve) => setTimeout(resolve, 30));
    expect(await store.read(idleId)).toBeNull();
  });

  it.each(roles)("enforces every route for the %s role", async (role) => {
    const actor = await staff(role);
    const target = await staff("support");
    const fixture = await agent();
    const [banner] = await database.db
      .insert(banners)
      .values({
        ...content,
        startsAt: new Date(content.startsAt),
        updatedBy: actor.id,
      })
      .returning();
    const [notice] = await database.db
      .insert(notices)
      .values({
        ...content,
        startsAt: new Date(content.startsAt),
        updatedBy: actor.id,
        severity: "info",
      })
      .returning();
    const currentLogin = await login(actor.email);
    expect(currentLogin.statusCode).toBe(200);
    const cookie = cookieOf(currentLogin);
    const agentPath = `/agents/${fixture.id}`;
    const readers = ["admin", "manager", "officer", "support"];
    const support = ["manager", "support"];

    const cases: Array<[InjectOptions["method"], string, string[], number, object?]> = [
      ["GET", "/me", roles, 200],
      ["GET", "/users", ["admin"], 200],
      [
        "POST",
        "/users",
        ["admin"],
        201,
        { email: `new-${role}@backoffice.example`, name: "New staff", role: "officer" },
      ],
      ["PATCH", `/users/${target.id}`, ["admin"], 200, { name: "Renamed" }],
      ["GET", `/agents?mobile=${fixture.mobile}`, readers, 200],
      ["GET", agentPath, readers, 200],
      ["GET", agentPath + "/app-device", readers, 200],
      ["POST", agentPath + "/app-device/revoke", support, 200],
      ["POST", "/agents", ["manager"], 201, { mobile: mobile(), name: "New agent" }],
      ["POST", agentPath + "/activate", ["manager"], 200],
      ["PUT", agentPath + "/entitlements", ["manager"], 200, { services: ["recharge"] }],
      ["PUT", agentPath + "/proofs", ["manager", "officer"], 200, { pan: "ABCDE1234F" }],
      ["POST", agentPath + "/factors/pin/reset", support, 200],
      ["POST", agentPath + "/factors/tpin/reset", support, 200],
      ["POST", agentPath + "/password/reset", support, 200],
      ["POST", agentPath + "/money-cooldown/clear", support, 200],
      ["GET", "/banners", ["manager"], 200],
      ["POST", "/banners", ["manager"], 201, content],
      ["PATCH", `/banners/${banner!.id}`, ["manager"], 200, { body: "Updated" }],
      ["DELETE", `/banners/${banner!.id}`, ["manager"], 200],
      ["GET", "/notices", ["manager"], 200],
      ["POST", "/notices", ["manager"], 201, { ...content, severity: "warning" }],
      ["PATCH", `/notices/${notice!.id}`, ["manager"], 200, { severity: "critical" }],
      ["DELETE", `/notices/${notice!.id}`, ["manager"], 200],
      ["GET", "/incidents", ["manager", "support"], 200],
      [
        "PUT",
        "/incidents/recharge",
        ["manager", "support"],
        200,
        { status: "down", message: "Maintenance" },
      ],
      ["DELETE", "/incidents/recharge", ["manager", "support"], 204],
      ["POST", "/password/change", roles, 200, { currentPassword: fakePassword, newPassword }],
    ];

    let currentCookie = cookie;
    for (const [method, route, allowed, status, body] of cases) {
      const response = await call(method, route, currentCookie, body);
      expect(response.statusCode, `${role}: ${method} ${route}`).toBe(
        allowed.includes(role) ? status : 403,
      );
      if (!allowed.includes(role)) expect(response.json().code).toBe("FORBIDDEN");
      if (route === "/password/change") currentCookie = cookieOf(response);
    }
    expect((await call("POST", "/logout", currentCookie)).statusCode).toBe(200);
  });

  it("creates staff with one-time credentials, prevents self-demotion and revokes on role change and disable", async () => {
    const actor = await staff("admin");
    const cookie = cookieOf(await login(actor.email));
    const email = "new-staff@backoffice.example";
    const created = await call("POST", "/users", cookie, {
      email,
      name: "New staff",
      role: "officer",
    });
    expect(created.statusCode).toBe(201);
    const { user, delivery, temporaryPassword: leakedPassword } = created.json();
    expect(leakedPassword).toBeUndefined();
    expect(delivery).toEqual({
      email: "sent",
      sms: "none",
      emailMasked: "n***@backoffice.example",
      smsMasked: null,
    });
    const temporaryPassword = lastDispatchedPassword;
    expect(user.mustChange).toBe(true);
    expect(Date.parse(user.temporaryExpiresAt)).toBeGreaterThan(Date.now());
    expect(temporaryPassword.length).toBeGreaterThanOrEqual(12);
    expect(created.body).not.toContain(temporaryPassword);
    await expectAudit(created, "user.create", actor.id, actor.role, user.id, [temporaryPassword]);
    const duplicate = await call("POST", "/users", cookie, {
      email: email.toUpperCase(),
      name: "Duplicate",
      role: "support",
    });
    expect(duplicate.statusCode).toBe(409);
    const listing = await call("GET", "/users", cookie);
    expect(listing.body).not.toContain(temporaryPassword);
    expect(listing.body).not.toContain("passwordHash");
    expect(listing.json()).toContainEqual(
      expect.objectContaining({ id: user.id, temporaryExpiresAt: user.temporaryExpiresAt }),
    );
    for (const payload of [{ disabled: true }, { role: "manager" }])
      expect((await call("PATCH", `/users/${actor.id}`, cookie, payload)).statusCode).toBe(403);

    const targetCookie = cookieOf(await login(email, temporaryPassword));
    const roleChange = await call("PATCH", `/users/${user.id}`, cookie, { role: "support" });
    expect(roleChange.statusCode).toBe(200);
    await expectAudit(roleChange, "user.update", actor.id, actor.role, user.id);
    expect((await call("GET", "/me", targetCookie)).statusCode).toBe(401);
    const newCookie = cookieOf(await login(email, temporaryPassword));
    expect((await call("PATCH", `/users/${user.id}`, cookie, { disabled: true })).statusCode).toBe(
      200,
    );
    expect((await call("GET", "/me", newCookie)).statusCode).toBe(401);
    expect((await login(email, temporaryPassword)).statusCode).toBe(401);
    expect((await call("PATCH", `/users/${user.id}`, cookie, { disabled: false })).statusCode).toBe(
      200,
    );
    expect((await call("GET", "/me", newCookie)).statusCode).toBe(401);

    nextDeliveryOverride = { email: "failed", sms: "none" };
    const failedReset = await call("POST", `/users/${user.id}/password/reset`, cookie);
    expect(failedReset.statusCode).toBe(200);
    expect(failedReset.json()).toEqual({
      delivery: {
        email: "failed",
        sms: "none",
        emailMasked: "n***@backoffice.example",
        smsMasked: null,
      },
    });
    expect(failedReset.body).not.toContain(lastDispatchedPassword);
    await expectAudit(failedReset, "user.password_reset", actor.id, actor.role, user.id, [
      lastDispatchedPassword,
    ]);
    expect((await login(email, lastDispatchedPassword)).statusCode).toBe(200);
  });

  it("creates, activates, provisions proofs and replaces entitlements with safe audit evidence", async () => {
    const actor = await staff("manager");
    const cookie = cookieOf(await login(actor.email));
    const number = mobile();
    const issuedAfter = Date.now();
    const created = await call("POST", "/agents", cookie, {
      mobile: number,
      name: "New agent",
      entitlements: ["recharge", "bbps"],
    });
    expect(created.statusCode).toBe(201);
    const {
      agent: createdAgent,
      delivery: createDelivery,
      temporaryPassword: leakedAgentPassword,
    } = created.json();
    expect(leakedAgentPassword).toBeUndefined();
    expect(createDelivery).toEqual({
      email: "none",
      sms: "sent",
      emailMasked: null,
      smsMasked: `******${number.slice(-4)}`,
    });
    const temporaryPassword = lastDispatchedPassword;
    const { id } = createdAgent;
    const path = `/agents/${id}`;
    expect(createdAgent).toMatchObject({
      status: "approved",
      mobileMasked: `******${number.slice(-4)}`,
    });
    expect(created.body).not.toContain(number);
    expect(created.body).not.toContain(temporaryPassword);
    const issued = await credential(id);
    expect(await verifyPassword(issued.passwordHash, temporaryPassword)).toBe(true);
    expect(issued.temporaryExpiresAt!.getTime()).toBeGreaterThanOrEqual(
      issuedAfter + config.TEMP_CREDENTIAL_TTL_HOURS * 3_600_000,
    );
    await expectAudit(created, "agent.create", actor.id, actor.role, id, [
      temporaryPassword,
      number,
    ]);

    const activated = await call("POST", path + "/activate", cookie);
    expect(activated.statusCode).toBe(200);
    await expectAudit(activated, "agent.activate", actor.id, actor.role, id);
    const generation = (await credential(id)).generation;

    const replaced = await call("PUT", path + "/entitlements", cookie, {
      services: ["aeps", "aeps"],
    });
    expect(replaced.statusCode).toBe(200);
    expect((await credential(id)).generation).toBe(generation + 1);
    await expectAudit(replaced, "agent.entitlements_replace", actor.id, actor.role, id);

    const pan = " abcde1234f ";
    const dob = "1990-01-01";
    const written = await call("PUT", path + "/proofs", cookie, { pan, dob });
    expect(written.statusCode).toBe(200);
    const [proofs] = await database.db
      .select()
      .from(agentIdentityProofs)
      .where(eq(agentIdentityProofs.agentId, id));
    expect(proofs).toMatchObject({ panHmac, dobHmac, pepperVersion: "1" });
    expect(JSON.stringify(proofs)).not.toContain("abcde1234f");
    expect(JSON.stringify(proofs)).not.toContain(dob);
    await expectAudit(written, "agent.proofs_write", actor.id, actor.role, id, [
      pan,
      dob,
      panHmac,
      dobHmac,
    ]);

    const search = await call("GET", `/agents?mobile=${number}`, cookie);
    expect(search.json()).toEqual([{ ...createdAgent, status: "active" }]);
    expect((await call("GET", "/agents?mobile=0000000000", cookie)).json()).toEqual([]);
    expect((await call("GET", "/agents?mobile=123", cookie)).statusCode).toBe(422);
    const detail = await call("GET", path, cookie);
    expect(detail.statusCode).toBe(200);
    expect(detail.json()).toMatchObject({
      mobile: number,
      status: "active",
      password: {
        mustChange: true,
        locked: false,
        lockedUntil: null,
        temporaryExpiresAt: issued.temporaryExpiresAt!.toISOString(),
      },
      pin: { set: false, locked: false },
      tpin: { set: false, locked: false, changedAt: null },
      proofs: { pan: true, dob: true },
      entitlements: ["aeps"],
      moneyBlockedUntil: null,
    });
    for (const secret of [panHmac, dobHmac, temporaryPassword, "Hash"])
      expect(detail.body).not.toContain(secret);
  });

  it("reads and revokes an app device and its refresh history as admin_app", async () => {
    const { id } = await agent();
    const actor = await staff("support");
    const cookie = cookieOf(await login(actor.email));
    const path = `/agents/${id}/app-device`;
    const read = () => call("GET", path, cookie);
    const revoke = () => call("POST", path + "/revoke", cookie);
    const empty = await read();
    expect(empty.statusCode).toBe(200);
    expect(empty.json()).toBeNull();
    expect((await call("GET", `/agents/${randomUUID()}/app-device`, cookie)).statusCode).toBe(404);

    const deviceId = randomUUID();
    const familyId = randomUUID();
    const model = "Fictional phone";
    const appVersion = "1.2.3";
    const boundAt = new Date("2026-11-18T08:00:00.000Z");
    const lastSeenAt = new Date("2026-11-18T09:00:00.000Z");
    await portal`
      insert into app_devices
        (id, agent_id, install_id, model, app_version, public_key, biometric_public_key, bound_at, last_seen_at)
      values
        (${deviceId}, ${id}, 'fixture-install', ${model}, ${appVersion}, 'fixture-key', 'fixture-biometric', ${boundAt}, ${lastSeenAt})
    `;
    await portal`
      insert into app_refresh_tokens (device_id, agent_id, family_id, generation, token_hash, status, expires_at)
      values
        (${deviceId}, ${id}, ${familyId}, 0, ${randomUUID()}, 'active', now() + interval '1 hour'),
        (${deviceId}, ${id}, ${familyId}, 0, ${randomUUID()}, 'rotated', now() + interval '1 hour')
    `;
    const bound = await read();
    expect(bound.statusCode).toBe(200);
    expect(bound.json()).toEqual({
      id: deviceId,
      model,
      appVersion,
      boundAt: boundAt.toISOString(),
      lastSeenAt: lastSeenAt.toISOString(),
      biometricEnabled: true,
    });

    const start = Date.now();
    const result = await revoke();
    expect(result.statusCode).toBe(200);
    expect(result.json()).toEqual({ revoked: true });
    const [device] = await portal`
      select status, revoked_reason, revoked_at from app_devices where id = ${deviceId}
    `;
    expect(device).toEqual({
      status: "revoked",
      revoked_reason: "admin",
      revoked_at: expect.any(Date),
    });
    expect(device!.revoked_at.getTime()).toBeGreaterThanOrEqual(start);
    const tokens = await portal`
      select status, revoked_reason, revoked_at from app_refresh_tokens where device_id = ${deviceId}
    `;
    expect(tokens).toEqual([device, device]);
    await expectAudit(result, "agent.app_device_revoke", actor.id, actor.role, id);

    expect((await read()).json()).toBeNull();
    const repeated = await revoke();
    expect(repeated.statusCode).toBe(200);
    expect(repeated.json()).toEqual({ revoked: false });
    expect(
      await database.db
        .select()
        .from(auditLog)
        .where(and(eq(auditLog.action, "admin.agent.app_device_revoke"), eq(auditLog.target, id))),
    ).toHaveLength(1);
  });

  it("looks up audit events and recent device revocations by requestId as admin_app", async () => {
    const { id: agentId } = await agent();
    const actor = await staff("support");
    const cookie = cookieOf(await login(actor.email));
    const deviceId = randomUUID();
    const targetRequestId = `app-req-${randomUUID().slice(0, 8)}`;
    const boundAt = new Date("2026-12-01T08:00:00.000Z");
    const lastSeenAt = new Date("2026-12-01T09:00:00.000Z");
    const revokedAt = new Date("2026-12-01T09:05:00.000Z");

    await portal`
      insert into app_devices
        (id, agent_id, install_id, model, app_version, public_key, status, bound_at, last_seen_at, revoked_at, revoked_reason)
      values
        (${deviceId}, ${agentId}, 'fixture-install-lookup', 'Pixel', '1.2.3', 'fixture-key', 'revoked', ${boundAt}, ${lastSeenAt}, ${revokedAt}, 'replaced')
    `;
    await portal`
      insert into audit_log (actor_id, action, target, request_id, meta)
      values (${agentId}, 'app.auth.session.rejected', ${deviceId}, ${targetRequestId}, '{"reason":"DEVICE_REVOKED"}'::jsonb)
    `;

    const lookup = await call("GET", `/support/requests/${targetRequestId}`, cookie);
    expect(lookup.statusCode).toBe(200);
    expect(lookup.json()).toMatchObject({
      requestId: targetRequestId,
      auditEvents: [
        {
          actorId: agentId,
          action: "app.auth.session.rejected",
          target: deviceId,
          requestId: targetRequestId,
          meta: { reason: "DEVICE_REVOKED" },
        },
      ],
      recentDeviceRevocations: [
        {
          id: deviceId,
          agentId,
          status: "revoked",
          revokedAt: revokedAt.toISOString(),
          revokedReason: "replaced",
        },
      ],
    });
    await expectAudit(lookup, "support.request_lookup", actor.id, actor.role, targetRequestId);

    const empty = await call("GET", `/support/requests/missing-req-1234`, cookie);
    expect(empty.statusCode).toBe(200);
    expect(empty.json()).toEqual({
      requestId: "missing-req-1234",
      auditEvents: [],
      recentDeviceRevocations: [],
    });

    const invalid = await call("GET", `/support/requests/bad!id`, cookie);
    expect(invalid.statusCode).toBe(422);
  });

  it("resets agent credentials and cooldown with generation bumps and preserves TPIN history", async () => {
    const actor = await staff("support");
    const cookie = cookieOf(await login(actor.email));
    const { id, mobile: number, credential: prior } = await agent();
    const path = `/agents/${id}`;
    const pin = await call("POST", path + "/factors/pin/reset", cookie);
    expect(pin.statusCode).toBe(200);
    expect(await credential(id)).toMatchObject({
      generation: prior.generation + 1,
      pinHash: null,
      pinFailedCount: 0,
      pinFailedDay: null,
      pinLockedAt: null,
    });
    await expectAudit(pin, "agent.pin_reset", actor.id, actor.role, id, [passwordHash, number]);

    const tpin = await call("POST", path + "/factors/tpin/reset", cookie);
    expect(tpin.statusCode).toBe(200);
    expect(await credential(id)).toMatchObject({
      generation: prior.generation + 2,
      tpinHash: null,
      tpinFailedCount: 0,
      tpinFailedDay: null,
      tpinLockedAt: null,
      tpinChangedAt: prior.tpinChangedAt,
      moneyBlockedUntil: prior.moneyBlockedUntil,
    });
    await expectAudit(tpin, "agent.tpin_reset", actor.id, actor.role, id, [passwordHash, number]);

    await database.db
      .update(agentCredentials)
      .set({ mustChange: true, temporaryExpiresAt: new Date(0) })
      .where(eq(agentCredentials.agentId, id));
    const resetAfter = Date.now();
    const reset = await call("POST", path + "/password/reset", cookie);
    expect(reset.statusCode).toBe(200);
    const { delivery: resetDelivery, temporaryPassword: leakedResetPassword } = reset.json();
    expect(leakedResetPassword).toBeUndefined();
    expect(resetDelivery).toEqual({
      email: "none",
      sms: "sent",
      emailMasked: null,
      smsMasked: `******${number.slice(-4)}`,
    });
    const temporaryPassword = lastDispatchedPassword;
    expect(reset.body).not.toContain(temporaryPassword);
    const updated = await credential(id);
    expect(updated).toMatchObject({
      generation: prior.generation + 3,
      mustChange: true,
      failedCount: 0,
      lockedUntil: null,
    });
    expect(await verifyPassword(updated.passwordHash, temporaryPassword)).toBe(true);
    expect(await verifyPassword(updated.passwordHash, fakePassword)).toBe(false);
    expect(updated.temporaryExpiresAt!.getTime()).toBeGreaterThanOrEqual(
      resetAfter + config.TEMP_CREDENTIAL_TTL_HOURS * 3_600_000,
    );
    const detail = await call("GET", path, cookie);
    expect(detail.json().password.temporaryExpiresAt).toBe(
      updated.temporaryExpiresAt!.toISOString(),
    );
    expect(detail.body).not.toContain(temporaryPassword);
    await expectAudit(reset, "agent.password_reset", actor.id, actor.role, id, [
      temporaryPassword,
      updated.passwordHash,
    ]);

    const clear = await call("POST", path + "/money-cooldown/clear", cookie);
    expect(clear.statusCode).toBe(200);
    expect((await credential(id)).moneyBlockedUntil).toBeNull();
    await expectAudit(clear, "agent.money_cooldown_clear", actor.id, actor.role, id);
  });

  it.each([
    ["banners", "banner", { linkRoute: "/wallet", sortOrder: 1 }, { linkRoute: "//other" }],
    ["notices", "notice", { severity: "warning" }, { severity: "invalid" }],
  ] as const)(
    "handles %s CRUD, validation and audit",
    async (resource, action, fields, invalid) => {
      const actor = await staff("manager");
      const cookie = cookieOf(await login(actor.email));
      const created = await call("POST", `/${resource}`, cookie, {
        ...content,
        ...fields,
        endsAt: "2027-01-02T00:00:00Z",
      });
      expect(created.statusCode).toBe(201);
      const row = created.json();
      expect(row).toMatchObject({ ...fields, updatedBy: actor.id, active: true });
      await expectAudit(created, `${action}.create`, actor.id, actor.role, row.id);

      for (const patch of [
        invalid,
        { title: "x".repeat(81) },
        { body: "x".repeat(501) },
        { startsAt: "not-a-date" },
        { endsAt: content.startsAt },
        { startsAt: "2027-01-03T00:00:00Z" },
      ]) {
        const response = await call("PATCH", `/${resource}/${row.id}`, cookie, patch);
        expect(response.statusCode).toBe(422);
        expect(response.json().code).toBe("VALIDATION_ERROR");
      }

      const updated = await call("PATCH", `/${resource}/${row.id}`, cookie, {
        active: false,
        endsAt: null,
      });
      expect(updated.statusCode).toBe(200);
      expect(updated.json()).toMatchObject({ active: false, endsAt: null });
      await expectAudit(updated, `${action}.update`, actor.id, actor.role, row.id);
      expect((await call("GET", `/${resource}`, cookie)).json()).toContainEqual(updated.json());

      const removed = await call("DELETE", `/${resource}/${row.id}`, cookie);
      expect(removed.statusCode).toBe(200);
      await expectAudit(removed, `${action}.delete`, actor.id, actor.role, row.id);
      expect((await call("GET", `/${resource}`, cookie)).json()).not.toContainEqual(updated.json());
      expect((await call("DELETE", `/${resource}/${row.id}`, cookie)).statusCode).toBe(404);
      expect((await call("PATCH", `/${resource}/${row.id}`, cookie, {})).statusCode).not.toBe(200);
      // The row stays, marked removed.
      const kept = await database.db.execute(
        sql`select removed_at is not null as removed from admin.${sql.identifier(resource)} where id = ${row.id}`,
      );
      expect(kept).toEqual([{ removed: true }]);
    },
  );

  it("handles service incidents list, upsert, validation, 404, delete and audit", async () => {
    const actor = await staff("support");
    const cookie = cookieOf(await login(actor.email));

    const initial = await call("GET", "/incidents", cookie);
    expect(initial.statusCode).toBe(200);
    expect(initial.json().length).toBeGreaterThanOrEqual(10);
    expect(initial.json()).toContainEqual({
      serviceCode: "recharge",
      titleKey: "services.recharge",
      incident: null,
    });

    const upserted = await call("PUT", "/incidents/recharge", cookie, {
      status: "degraded",
      message: "High latency",
      startsAt: "2026-11-25T09:00:00Z",
      endsAt: "2026-11-25T12:00:00Z",
    });
    expect(upserted.statusCode).toBe(200);
    expect(upserted.json()).toMatchObject({
      serviceCode: "recharge",
      status: "degraded",
      message: "High latency",
      updatedBy: actor.id,
    });
    await expectAudit(upserted, "incident.upsert", actor.id, actor.role, "recharge");

    const invalidRange = await call("PUT", "/incidents/recharge", cookie, {
      status: "down",
      startsAt: "2026-11-25T12:00:00Z",
      endsAt: "2026-11-25T12:00:00Z",
    });
    expect(invalidRange.statusCode).toBe(422);
    expect(invalidRange.json().code).toBe("VALIDATION_ERROR");

    expect(
      (await call("PUT", "/incidents/unknown-service", cookie, { status: "down" })).statusCode,
    ).toBe(404);
    expect((await call("DELETE", "/incidents/unknown-service", cookie)).statusCode).toBe(404);

    const removed = await call("DELETE", "/incidents/recharge", cookie);
    expect(removed.statusCode).toBe(204);
    await expectAudit(removed, "incident.delete", actor.id, actor.role, "recharge");

    const removedAgain = await call("DELETE", "/incidents/recharge", cookie);
    expect(removedAgain.statusCode).toBe(204);

    const created = await call("PUT", "/incidents/bbps", cookie, {
      status: "down",
      message: "Initial outage",
    });
    expect(created.statusCode).toBe(200);
    const createdStartsAt = created.json().startsAt;

    const edited = await call("PUT", "/incidents/bbps", cookie, {
      status: "down",
      message: "Updated message",
    });
    expect(edited.statusCode).toBe(200);
    expect(edited.json().startsAt).toBe(createdStartsAt);
    expect(edited.json().message).toBe("Updated message");
    await expectAudit(edited, "incident.upsert", actor.id, actor.role, "bbps");

    const beforeStoredStart = await call("PUT", "/incidents/bbps", cookie, {
      status: "down",
      endsAt: new Date(Date.parse(createdStartsAt) - 1000).toISOString(),
    });
    expect(beforeStoredStart.statusCode).toBe(422);
    expect(beforeStoredStart.json().code).toBe("VALIDATION_ERROR");

    expect((await call("DELETE", "/incidents/bbps", cookie)).statusCode).toBe(204);
    const cleared = (await call("GET", "/incidents", cookie)).json();
    expect(
      cleared.find((item: { serviceCode: string }) => item.serviceCode === "bbps").incident,
    ).toBeNull();
    const kept = await database.db.execute(
      sql`select service_code from service_incidents where removed_at is not null order by 1`,
    );
    expect(kept).toEqual([{ service_code: "bbps" }, { service_code: "recharge" }]);

    // Reporting it again starts a new incident.
    const reopened = await call("PUT", "/incidents/bbps", cookie, { status: "degraded" });
    expect(reopened.statusCode).toBe(200);
    expect(Date.parse(reopened.json().startsAt)).toBeGreaterThan(Date.parse(createdStartsAt));
    expect((await call("DELETE", "/incidents/bbps", cookie)).statusCode).toBe(204);
  });

  it("cannot delete content, downloads, incidents or staff rows", async () => {
    const [grants] = await database.db.execute(sql`select
      has_table_privilege('admin.banners', 'DELETE') as banners,
      has_table_privilege('admin.notices', 'DELETE') as notices,
      has_table_privilege('admin.downloads', 'DELETE') as downloads,
      has_table_privilege('admin.backoffice_users', 'DELETE') as staff,
      has_table_privilege('public.service_incidents', 'DELETE') as incidents`);
    expect(grants).toEqual({
      banners: false,
      notices: false,
      downloads: false,
      staff: false,
      incidents: false,
    });
  });

  const testAccount = () => ({
    bankName: "Fictional Credit Test Bank",
    accountLast4: "0042",
    ifsc: "FICT0000042",
    accountRef: `credit-test-${randomUUID()}`,
    modes: ["neft", "cash"] as const,
  });

  async function creditAccount() {
    const values = testAccount();
    const [account] = await database.db
      .insert(creditAccounts)
      .values({ ...values, modes: [...values.modes] })
      .returning();
    return account!;
  }

  async function creditRequest(options: {
    state?: "pending" | "failed";
    slipId?: string;
    agentId: string;
    accountId: string;
  }) {
    const utr = randomUUID().replaceAll("-", "").slice(0, 16).toUpperCase();
    const [row] = await portal<{ id: string }[]>`
      INSERT INTO credit_requests (agent_id, account_id, mode, amount, utr, deposit_date, state, slip_id, remarks)
      VALUES (${options.agentId}, ${options.accountId}, 'neft', 125000, ${utr}, '2026-11-19',
        ${options.state ?? "pending"}, ${options.slipId ?? null}, 'Fictional deposit')
      RETURNING id
    `;
    return { id: row!.id, utr };
  }

  it("restricts credit reads, decisions and bank account management by role", async () => {
    const account = await creditAccount();
    const { id: agentId } = await agent();
    const { id } = await creditRequest({ agentId, accountId: account.id });
    for (const role of roles) {
      const cookie = cookieOf(await login((await staff(role)).email));
      const detail = await call("GET", `/credit/requests/${id}`, cookie);
      const list = await call("GET", "/credit/requests?from=2026-11-19&to=2026-11-19", cookie);
      const accounts = await call("GET", "/credit/accounts", cookie);
      expect(detail.statusCode).toBe(role === "admin" ? 403 : 200);
      expect(list.statusCode).toBe(role === "admin" ? 403 : 200);
      expect(accounts.statusCode).toBe(role === "admin" ? 200 : 403);
      if (role !== "admin") {
        expect((await call("POST", "/credit/accounts", cookie, testAccount())).statusCode).toBe(
          403,
        );
        expect(
          (await call("PATCH", `/credit/accounts/${account.id}`, cookie, { active: false }))
            .statusCode,
        ).toBe(403);
      }
      if (role !== "manager")
        expect(
          (await call("POST", `/credit/requests/${id}/decision`, cookie, { decision: "approve" }))
            .statusCode,
        ).toBe(403);
    }
  });

  it("creates, edits and deactivates bank accounts with immutable identifiers", async () => {
    const admin = await staff("admin");
    const cookie = cookieOf(await login(admin.email));
    const values = testAccount();
    const created = await call("POST", "/credit/accounts", cookie, values);
    expect(created.statusCode).toBe(201);
    const { id } = created.json();
    expect(created.json()).toMatchObject({ ...values, active: true });
    await expectAudit(created, "credit_account.create", admin.id, admin.role, id);

    const duplicate = await call("POST", "/credit/accounts", cookie, values);
    expect(duplicate.statusCode).toBe(409);
    expect(duplicate.json().code).toBe("ACCOUNT_REF_EXISTS");
    for (const invalid of [
      { ...values, accountLast4: "12345" },
      { ...values, ifsc: "INVALID" },
      { ...values, accountRef: "with spaces" },
      { ...values, bankName: "a".repeat(81) },
      { ...values, modes: [] },
    ]) {
      expect((await call("POST", "/credit/accounts", cookie, invalid)).statusCode).toBe(422);
    }
    for (const immutable of [
      { accountRef: "different" },
      { accountLast4: "0043" },
      { ifsc: "FICT0000043" },
    ])
      expect((await call("PATCH", `/credit/accounts/${id}`, cookie, immutable)).statusCode).toBe(
        422,
      );

    const edit = { bankName: "Fictional Renamed Bank", modes: ["imps"], active: false };
    const updated = await call("PATCH", `/credit/accounts/${id}`, cookie, edit);
    expect(updated.statusCode).toBe(200);
    expect(updated.json()).toMatchObject({ ...values, ...edit });
    await expectAudit(updated, "credit_account.update", admin.id, admin.role, id);
    const list = await call("GET", `/credit/accounts?search=${values.accountRef}`, cookie);
    expect(list.json()).toEqual({ items: [updated.json()], nextCursor: null });
  });

  it("pages through duplicate bank names and searches across all accounts", async () => {
    const cookie = cookieOf(await login((await staff("admin")).email));
    const bankName = "Fictional_Paging Bank";
    const accounts = await database.db
      .insert(creditAccounts)
      .values(
        Array.from({ length: 23 }, (_, index) => ({
          ...testAccount(),
          bankName,
          accountLast4: String(4000 + index),
          ifsc: `TEST000${4000 + index}`,
          modes: ["neft" as const],
          active: index !== 22,
        })),
      )
      .returning();
    const list = (params: Record<string, string>) =>
      call("GET", `/credit/accounts?${new URLSearchParams(params)}`, cookie);
    const search = bankName.toLowerCase();
    const first = await list({ search });
    expect(first.statusCode).toBe(200);
    const { items, nextCursor } = first.json();
    expect(items).toHaveLength(20);
    expect(nextCursor).toEqual(expect.any(String));
    const second = await list({ search, cursor: nextCursor });
    expect(second.statusCode).toBe(200);
    expect(second.json().items).toHaveLength(3);
    expect(second.json().nextCursor).toBeNull();
    expect([...items, ...second.json().items].map((row: { id: string }) => row.id)).toEqual(
      accounts.map(({ id }) => id).sort(),
    );
    const searches: Record<string, string>[] = [
      { search: "test0004022" },
      { search, active: "false", pageSize: "1" },
    ];
    for (const params of searches) {
      const found = await list(params);
      expect(found.statusCode).toBe(200);
      expect(found.json()).toEqual({
        items: [expect.objectContaining({ id: accounts[22]!.id, active: false })],
        nextCursor: null,
      });
    }
    expect((await list({ search: "fictional%paging" })).json().items).toEqual([]);
    expect((await list({ cursor: "invalid" })).statusCode).toBe(422);
  });

  it("publishes deposit details and replaces branch lists atomically", async () => {
    const admin = await staff("admin");
    const cookie = cookieOf(await login(admin.email));
    const account = await creditAccount();
    const path = `/credit/accounts/${account.id}`;
    const depositDetails = {
      accountNumber: "100000000042",
      accountHolder: "Fixture Wallet Company",
      accountBranch: "Main branch",
      acceptsCheque: true,
      challanTemplate: "indian_bank",
      instructions: "Keep the receipt.",
    };
    const cashBranches = Array.from({ length: 150 }, (_, index) => ({
      name: `Branch ${index + 1}`,
      city: "Pune",
      state: "Maharashtra",
      address: "10 Fictional Road, Fictional Area",
      pinCode: "411001",
    }));
    const invalid = await call("PATCH", path, cookie, {
      depositDetails: { ...depositDetails, accountNumber: "100000000043" },
      cashBranches,
    });
    expect(invalid.statusCode).toBe(422);
    const afterInvalid = await call("GET", `/credit/accounts?search=${account.accountRef}`, cookie);
    expect(afterInvalid.json().items).toContainEqual(
      expect.objectContaining({ id: account.id, depositDetails: null, cashBranches: [] }),
    );
    const saved = await call("PATCH", path, cookie, { depositDetails, cashBranches });
    expect(saved.statusCode).toBe(200);
    expect(saved.json()).toMatchObject({ depositDetails, cashBranches, modes: ["neft", "cash"] });
    await expectAudit(saved, "credit_account.update", admin.id, admin.role, account.id, [
      depositDetails.accountNumber,
    ]);
    const cleared = await call("PATCH", path, cookie, { depositDetails: null, cashBranches: [] });
    expect(cleared.statusCode).toBe(200);
    expect(cleared.json()).toMatchObject({ depositDetails: null, cashBranches: [] });
  });

  it("queues and audits exactly one decision and rejects requests that are no longer pending", async () => {
    const account = await creditAccount();
    const { id: agentId } = await agent();
    const { id, utr } = await creditRequest({ agentId, accountId: account.id });
    const manager = await staff("manager");
    const cookie = cookieOf(await login(manager.email));
    const url = `/credit/requests/${id}/decision`;
    expect((await call("POST", url, cookie, { decision: "reject" })).statusCode).toBe(422);
    const note = "Fictional decision note";
    expect(
      (await call("POST", url, cookie, { decision: "approve", note: "n".repeat(201) })).statusCode,
    ).toBe(422);

    const body = { decision: "reject", reasonCode: "UTR_NOT_FOUND", note };
    const responses = await Promise.all([
      call("POST", url, cookie, body),
      call("POST", url, cookie, body),
    ]);
    const accepted = responses.find((response) => response.statusCode === 200)!;
    const conflict = responses.find((response) => response.statusCode === 409)!;
    expect(accepted?.json()).toMatchObject({
      decisionStatus: "queued",
      decidedBy: manager.name,
      state: "pending",
    });
    expect(conflict?.json().code).toBe("ALREADY_DECIDED");
    const rows = await database.db
      .select()
      .from(creditDecisions)
      .where(eq(creditDecisions.requestId, id));
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      ...body,
      actor: "admin",
      decidedBy: manager.id,
      status: "queued",
      attempts: 0,
    });
    await expectAudit(accepted, "credit.reject", manager.id, manager.role, id, [utr, note]);
    const [event] = await database.db
      .select()
      .from(auditLog)
      .where(eq(auditLog.requestId, String(accepted.headers["x-request-id"])));
    expect(event?.meta).toMatchObject({ amount: 125000, utrMasked: `****${utr.slice(-4)}` });

    const pending = await creditRequest({ agentId, accountId: account.id });
    const approved = await call("POST", `/credit/requests/${pending.id}/decision`, cookie, {
      decision: "approve",
    });
    expect(approved.statusCode).toBe(200);
    await expectAudit(approved, "credit.approve", manager.id, manager.role, pending.id, [
      pending.utr,
    ]);

    const failed = await creditRequest({ agentId, accountId: account.id, state: "failed" });
    const notPending = await call("POST", `/credit/requests/${failed.id}/decision`, cookie, {
      decision: "approve",
    });
    expect(notPending.statusCode).toBe(409);
    expect(notPending.json().code).toBe("NOT_PENDING");
  });

  it("pages newest first and filters credit requests by inclusive IST creation date, state and agent", async () => {
    const account = await creditAccount();
    const reviewer = await staff("officer");
    const cookie = cookieOf(await login(reviewer.email));
    const { id: agentId, mobile } = await agent();
    const name = "Fictional Credit Pagination Agent";
    await database.db.update(agents).set({ name }).where(eq(agents.id, agentId));
    const other = await agent();
    await portal`
      INSERT INTO credit_requests (agent_id, account_id, mode, amount, deposit_date, state, created_at)
      SELECT ${agentId}::uuid, ${account.id}::uuid, 'cash', 125000, '2026-11-18'::date, 'pending',
        CASE WHEN n = 1 THEN '2026-11-18T18:30:00Z'::timestamptz ELSE '2026-11-19T18:29:59Z'::timestamptz END
      FROM generate_series(1, 52) AS n
    `;
    await portal`
      INSERT INTO credit_requests (agent_id, account_id, mode, amount, deposit_date, state, created_at)
      VALUES
        (${agentId}, ${account.id}, 'cash', 10000, '2026-11-19', 'pending', '2026-11-18T18:29:59Z'),
        (${agentId}, ${account.id}, 'cash', 10000, '2026-11-19', 'pending', '2026-11-19T18:30:00Z'),
        (${agentId}, ${account.id}, 'cash', 10000, '2026-11-19', 'failed', '2026-11-19T00:00:00Z'),
        (${other.id}, ${account.id}, 'cash', 10000, '2026-11-19', 'pending', '2026-11-19T00:00:00Z')
    `;
    const path = "/credit/requests?from=2026-11-19&to=2026-11-19";
    const query = `${path}&state=pending&agent=${agentId}`;
    const first = await call("GET", query, cookie);
    expect(first.statusCode).toBe(200);
    const page = first.json();
    expect(page.items).toHaveLength(50);
    expect(page.items[0]).toMatchObject({
      agent: { id: agentId, name, mobileMasked: `******${mobile.slice(-4)}` },
      state: "pending",
      account: { bankName: account.bankName, accountLast4: "0042" },
      amount: 125000,
      createdAt: "2026-11-19T18:29:59.000Z",
      decisionStatus: "none",
    });
    const second = (await call("GET", `${query}&cursor=${page.nextCursor}`, cookie)).json();
    expect(second.items).toHaveLength(2);
    expect(new Set([...page.items, ...second.items].map((item) => item.id)).size).toBe(52);
    expect(second.items[1].createdAt).toBe("2026-11-18T18:30:00.000Z");
    expect(second.nextCursor).toBeNull();

    expect(
      (await call("GET", `${path}&state=failed&agent=credit%20pagination`, cookie)).json().items,
    ).toMatchObject([{ state: "failed", agent: { id: agentId } }]);
    expect(
      (await call("GET", `${path}&state=failed&agent=${mobile}`, cookie)).json().items,
    ).toHaveLength(1);
    expect((await call("GET", `${query}&cursor=bad`, cookie)).statusCode).toBe(422);
    expect(
      (await call("GET", "/credit/requests?from=2026-11-01&to=2026-12-01", cookie)).statusCode,
    ).toBe(200);
    expect(
      (await call("GET", "/credit/requests?from=2026-11-01&to=2026-12-02", cookie)).statusCode,
    ).toBe(422);
    expect(
      (await call("GET", "/credit/requests?from=2026-11-20&to=2026-11-19", cookie)).statusCode,
    ).toBe(422);
  });

  it("serves a slip only to the staff session that obtained a valid unexpired token", async () => {
    const account = await creditAccount();
    const { id: agentId } = await agent();
    const slipId = randomUUID();
    const data = Buffer.from("%PDF-1.7\n%\xff\x00bytes\n%%EOF\n", "latin1");
    const hash = createHash("sha256").update(data).digest("hex");
    // Use a different key version from the one currently used for writes.
    const dataEnc = createSealer({ ...config, DATA_KEY_CURRENT_VERSION: "2" }).seal(
      data.toString("base64"),
    );
    await portal`
      INSERT INTO credit_slips (id, agent_id, content_type, size, sha256, data_enc)
      VALUES (${slipId}, ${agentId}, 'application/pdf', ${data.length}, ${hash}, ${dataEnc})
    `;
    const { id, utr } = await creditRequest({ agentId, accountId: account.id, slipId });
    const support = await staff("support");
    const cookie = cookieOf(await login(support.email));
    const otherSession = cookieOf(await login(support.email));
    const otherStaff = cookieOf(await login((await staff("officer")).email));
    const detail = await call("GET", `/credit/requests/${id}`, cookie);
    expect(detail.json()).toMatchObject({ hasSlip: true, slipContentType: "application/pdf", utr });
    const issued = await call("POST", `/credit/requests/${id}/slip-url`, cookie);
    expect(issued.statusCode).toBe(200);
    const { grant, expiresAt } = issued.json();
    expect(Date.parse(expiresAt) - Date.now()).toBeGreaterThan(295_000);
    const key = `credit:slip:${createHash("sha256").update(grant).digest("hex")}`;
    expect(await redis.ttl(key)).toBeGreaterThan(295);
    const viewSlip = (session?: string, payload = { grant }) =>
      call("POST", "/credit/slips/view", session, payload);
    const view = await viewSlip(cookie);
    expect(view.statusCode).toBe(200);
    expect(view.rawPayload).toEqual(data);
    expect(view.headers).toMatchObject({
      "content-type": "application/pdf",
      "content-disposition": 'attachment; filename="slip.pdf"',
      "cache-control": "no-store",
      "x-content-type-options": "nosniff",
      "content-security-policy":
        "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'; sandbox",
    });
    await expectAudit(view, "credit.slip_view", support.id, support.role, slipId, [grant]);
    expect((await viewSlip()).statusCode).toBe(401);
    for (const session of [otherStaff, otherSession])
      expect((await viewSlip(session)).statusCode).toBe(404);
    expect((await call("GET", `/credit/slips/${grant}`, cookie)).statusCode).toBe(404);
    expect((await viewSlip(cookie, { grant: "a".repeat(43) })).statusCode).toBe(404);
    expect((await viewSlip(cookie, { grant: "short" })).statusCode).toBe(422);
    await redis.pexpire(key, 1);
    await expect.poll(() => redis.exists(key)).toBe(0);
    expect((await viewSlip(cookie)).statusCode).toBe(404);
  });

  it.each(["plaintext", "corrupt ciphertext", "wrong digest"] as const)(
    "handles stored slip with %s",
    async (kind) => {
      const account = await creditAccount();
      const { id: agentId } = await agent();
      const slipId = randomUUID();
      const data = Buffer.from("%PDF-1.7\n%%EOF\n");
      const hash = createHash("sha256").update(data).digest("hex");
      let dataEnc = createSealer(config).seal(data.toString("base64"));
      if (kind === "corrupt ciphertext") {
        const [version, ciphertext] = dataEnc.split(".");
        const bytes = Buffer.from(ciphertext!, "base64");
        bytes[bytes.length - 1] = bytes[bytes.length - 1]! ^ 1;
        dataEnc = `${version}.${bytes.toString("base64")}`;
      }
      await portal`
        INSERT INTO credit_slips (id, agent_id, content_type, size, sha256, data, data_enc)
        VALUES (${slipId}, ${agentId}, 'application/pdf', ${data.length},
          ${kind === "wrong digest" ? "0".repeat(64) : hash},
          ${kind === "plaintext" ? data : null}, ${kind === "plaintext" ? null : dataEnc})
      `;
      const { id } = await creditRequest({ agentId, accountId: account.id, slipId });
      const support = await staff("support");
      const cookie = cookieOf(await login(support.email));
      const issued = await call("POST", `/credit/requests/${id}/slip-url`, cookie);
      expect(issued.statusCode).toBe(200);
      const { grant } = issued.json();
      const view = await call("POST", "/credit/slips/view", cookie, { grant });

      if (kind === "plaintext") {
        expect(view.statusCode).toBe(200);
        expect(view.rawPayload).toEqual(data);
        await expectAudit(view, "credit.slip_view", support.id, support.role, slipId, [grant]);
      } else {
        expect(view.statusCode).toBe(500);
        expect(view.headers["content-type"]).toMatch(/^application\/problem\+json/);
        expect(view.headers["content-disposition"]).toBeUndefined();
        expect(view.json()).toMatchObject({ status: 500, code: "SLIP_INTEGRITY_ERROR" });
        await expectAudit(view, "credit.slip_view_failed", support.id, support.role, slipId, [
          grant,
          dataEnc,
        ]);
      }
    },
  );

  it("restores fixture accounts and clears only staff fixture login counters on reset", async () => {
    const folder = await mkdtemp(join(tmpdir(), "admin-credit-fixtures-"));
    const marker = join(folder, "test-auth");
    const run = (...args: string[]) =>
      promisify(execFile)(process.execPath, ["--import", "tsx", "src/tools/fixtures.ts", ...args], {
        cwd: fileURLToPath(new URL("..", import.meta.url)),
        env: {
          ...process.env,
          ...fakeEnv,
          DATABASE_URL: adminUri,
          REDIS_URL: redisUri,
          DEPLOY_ENV: "test",
          TEST_AUTH_HOST_MARKER: marker,
          ADMIN_FIXTURE_PASSWORD: fakePassword,
        },
      });
    const fixtures = () =>
      database.db
        .select({
          id: creditAccounts.id,
          bankName: creditAccounts.bankName,
          accountLast4: creditAccounts.accountLast4,
          ifsc: creditAccounts.ifsc,
          accountRef: creditAccounts.accountRef,
          modes: creditAccounts.modes,
          active: creditAccounts.active,
        })
        .from(creditAccounts)
        .where(sql`${creditAccounts.accountRef} IN ('fict-bank-0001', 'fict-coop-0002')`)
        .orderBy(creditAccounts.accountRef);
    try {
      await writeFile(marker, "");
      await run();
      const initial = await fixtures();
      expect(initial).toMatchObject([
        {
          bankName: "Fictional Bank",
          accountLast4: "0001",
          ifsc: "FICT0000001",
          accountRef: "fict-bank-0001",
          modes: ["neft", "rtgs", "imps"],
          active: true,
        },
        {
          bankName: "Fictional Cooperative Bank",
          accountLast4: "0002",
          ifsc: "FICT0000002",
          accountRef: "fict-coop-0002",
          modes: ["neft", "imps", "cash"],
          active: true,
        },
      ]);
      await run();
      expect(await fixtures()).toEqual(initial);
      const changed = {
        bankName: "Fictional edited bank",
        accountLast4: "0099",
        ifsc: "FICT0000099",
        modes: ["cash"] as "cash"[],
        active: false,
      };
      await database.db
        .update(creditAccounts)
        .set(changed)
        .where(eq(creditAccounts.id, initial[0]!.id));

      const emailKey = (email: string) =>
        `login:email:${createHash("sha256").update(email).digest("hex")}`;
      const emails = roles.map((role) => `${role}@backoffice.example`);
      const unrelatedEmail = "unrelated@backoffice.example";
      for (const email of [...emails, unrelatedEmail]) await limitLoginEmail(redis, email);
      const ips = ["192.0.2.10", "2001:db8::10"];
      for (const remoteAddress of ips) {
        const response = await app.inject({
          method: "POST",
          url: "/admin/auth/v1/login",
          remoteAddress,
          headers: csrf,
          payload: {},
        });
        expect(response.statusCode).toBe(422);
      }
      const loginKeys = [
        ...emails.map(emailKey),
        ...ips.map((ip) => `login:ip:POST/admin/auth/v1/login-${ip}`),
      ];
      const unrelatedKeys = [
        `login:ip:POST/admin/auth/v1/bootstrap-${ips[0]}`,
        `login:ip:POST/admin/auth/v1/login-other-${ips[0]}`,
        "session:fixture-reset-test",
      ];
      for (const key of unrelatedKeys) await redis.set(key, "1", "EX", 900);
      const otherKeys = [emailKey(unrelatedEmail), ...unrelatedKeys];

      await run();
      expect((await fixtures())[0]).toMatchObject(changed);
      expect(await redis.mget(...loginKeys)).toEqual(loginKeys.map(() => "1"));
      await run("--reset");
      expect(await fixtures()).toEqual(initial);
      expect(await redis.mget(...loginKeys)).toEqual(loginKeys.map(() => null));
      expect(await redis.mget(...otherKeys)).toEqual(otherKeys.map(() => "1"));
    } finally {
      await rm(folder, { recursive: true, force: true });
    }
  });

  it("grants app content reads and rejects staff reads or content writes", async () => {
    expect(await portal`select title from admin.banners`).toBeInstanceOf(Array);
    expect(await portal`select severity from admin.notices`).toBeInstanceOf(Array);
    await expect(portal`select id from admin.backoffice_users`).rejects.toMatchObject({
      code: "42501",
    });
    await expect(
      portal`delete from admin.banners where id = ${randomUUID()}`,
    ).rejects.toMatchObject({ code: "42501" });
  });
  it("answers support tickets and reviews IIBF certificates with column-level grants and audit", async () => {
    const sealer = createSealer(config);
    const subject = await agent();
    const manager = await staff("manager");
    const officer = await staff("officer");
    const support = await staff("support");
    const cookies = {
      manager: cookieOf(await login(manager.email)),
      officer: cookieOf(await login(officer.email)),
      support: cookieOf(await login(support.email)),
    };
    const [ticket] = await portal`
      insert into support_tickets (agent_id, subject_enc, description_enc)
      values (${subject.id}, ${sealer.seal("Payout late")}, ${sealer.seal("Where is my money?")})
      returning id`;
    const id = String(ticket!.id);

    const list = await call("GET", "/support/tickets?status=open", cookies.officer);
    expect(list.statusCode).toBe(200);
    expect(list.json().items.map((item: { id: string }) => item.id)).toContain(id);
    const detail = await call("GET", `/support/tickets/${id}`, cookies.officer);
    expect(detail.json()).toMatchObject({
      subject: "Payout late",
      description: "Where is my money?",
    });
    expect(
      (
        await call("POST", `/support/tickets/${id}/status`, cookies.officer, {
          status: "in_review",
        })
      ).statusCode,
    ).toBe(403);
    const reviewing = await call("POST", `/support/tickets/${id}/status`, cookies.support, {
      status: "in_review",
      remark: "  Looking into it  ",
    });
    expect(reviewing.json()).toMatchObject({
      status: "in_review",
      remarks: [{ authorKind: "staff", staffName: expect.any(String), text: "Looking into it" }],
    });
    await expectAudit(reviewing, "support.ticket.in_review", support.id, "support", id);
    const [stored] = await portal`select text_enc from support_remarks where ticket_id = ${id}`;
    expect(sealer.unseal(String(stored!.text_enc))).toBe("Looking into it");
    const standalone = await call("POST", `/support/tickets/${id}/remarks`, cookies.support, {
      text: "Bank confirmed receipt.",
    });
    expect(standalone.json()).toMatchObject({
      status: "in_review",
      remarks: [{ text: "Looking into it" }, { text: "Bank confirmed receipt." }],
    });
    await expectAudit(standalone, "support.ticket.remark_added", support.id, "support", id);
    const resolved = await call("POST", `/support/tickets/${id}/status`, cookies.manager, {
      status: "resolved",
    });
    expect(resolved.json().status).toBe("resolved");
    expect(
      (
        await call("POST", `/support/tickets/${id}/status`, cookies.manager, {
          status: "in_review",
        })
      ).statusCode,
    ).toBe(409);

    await portal`
      insert into agent_iibf_certificates (agent_id, content_type, size, sha256, data)
      values (${subject.id}, 'application/pdf', 8, 'x', ${Buffer.from("%PDF-1.4")})`;
    expect((await call("GET", "/iibf/certificates", cookies.support)).statusCode).toBe(403);
    const queue = await call("GET", "/iibf/certificates", cookies.officer);
    expect(queue.json().items.map((item: { agent: { id: string } }) => item.agent.id)).toContain(
      subject.id,
    );
    const file = await call("GET", `/iibf/certificates/${subject.id}`, cookies.officer);
    expect(Buffer.from(file.json().data, "base64").toString()).toBe("%PDF-1.4");
    expect(
      (
        await call("POST", `/iibf/certificates/${subject.id}/decision`, cookies.officer, {
          decision: "reject",
        })
      ).statusCode,
    ).toBe(422);
    const rejected = await call(
      "POST",
      `/iibf/certificates/${subject.id}/decision`,
      cookies.officer,
      {
        decision: "reject",
        reason: "Image is blurred",
      },
    );
    expect(rejected.json()).toMatchObject({ status: "rejected", reviewReason: "Image is blurred" });
    await expectAudit(rejected, "iibf.reject", officer.id, "officer", subject.id);
    expect(
      (
        await call("POST", `/iibf/certificates/${subject.id}/decision`, cookies.officer, {
          decision: "approve",
        })
      ).statusCode,
    ).toBe(409);
    await expect(
      database.db.execute(sql`update agent_iibf_certificates set size = 1`),
    ).rejects.toThrow();
  });

  it("shows an agent's KYC record to manager and officer only, and audits each document view", async () => {
    const subject = await agent();
    const manager = await staff("manager");
    const officer = await staff("officer");
    const support = await staff("support");
    const cookies = {
      manager: cookieOf(await login(manager.email)),
      officer: cookieOf(await login(officer.email)),
      support: cookieOf(await login(support.email)),
    };
    const documentId = "dabcdef0123456789abcdef0";
    const pdf = Buffer.from("%PDF-1.4\n%%EOF\n");
    const record = {
      captured: [
        {
          key: "aadhaar",
          title: "Aadhaar",
          fields: [{ key: "number", label: "Aadhaar number", value: "XXXXXXXX0124", masked: true }],
        },
      ],
      documents: [
        {
          documentId,
          type: "shop_photo_night",
          label: "Shop photo (night)",
          contentType: "application/pdf",
          sizeBytes: pdf.length,
          uploadedAt: "2026-11-21T09:00:00.000Z",
          status: "pending",
          reason: null,
        },
      ],
    };
    const seen: string[] = [];
    const core = createCoreKyc({ CORE_BASE_URL: "http://core.test" }, async (input, init) => {
      const url = new URL(String(input));
      seen.push(url.pathname);
      const headers = new Headers(init?.headers);
      expect(headers.get("x-request-id")).toBeTruthy();
      if (url.pathname.endsWith("/record")) return Response.json(record);
      if (url.pathname.endsWith(`/documents/${documentId}`))
        return Response.json({
          documentId,
          contentType: "application/pdf",
          filename: "x.pdf",
          sizeBytes: pdf.length,
          contentBase64: pdf.toString("base64"),
        });
      return new Response(null, { status: 404 });
    });
    const kycApp = await buildApp(config, { database, redis, core });
    const kyc = (url: string, cookie?: string) =>
      kycApp.inject({
        url: mapAdminPath(url),
        headers: { ...csrf, ...(cookie ? { cookie } : {}) },
      });
    try {
      expect((await kyc(`/agents/${subject.id}/kyc`)).statusCode).toBe(401);
      for (const denied of [cookies.support])
        expect((await kyc(`/agents/${subject.id}/kyc`, denied)).statusCode).toBe(403);
      expect(seen).toEqual([]);
      const read = await kyc(`/agents/${subject.id}/kyc`, cookies.officer);
      expect(read.statusCode).toBe(200);
      expect(read.json().documents[0].type).toBe("shop_photo_night");
      expect(read.headers["cache-control"]).toBe("no-store");
      const file = await kyc(`/agents/${subject.id}/kyc/documents/${documentId}`, cookies.manager);
      expect(Buffer.from(file.json().contentBase64, "base64").equals(pdf)).toBe(true);
      const [view] = await database.db
        .select()
        .from(auditLog)
        .where(
          and(
            eq(auditLog.requestId, String(file.headers["x-request-id"])),
            eq(auditLog.action, "admin.agent.kyc.document.viewed"),
          ),
        );
      expect(view).toMatchObject({
        actorId: manager.id,
        target: subject.id,
        meta: { role: "manager", documentId },
      });
      expect(JSON.stringify(view)).not.toContain(pdf.toString("base64"));
      expect(
        (await kyc(`/agents/${subject.id}/kyc/documents/dnotfound0000000000`, cookies.manager))
          .statusCode,
      ).toBe(404);
      expect(
        (await kyc(`/agents/${subject.id}/kyc/documents/bad%20id`, cookies.manager)).statusCode,
      ).toBe(422);
      expect((await kyc(`/agents/${randomUUID()}/kyc`, cookies.manager)).statusCode).toBe(404);
    } finally {
      await kycApp.close();
    }
    const unconfigured = await call("GET", `/agents/${subject.id}/kyc`, cookies.officer);
    expect([unconfigured.statusCode, unconfigured.json().code]).toEqual([
      503,
      "SERVICE_UNAVAILABLE",
    ]);
  });

  describe("P7 KYC review portal", () => {
    const origin = config.KYC_WEB_ORIGIN!;
    const headers = { origin, "x-requested-with": "admin" };
    const doc = {
      documentId: "fictional-doc",
      type: "proof",
      label: "Proof",
      contentType: "application/pdf",
      sizeBytes: 13,
      uploadedAt: "2026-11-01T00:00:00.000Z",
      status: "pending",
      reasonCode: null,
    } as const;
    const pdf = Buffer.from("%PDF-1.7\nTest");
    const reasonCode = "DOCUMENT_UNREADABLE";
    const filter = { from: "2026-11-01T00:00:00Z", until: "2026-11-08T00:00:00Z" };
    const makeReview = (n: number): ReviewDetail => ({
      reviewId: `fictional-review-0${n}`,
      agentId: randomUUID(),
      agentMobile: `999900000${n}`,
      agentName: `Fictional agent ${n}`,
      submittedAt: `2026-11-0${n === 6 ? 8 : n}T10:00:00.000Z`,
      status: "pending",
      decidedAt: null,
      version: 1,
      documentCount: 1,
      captured: [],
      documents: [{ ...doc }],
      decisionHistory: [],
    });
    let reviews: ReviewDetail[];
    let one: ReviewDetail;
    let two: ReviewDetail;
    let three: ReviewDetail;
    let four: ReviewDetail;
    let five: ReviewDetail;
    let six: ReviewDetail;
    let kycApp: typeof app;
    let kycOwner: Database;
    let kycDatabase: Database;
    let kycRedis: typeof redis;
    let officerA: Awaited<ReturnType<typeof staff>>;
    let officerB: typeof officerA;
    let manager: typeof officerA;
    let disabledOfficer: typeof officerA;
    let support: typeof officerA;
    let crmUser: typeof officerA;
    let a: string;
    let b: string;
    let mgr: string;
    let crm: string;
    const cursors: (string | null)[] = [];
    let writeCount = 0;
    const reasonItem = {
      code: reasonCode,
      label: "Unreadable",
      labelEn: "Unreadable",
      labelHi: "अपठनीय",
      status: "active",
      scope: "both",
      version: 1,
    };
    const reasonWrites: { path: string; method: string; body: Record<string, unknown> }[] = [];
    function reasonWrite(path: string, method: string, options?: RequestInit) {
      const body = JSON.parse(String(options?.body));
      expect(options?.headers).toMatchObject({ "idempotency-key": body.clientRef });
      reasonWrites.push({ path, method, body });
      if (body.code === reasonCode) return problem(409, "KYC_REASON_CODE_EXISTS");
      if (body.expectedVersion === 9) return problem(409, "KYC_REASON_VERSION_MISMATCH");
      return Response.json({
        ...reasonItem,
        code: "PHOTO_BLURRED",
        status: path.endsWith("/retire") ? "retired" : "active",
        version: (body.expectedVersion ?? 0) + 1,
      });
    }

    function callKyc(
      method: InjectOptions["method"],
      path: string,
      cookie?: string,
      payload?: object,
      requestHeaders: Record<string, string> = headers,
    ) {
      return kycApp.inject({
        method,
        url: mapAdminPath(path),
        headers: { ...requestHeaders, ...(cookie && { cookie }) },
        payload,
      });
    }

    function signIn(user: typeof officerA, requestHeaders = headers) {
      return callKyc(
        "POST",
        "/login",
        undefined,
        { email: user.email, password: fakePassword },
        requestHeaders,
      );
    }
    function problem(status: number, code: string) {
      return Response.json({ code, detail: "Sensitive upstream value" }, { status });
    }
    const panFor = (agentId: string) => {
      const idx = reviews.findIndex((review) => review.agentId === agentId);
      return `ABCDE123${idx >= 0 ? idx + 1 : 9}F`;
    };

    beforeAll(async () => {
      const ownerUrl = new URL(pg!.getConnectionUri());
      const cluster = postgres(ownerUrl.href, { max: 1 });
      try {
        await cluster`CREATE DATABASE kyc_integration`;
      } finally {
        await cluster.end();
      }
      ownerUrl.pathname = "/kyc_integration";
      await migrateWithGrants(ownerUrl.href);
      kycOwner = createDatabase({ ...config, DATABASE_URL: ownerUrl.href });
      const runtimeUrl = new URL(adminUri);
      runtimeUrl.pathname = ownerUrl.pathname;
      kycDatabase = createDatabase({ ...config, DATABASE_URL: runtimeUrl.href });
      const cacheUrl = new URL(redisUri);
      cacheUrl.pathname = "/1";
      kycRedis = createRedis({ ...config, REDIS_URL: cacheUrl.href });
      await kycRedis.connect();

      const grant = { grants: ["kyc_document_verification" as const] };
      [officerA, officerB] = (
        await Promise.all([
          staff("kyc_officer", { ...grant, name: "Fictional KYC North" }, kycDatabase),
          staff("kyc_officer", { ...grant, name: "Fictional KYC South" }, kycDatabase),
        ])
      ).sort((left, right) => left.id.localeCompare(right.id)) as [
        typeof officerA,
        typeof officerB,
      ];
      manager = await staff(
        "kyc_manager",
        {
          grants: ["kyc_document_verification", "kyc_crm_agent", "kyc_profile_edit"],
        },
        kycDatabase,
      );
      support = await staff("support", {}, kycDatabase);
      crmUser = await staff("support", { grants: ["kyc_crm_agent"] }, kycDatabase);
      disabledOfficer = await staff("kyc_officer", { disabledAt: new Date() }, kycDatabase);
      await staff("officer", {}, kycDatabase);
      const transport = createCoreTransport(
        { ...config, CORE_BASE_URL: "https://core.invalid" },
        async (url, options) => {
          const parsed = new URL(String(url));
          const [, , , area, id, segment, docId] = parsed.pathname.split("/");
          const method = options?.method ?? "GET";
          if (parsed.pathname === "/v1/agents/lookup" && method === "POST") {
            const body = JSON.parse(String(options?.body ?? "{}")) as {
              pan?: string;
              mobile?: string;
            };
            const match = reviews.find((review) =>
              body.pan
                ? panFor(review.agentId) === body.pan
                : body.mobile
                  ? review.agentMobile === body.mobile
                  : false,
            );
            if (!match) {
              return Response.json(
                { code: "NOT_FOUND", message: "Agent not found" },
                { status: 404 },
              );
            }
            return Response.json({
              agentId: match.agentId,
              mobile: match.agentMobile,
              mobileMasked: `XXXXXX${match.agentMobile.slice(-4)}`,
              panMasked: `XXXXXX${panFor(match.agentId).slice(-4)}`,
              name: match.agentName ?? "Test Agent",
              status: "active",
            });
          }
          if (area === "reasons")
            return method === "GET"
              ? Response.json({ items: [reasonItem] })
              : reasonWrite(parsed.pathname, method, options);
          if (!id) {
            const agentMobile = parsed.searchParams.get("agentMobile");
            const agentPan = parsed.searchParams.get("agentPan");
            if (agentMobile || agentPan)
              return Response.json({
                items: reviews
                  .filter((review) =>
                    agentPan
                      ? panFor(review.agentId) === agentPan
                      : review.agentMobile === agentMobile,
                  )
                  .reverse(),
                nextCursor: null,
              });
            const cursor = parsed.searchParams.get("cursor");
            cursors.push(cursor);
            return Response.json({
              items: cursor ? [three, two, one] : [...reviews.slice(3)].reverse(),
              nextCursor: cursor ? null : "core-page-2",
            });
          }
          const review = reviews.find(({ reviewId }) => reviewId === id);
          if (!review) return problem(404, "KYC_REVIEW_NOT_FOUND");
          if (method === "GET" && segment === "documents") {
            if (docId !== doc.documentId) return problem(404, "KYC_DOCUMENT_NOT_FOUND");
            return Response.json({
              ...doc,
              sizeBytes: pdf.length,
              filename: "fixture.pdf",
              contentBase64: pdf.toString("base64"),
            });
          }
          if (method === "GET") return Response.json(review);
          writeCount++;
          const body = JSON.parse(String(options?.body));
          expect(options?.headers).toMatchObject({ "idempotency-key": body.clientRef });
          expect([officerA.id, officerB.id, manager.id]).toContain(body.actorRef);
          if (segment === "corrections") {
            if (review.status === "pending") return problem(409, "KYC_REVIEW_OPEN");
            if (body.expectedVersion !== review.version)
              return problem(409, "KYC_REVIEW_VERSION_MISMATCH");
            const pending: ReviewDetail = {
              ...review,
              reviewId: "kr_correction",
              status: "pending",
              version: 1,
              decidedAt: null,
              submittedAt: new Date().toISOString(),
              decisionHistory: [],
              correction: {
                sourceReviewId: id,
                actorRef: body.actorRef,
                reason: body.reason,
                reasonCode: body.reasonCode,
              },
            };
            reviews.push(pending);
            return Response.json(pending);
          }
          if (review.status !== "pending") return problem(409, "KYC_REVIEW_CLOSED");
          if (body.expectedVersion !== review.version)
            return problem(409, "KYC_REVIEW_VERSION_MISMATCH");
          if (method === "PUT") {
            review.version++;
            review.documents[0]!.type = body.type;
            return Response.json({ version: review.version, document: review.documents[0] });
          }
          if (body.documents[0]?.documentId !== doc.documentId)
            return problem(422, "VALIDATION_ERROR");
          review.version++;
          review.status = body.outcome;
          review.decidedAt = "2026-11-07T10:00:00.000Z";
          review.decisionHistory = [
            {
              ...body,
              reasonCode: body.reasonCode ?? null,
              version: review.version,
              decidedAt: review.decidedAt,
            },
          ];
          return Response.json(review);
        },
      );
      kycApp = await buildApp(config, {
        database: kycDatabase,
        redis: kycRedis,
        coreReviews: createCoreReviews(transport),
      });
      [a, b, mgr, crm] = (
        await Promise.all([signIn(officerA), signIn(officerB), signIn(manager), signIn(crmUser)])
      ).map(cookieOf) as [string, string, string, string];
    });

    beforeEach(async () => {
      [one, two, three, four, five, six] = [
        makeReview(1),
        makeReview(2),
        makeReview(3),
        makeReview(4),
        makeReview(5),
        makeReview(6),
      ];
      reviews = [one, two, three, four, five, six];
      cursors.length = 0;
      writeCount = 0;
      await kycOwner.db.transaction(async (tx) => {
        await tx.delete(kycAssignments);
        await tx.delete(kycReviews);
        await tx.update(kycSync).set({ cursor: null, lastOfficerId: null, revision: 0 });
      });
    });

    afterAll(async () => {
      await kycApp?.close();
      kycRedis?.disconnect();
      await kycDatabase?.close();
      await kycOwner?.close();
    });

    async function assignReview(review: ReviewDetail, officer: typeof officerA) {
      const assigned = await callKyc("POST", `/kyc/reviews/${review.reviewId}/reassign`, mgr, {
        officerId: officer.id,
        reason: "Fixture assignment",
      });
      // Round-robin may already have given this review to the officer.
      if (assigned.statusCode === 409 && assigned.json().code === "KYC_OFFICER_UNCHANGED") return;
      expect(assigned.statusCode, assigned.body).toBe(200);
    }

    async function syncReviews() {
      for (const syncPending of [true, false]) {
        const response = await callKyc("GET", "/kyc/queue/counts", a);
        expect(response.statusCode, response.body).toBe(200);
        expect(response.json().syncPending).toBe(syncPending);
      }
    }

    function rejection(remark: string) {
      return {
        clientRef: randomUUID(),
        expectedVersion: 1,
        outcome: "rejected",
        reasonCode,
        field: "personal.dob",
        remark,
        documents: [{ documentId: doc.documentId, outcome: "approved" }],
      };
    }

    async function prepareRejectedReview() {
      await assignReview(two, officerA);
      await syncReviews();
      const decision = await callKyc(
        "POST",
        `/kyc/reviews/${two.reviewId}/decision`,
        a,
        rejection("Fixture rejection"),
      );
      expect(decision.statusCode, decision.body).toBe(200);
    }

    it("restricts KYC origin sign-in and an existing admin session to KYC-entitled staff", async () => {
      const denied = await signIn(support);
      expect(denied.statusCode).toBe(403);
      expect(denied.headers["set-cookie"]).toBeUndefined();
      const legacy = await signIn(support, csrf);
      expect(legacy.statusCode).toBe(200);
      const cookie = cookieOf(legacy);
      expect((await callKyc("GET", "/me", cookie)).statusCode).toBe(403);
      expect((await callKyc("GET", "/me", cookie, undefined, csrf)).statusCode).toBe(200);
      expect((await callKyc("GET", "/me", crm)).json()).toMatchObject({
        grants: ["kyc_crm_agent"],
      });
      expect((await callKyc("GET", "/users", mgr)).json().code).toBe("ORIGIN_FORBIDDEN");
    });

    it("syncs Core pages, assigns each pending review once round-robin, and scopes the queue", async () => {
      const pageA = await callKyc("GET", "/kyc/queue", a);
      expect(pageA.statusCode, pageA.body).toBe(200);
      expect(pageA.json().items.map((item: ReviewDetail) => item.reviewId)).toEqual([
        six.reviewId,
        four.reviewId,
      ]);
      expect(pageA.json().syncPending).toBe(true);
      const rest = await callKyc("GET", "/kyc/queue/counts", b);
      expect(rest.statusCode, rest.body).toBe(200);
      expect(rest.json()).toMatchObject({ counts: { ASSIGNED: 3 }, syncPending: false });
      expect(cursors).toEqual([null, null, "core-page-2"]);
      const [pageB] = await Promise.all([
        callKyc("GET", "/kyc/queue", b),
        callKyc("GET", "/kyc/queue", a),
      ]);
      expect(pageB.json().items.map((item: ReviewDetail) => item.reviewId)).toEqual([
        five.reviewId,
        three.reviewId,
        one.reviewId,
      ]);
      expect((await callKyc("GET", "/kyc/officers", mgr)).json()).toEqual([
        { id: officerA.id, name: officerA.name },
        { id: officerB.id, name: officerB.name },
      ]);
      const assignments = await kycDatabase.db.select().from(kycAssignments);
      expect(assignments).toHaveLength(6);
      expect(
        assignments.every(
          ({ actorId, officerId }) => actorId === null && officerId !== disabledOfficer.id,
        ),
      ).toBe(true);
      expect((await callKyc("GET", `/kyc/reviews/${two.reviewId}`, b)).statusCode).toBe(404);
      const denied = await callKyc("POST", `/kyc/reviews/${two.reviewId}/decision`, b, {
        clientRef: randomUUID(),
        expectedVersion: 1,
        outcome: "approved",
        remark: "Approved",
        documents: [{ documentId: doc.documentId, outcome: "approved" }],
      });
      expect(denied.statusCode).toBe(404);
      expect(writeCount).toBe(0);
    });

    it("sorts the full authorized queue before pagination with stable date and id ties", async () => {
      two.submittedAt = four.submittedAt;
      await prepareRejectedReview();
      for (const review of [three, four, five, six]) await assignReview(review, officerA);
      // Round-robin sync assigns `one` to officer A as well.
      const expected = [one, two, three, four, five, six];
      for (const sort of ["submitted_asc", "submitted_desc", "status_asc", "status_desc"]) {
        const direction = sort.endsWith("_asc") ? 1 : -1;
        const ordered = [...expected].sort((left, right) => {
          const status = (review: ReviewDetail) =>
            review.status === "pending" ? "ASSIGNED" : review.status.toUpperCase();
          return (
            direction *
            ((sort.startsWith("status_") ? status(left).localeCompare(status(right)) : 0) ||
              left.submittedAt.localeCompare(right.submittedAt) ||
              left.reviewId.localeCompare(right.reviewId))
          );
        });
        const found: string[] = [];
        let cursor: string | null = null;
        do {
          const params = new URLSearchParams({
            sort,
            limit: "1",
            actionable: "false",
            reference: "fictional-review-0",
          });
          if (cursor) params.set("cursor", cursor);
          const response = await callKyc("GET", `/kyc/queue?${params}`, a);
          expect(response.statusCode, response.body).toBe(200);
          found.push(...response.json().items.map((row: ReviewDetail) => row.reviewId));
          cursor = response.json().nextCursor;
        } while (cursor && found.length <= expected.length);
        expect(found).toEqual(ordered.map((row) => row.reviewId));
      }
      expect((await callKyc("GET", "/kyc/queue?sort=invalid", a)).statusCode).toBe(422);
      const page = await callKyc("GET", "/kyc/queue?limit=1", a);
      expect(
        (await callKyc("GET", `/kyc/queue?sort=status_asc&cursor=${page.json().nextCursor}`, a))
          .statusCode,
      ).toBe(422);
    });

    it("uses inclusive IST midnight and exclusive next midnight for dashboard counts", async () => {
      one.submittedAt = "2026-11-01T18:29:59.999Z";
      two.submittedAt = "2026-11-01T18:30:00.000Z";
      three.submittedAt = "2026-11-02T18:29:59.999Z";
      four.submittedAt = "2026-11-02T18:30:00.000Z";
      await syncReviews();
      const response = await callKyc(
        "GET",
        "/kyc/dashboard?submittedFrom=2026-11-02&submittedTo=2026-11-02&dateBasis=IST",
        mgr,
      );
      expect(response.statusCode, response.body).toBe(200);
      expect(response.json().counts).toEqual({ PENDING: 0, ASSIGNED: 2, APPROVED: 0, REJECTED: 0 });
      expect(
        response
          .json()
          .officers.reduce(
            (sum: number, row: { counts: { ASSIGNED: number } }) => sum + row.counts.ASSIGNED,
            0,
          ),
      ).toBe(2);
    });

    it("searches KYC queue, reports, exports, CRM, and agents by PAN alongside mobile without logging raw PAN", async () => {
      await assignReview(one, officerA);
      await syncReviews();
      const targetPan = panFor(one.agentId);
      const lowerPan = targetPan.toLowerCase();

      const queueByPan = await callKyc(
        "GET",
        `/kyc/queue?agentPan=${encodeURIComponent(lowerPan)}`,
        a,
      );
      expect(queueByPan.statusCode, queueByPan.body).toBe(200);
      expect(queueByPan.json().items.map((item: ReviewDetail) => item.reviewId)).toEqual([
        one.reviewId,
      ]);

      const queueByMobileOrPan = await callKyc(
        "GET",
        `/kyc/queue?agentMobile=${encodeURIComponent(lowerPan)}`,
        a,
      );
      expect(queueByMobileOrPan.statusCode, queueByMobileOrPan.body).toBe(200);
      expect(queueByMobileOrPan.json().items.map((item: ReviewDetail) => item.reviewId)).toEqual([
        one.reviewId,
      ]);

      expect(
        (
          await callKyc(
            "GET",
            `/kyc/queue?agentMobile=${encodeURIComponent(one.agentMobile)}&agentPan=${targetPan}`,
            a,
          )
        ).statusCode,
      ).toBe(422);
      expect((await callKyc("GET", "/kyc/queue?agentMobile=BADINPUT", a)).statusCode).toBe(422);

      const reportBounds = filter;
      const reportByPan = await callKyc("POST", "/kyc/reports", mgr, {
        ...reportBounds,
        agentPan: lowerPan,
      });
      expect(reportByPan.statusCode, reportByPan.body).toBe(200);
      expect(reportByPan.json().items.map((item: ReviewDetail) => item.reviewId)).toEqual([
        one.reviewId,
      ]);

      const exportByPan = await callKyc("POST", "/kyc/reports/export", mgr, {
        ...reportBounds,
        agentMobile: lowerPan,
      });
      expect(exportByPan.statusCode, exportByPan.body).toBe(200);
      expect(exportByPan.body).toContain(one.reviewId);
      expect(exportByPan.body).not.toContain(targetPan);

      const fixture = await agent(kycDatabase);
      Object.assign(six, { agentId: fixture.id, agentMobile: fixture.mobile });
      const fixturePan = panFor(fixture.id);
      const lowerFixturePan = fixturePan.toLowerCase();

      const crmLookup = await callKyc("POST", "/kyc/crm/agents", crm, {
        agentMobile: lowerFixturePan,
      });
      expect(crmLookup.statusCode, crmLookup.body).toBe(200);
      expect(crmLookup.json()).toMatchObject({
        id: fixture.id,
        mobile: fixture.mobile,
      });
      expect(crmLookup.body).not.toContain(fixturePan);

      const profileLookup = await callKyc("POST", "/kyc/profile/lookup", mgr, {
        agentPan: lowerFixturePan,
      });
      expect(profileLookup.statusCode, profileLookup.body).toBe(200);
      expect(profileLookup.json()).toMatchObject({
        reviewId: six.reviewId,
        agentMobile: fixture.mobile,
      });
      expect(profileLookup.body).not.toContain(fixturePan);

      const legacy = await signIn(support, csrf);
      const adminCookie = cookieOf(legacy);
      const foundAgentByPan = await callKyc(
        "GET",
        `/agents?mobile=${encodeURIComponent(lowerFixturePan)}`,
        adminCookie,
        undefined,
        csrf,
      );
      expect(foundAgentByPan.statusCode, foundAgentByPan.body).toBe(200);
      expect(foundAgentByPan.json()).toEqual([
        expect.objectContaining({
          id: fixture.id,
          mobileMasked: `******${fixture.mobile.slice(-4)}`,
        }),
      ]);
      const unknownPanAgent = await callKyc(
        "GET",
        "/agents?mobile=abcde9999z",
        adminCookie,
        undefined,
        csrf,
      );
      expect(unknownPanAgent.statusCode, unknownPanAgent.body).toBe(200);
      expect(unknownPanAgent.json()).toEqual([]);
      expect(
        (await callKyc("GET", "/agents?mobile=NOTAPAN", adminCookie, undefined, csrf)).statusCode,
      ).toBe(422);

      const recentAudits = await kycDatabase.db.select().from(auditLog);
      expect(JSON.stringify(recentAudits)).not.toContain(fixturePan);
      expect(JSON.stringify(recentAudits)).not.toContain(targetPan);
    });

    it("requires an active officer and a reason, retains assignment history and audits reassignment", async () => {
      await assignReview(four, officerA);
      const route = `/kyc/reviews/${four.reviewId}`;
      for (const invalid of [
        { officerId: officerB.id, reason: "  " },
        { officerId: disabledOfficer.id, reason: "Coverage" },
      ])
        expect((await callKyc("POST", route + "/reassign", mgr, invalid)).statusCode).toBe(422);
      const unchanged = await callKyc("POST", route + "/reassign", mgr, {
        officerId: officerA.id,
        reason: "Same officer",
      });
      expect(unchanged.statusCode).toBe(409);
      expect(unchanged.json().code).toBe("KYC_OFFICER_UNCHANGED");
      const response = await callKyc("POST", route + "/reassign", mgr, {
        officerId: officerB.id,
        reason: "Coverage",
      });
      expect(response.statusCode, response.body).toBe(200);
      expect(response.json().assignment).toMatchObject({
        officerId: officerB.id,
        previousOfficerId: officerA.id,
        actorId: manager.id,
        reason: "Coverage",
      });
      await expectAudit(
        response,
        "kyc.review.reassigned",
        manager.id,
        manager.role,
        four.reviewId,
        [],
        kycDatabase,
      );
      expect((await callKyc("GET", route, a)).statusCode).toBe(404);
      const detail = await callKyc("GET", route, b);
      expect(detail.json()).toMatchObject({
        status: "ASSIGNED",
        assignments: [{ officerId: officerA.id }, { officerId: officerB.id }],
      });
    });

    it("streams verified content and requires a verification grant for classification", async () => {
      await assignReview(five, officerB);
      const route = `/kyc/reviews/${five.reviewId}/documents/${doc.documentId}`;
      const denied = await callKyc("GET", route, a);
      expect(denied.statusCode).toBe(404);
      const response = await callKyc("GET", route, b);
      expect(response.statusCode, response.body).toBe(200);
      expect(response.rawPayload).toEqual(pdf);
      expect(response.headers).toMatchObject({
        "content-type": "application/pdf",
        "x-content-type-options": "nosniff",
        "cache-control": "no-store",
      });
      const noGrant = await staff("kyc_manager", {}, kycDatabase);
      const deniedClassify = cookieOf(await signIn(noGrant));
      const payload = { clientRef: randomUUID(), expectedVersion: 1, type: "bank_proof" };
      expect((await callKyc("PUT", route + "/type", deniedClassify, payload)).statusCode).toBe(403);
      const changed = await callKyc("PUT", route + "/type", b, payload);
      expect(changed.statusCode, changed.body).toBe(200);
      expect(changed.json()).toMatchObject({ version: 2, document: { type: "bank_proof" } });
      await expectAudit(
        changed,
        "kyc.review.classified",
        officerB.id,
        officerB.role,
        `${five.reviewId}/${doc.documentId}`,
        [],
        kycDatabase,
      );
    });

    it("maps Core write conflicts and validation, persists and audits a decision, and rejects reassigning a closed review", async () => {
      await assignReview(two, officerA);
      const route = `/kyc/reviews/${two.reviewId}`;
      const secretRemark = "Fictional private remark";
      const input = rejection(secretRemark);
      const stale = await callKyc("POST", route + "/decision", a, { ...input, expectedVersion: 2 });
      expect(stale.statusCode).toBe(409);
      expect(stale.json().code).toBe("KYC_REVIEW_VERSION_MISMATCH");
      const invalid = await callKyc("POST", route + "/decision", a, { ...input, documents: [] });
      expect(invalid.statusCode).toBe(422);
      expect(invalid.body).not.toContain("Sensitive upstream value");
      const response = await callKyc("POST", route + "/decision", a, input);
      expect(response.statusCode, response.body).toBe(200);
      expect(response.json()).toMatchObject({ status: "REJECTED", version: 2 });
      await expectAudit(
        response,
        "kyc.review.decided",
        officerA.id,
        officerA.role,
        two.reviewId,
        [secretRemark, two.agentMobile],
        kycDatabase,
      );
      const closed = await callKyc("POST", route + "/reassign", mgr, {
        officerId: officerB.id,
        reason: "Coverage",
      });
      expect(closed.statusCode).toBe(409);
      expect(closed.json().code).toBe("KYC_REVIEW_CLOSED");
    });

    it("enforces report dates, status, exact mobile in the body, cursor and officer scope", async () => {
      const tooLong = await callKyc("POST", "/kyc/reports", mgr, {
        ...filter,
        until: "2026-11-08T00:00:01Z",
      });
      expect(tooLong.statusCode).toBe(422);
      const reversed = await callKyc("POST", "/kyc/reports", mgr, {
        from: filter.until,
        until: filter.from,
      });
      expect(reversed.statusCode).toBe(422);
      expect(
        (await callKyc("POST", "/kyc/reports", mgr, { ...filter, from: "2026-11-01" })).statusCode,
      ).toBe(422);
      await prepareRejectedReview();
      const first = await callKyc("POST", "/kyc/reports", mgr, { ...filter, limit: 1 });
      expect(first.statusCode, first.body).toBe(200);
      expect(first.json().items[0].reviewId).toBe(five.reviewId);
      const next = await callKyc("POST", "/kyc/reports", mgr, {
        ...filter,
        limit: 1,
        cursor: first.json().nextCursor,
      });
      expect(next.json().items[0].reviewId).toBe(four.reviewId);
      const exact = { ...filter, status: "REJECTED", agentMobile: two.agentMobile };
      expect((await callKyc("POST", "/kyc/reports", mgr, exact)).json().items).toMatchObject([
        { reviewId: two.reviewId, reasonCodes: [reasonCode] },
      ]);
      expect((await callKyc("POST", "/kyc/reports", b, exact)).json().items).toEqual([]);
      expect(
        (
          await callKyc("POST", "/kyc/reports", mgr, {
            ...exact,
            agentMobile: two.agentMobile.slice(1),
          })
        ).statusCode,
      ).toBe(422);
      expect(
        (
          await callKyc(
            "GET",
            "/kyc/dashboard?submittedFrom=2026-10-31&submittedTo=2026-12-01",
            mgr,
          )
        ).statusCode,
      ).toBe(422);
      const dashboard = await callKyc(
        "GET",
        "/kyc/dashboard?submittedFrom=2026-11-01&submittedTo=2026-11-30",
        mgr,
      );
      expect(dashboard.json()).toMatchObject({
        counts: { ASSIGNED: 5, REJECTED: 1 },
        officers: [{ id: officerA.id }, { id: officerB.id }],
      });
    });

    it("exports only allowed CSV columns for managers and audits the export", async () => {
      expect((await callKyc("POST", "/kyc/reports/export", a, filter)).statusCode).toBe(403);
      await prepareRejectedReview();
      const result = await callKyc("POST", "/kyc/reports/export", mgr, {
        ...filter,
        agentMobile: two.agentMobile,
      });
      expect(result.statusCode, result.body).toBe(200);
      expect(result.headers["content-type"]).toMatch(/^text\/csv/);
      expect(result.body.trimEnd().split("\r\n")).toEqual([
        '"review_ref","agent_mobile","status","officer","submitted","decided","reason_codes"',
        `"${two.reviewId}","${two.agentMobile}","REJECTED","${officerA.name}","${two.submittedAt}","${two.decidedAt}","${reasonCode}"`,
      ]);
      const [event] = await kycDatabase.db
        .select()
        .from(auditLog)
        .where(eq(auditLog.requestId, String(result.headers["x-request-id"])));
      expect(event).toMatchObject({ actorId: manager.id, action: "admin.kyc.report.exported" });
      expect(JSON.stringify(event)).not.toContain(two.agentMobile);
    });

    it("reads a local agent profile by body and lists review reasons for officers", async () => {
      const fixture = await agent(kycDatabase);
      const payload = { agentMobile: fixture.mobile };
      expect((await callKyc("POST", "/kyc/crm/agents", crm, payload)).json()).toMatchObject({
        id: fixture.id,
        mobile: fixture.mobile,
      });
      expect((await callKyc("GET", "/kyc/reasons", a)).json()).toEqual({
        items: [reasonItem],
      });
    });

    it("lets only an admin manage the reason list, names the staff actor to Core and audits each change", async () => {
      const editor = await staff("admin", {}, kycDatabase);
      const admin = cookieOf(await signIn(editor, csrf));
      expect(
        (await callKyc("GET", "/kyc/reasons?includeRetired=true", admin, undefined, csrf))
          .statusCode,
      ).toBe(200);
      expect((await callKyc("GET", "/kyc/open", admin, undefined, csrf)).statusCode).toBe(403);
      const labels = { labelEn: "Photo is blurred", labelHi: "फ़ोटो धुंधली है" };
      const reason = "Fictional catalogue change";
      const change = { clientRef: randomUUID(), expectedVersion: 1, reason };
      const one = "/kyc/reasons/PHOTO_BLURRED";
      const steps = [
        [
          "POST",
          "/kyc/reasons",
          { clientRef: randomUUID(), code: "PHOTO_BLURRED", ...labels, reason },
          "create",
        ],
        ["PUT", one, { ...change, ...labels }, "update"],
        ["POST", `${one}/retire`, { ...change, clientRef: randomUUID() }, "retire"],
        ["POST", `${one}/restore`, { ...change, clientRef: randomUUID() }, "restore"],
      ] as const;
      for (const [method, path, payload, action] of steps) {
        expect((await callKyc(method, path, mgr, payload)).statusCode).toBe(403);
        const sent = reasonWrites.length;
        const response = await callKyc(method, path, admin, payload, csrf);
        expect(response.statusCode, response.body).toBe(200);
        expect(reasonWrites).toHaveLength(sent + 1);
        const core: Record<string, unknown> = { ...payload };
        delete core.reason;
        expect(reasonWrites.at(-1)).toMatchObject({
          path: `/v1${path}`,
          method,
          body: { ...core, actorRef: editor.id },
        });
        expect(reasonWrites.at(-1)!.body).not.toHaveProperty("reason");
        await expectAudit(
          response,
          `kyc.reason.${action}`,
          editor.id,
          editor.role,
          "PHOTO_BLURRED",
          [],
          kycDatabase,
        );
      }
      const duplicate = await callKyc(
        "POST",
        "/kyc/reasons",
        admin,
        {
          ...labels,
          clientRef: randomUUID(),
          code: reasonCode,
          reason,
        },
        csrf,
      );
      expect([duplicate.statusCode, duplicate.json().code]).toEqual([
        409,
        "KYC_REASON_CODE_EXISTS",
      ]);
      const stale = await callKyc(
        "POST",
        `${one}/retire`,
        admin,
        {
          ...change,
          clientRef: randomUUID(),
          expectedVersion: 9,
        },
        csrf,
      );
      expect([stale.statusCode, stale.json().code]).toEqual([409, "KYC_REASON_VERSION_MISMATCH"]);
    });

    it("grant-gates profile lookup, documents and edits, audits the reason and syncs the new review", async () => {
      const fixture = await agent(kycDatabase);
      Object.assign(six, {
        agentId: fixture.id,
        agentMobile: fixture.mobile,
        status: "approved",
        version: 2,
      });
      const subject = { agentMobile: fixture.mobile };
      const lookup = await callKyc("POST", "/kyc/profile/lookup", mgr, subject);
      expect(lookup.statusCode, lookup.body).toBe(200);
      expect(lookup.json()).toMatchObject({ ...subject, reviewId: six.reviewId, version: 2 });
      const path = `/kyc/profile/reviews/${six.reviewId}/documents/${doc.documentId}`;
      expect((await callKyc("GET", path, crm)).statusCode).toBe(403);
      expect((await callKyc("GET", path, mgr)).statusCode).toBe(200);
      const body = {
        ...subject,
        reviewId: six.reviewId,
        expectedVersion: 2,
        clientRef: randomUUID(),
        fields: { shopAddress: "18 Sample Lane" },
        reasonCode,
        reason: "Verified new shop address",
      };
      expect((await callKyc("POST", "/kyc/profile/lookup", crm, subject)).statusCode).toBe(403);
      expect((await callKyc("PATCH", "/kyc/profile", crm, body)).statusCode).toBe(403);
      expect(writeCount).toBe(0);
      const saved = await callKyc("PATCH", "/kyc/profile", mgr, body);
      expect(saved.statusCode, saved.body).toBe(200);
      expect(saved.json()).toMatchObject({ reviewId: "kr_correction", status: "pending" });
      const events = await kycDatabase.db
        .select()
        .from(auditLog)
        .where(eq(auditLog.requestId, String(saved.headers["x-request-id"])));
      expect(events).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            actorId: manager.id,
            action: "admin.kyc.profile.corrected",
            target: "kr_correction",
            meta: expect.objectContaining({ reason: `${reasonCode}: ${body.reason}` }),
          }),
        ]),
      );
      await syncReviews();
      const day = 86_400_000;
      const start = Math.floor(Date.now() / day) * day;
      const report = await callKyc("POST", "/kyc/reports", mgr, {
        from: new Date(start).toISOString(),
        until: new Date(start + day).toISOString(),
        agentMobile: fixture.mobile,
      });
      expect(report.statusCode, report.body).toBe(200);
      expect(report.json().items).toEqual(
        expect.arrayContaining([
          expect.objectContaining({ reviewId: "kr_correction", status: "ASSIGNED" }),
        ]),
      );
      const [projected] = await kycDatabase.db
        .select()
        .from(kycReviews)
        .where(eq(kycReviews.reviewId, "kr_correction"));
      const queue = await callKyc(
        "GET",
        "/kyc/queue",
        projected?.officerId === officerA.id ? a : b,
      );
      expect(queue.json().items).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            reviewId: "kr_correction",
            status: "ASSIGNED",
          }),
        ]),
      );
    });

    it("applies IST day bounds exactly, with an exclusive end, around midnight in both zones", async () => {
      await syncReviews();
      await kycDatabase.db.execute(sql`
        INSERT INTO ${kycReviews} (review_id, agent_id, agent_mobile, agent_name, submitted_at, status, version, document_count)
        VALUES
          ('ist-edge-before', gen_random_uuid(), '9999000008', 'Fictional agent', '2026-12-10T18:29:59Z', 'pending', 1, 0),
          ('ist-edge-start', gen_random_uuid(), '9999000008', 'Fictional agent', '2026-12-10T18:30:00Z', 'pending', 1, 0),
          ('ist-edge-utc-midnight', gen_random_uuid(), '9999000008', 'Fictional agent', '2026-12-11T00:00:00Z', 'pending', 1, 0),
          ('ist-edge-last', gen_random_uuid(), '9999000008', 'Fictional agent', '2026-12-11T18:29:59Z', 'pending', 1, 0),
          ('ist-edge-after', gen_random_uuid(), '9999000008', 'Fictional agent', '2026-12-11T18:30:00Z', 'pending', 1, 0)
      `);
      const range = {
        from: "2026-12-11T00:00:00+05:30",
        until: "2026-12-12T00:00:00+05:30",
        agentMobile: "9999000008",
      };
      const report = await callKyc("POST", "/kyc/reports", mgr, range);
      expect(report.statusCode, report.body).toBe(200);
      expect(report.json().items.map((item: { reviewId: string }) => item.reviewId)).toEqual([
        "ist-edge-last",
        "ist-edge-utc-midnight",
        "ist-edge-start",
      ]);
      const csv = await callKyc("POST", "/kyc/reports/export", mgr, range);
      expect(csv.statusCode, csv.body).toBe(200);
      expect(csv.body.trimEnd().split("\r\n")).toHaveLength(4);
    });

    it("searches the officer queue by reference prefix and filters actionable cases", async () => {
      await prepareRejectedReview();
      const mine = await callKyc("GET", "/kyc/queue?limit=100", a);
      expect(mine.statusCode, mine.body).toBe(200);
      const [first] = mine.json().items as { reviewId: string }[];
      expect(first).toBeDefined();
      const exact = await callKyc("GET", `/kyc/queue?reference=${first!.reviewId}`, a);
      expect(exact.json().items).toEqual([expect.objectContaining({ reviewId: first!.reviewId })]);
      const prefix = await callKyc("GET", "/kyc/queue?reference=fictional-review-0", a);
      expect(prefix.statusCode).toBe(200);
      for (const item of prefix.json().items)
        expect(item.reviewId.startsWith("fictional-review-0")).toBe(true);
      expect((await callKyc("GET", "/kyc/queue?reference=no-such-case", a)).json().items).toEqual(
        [],
      );
      expect((await callKyc("GET", "/kyc/queue?reference=bad%20ref", a)).statusCode).toBe(422);
      const open = (await callKyc("GET", "/kyc/queue?limit=100&actionable=true", a)).json();
      expect(open.items.map((item: { reviewId: string }) => item.reviewId)).not.toContain(
        two.reviewId,
      );
      const all = await callKyc("GET", "/kyc/queue?limit=100&actionable=false", a);
      expect(all.statusCode, all.body).toBe(200);
      expect(all.json().items).toEqual(
        expect.arrayContaining([
          expect.objectContaining({ reviewId: two.reviewId, status: "REJECTED" }),
        ]),
      );
      expect((await callKyc("GET", "/kyc/queue", mgr)).statusCode).toBe(403);
      expect((await callKyc("GET", "/kyc/queue?actionable=maybe", a)).statusCode).toBe(422);
    });

    it("rejects a CSV export above the 10,000 row cap", async () => {
      await syncReviews();
      await kycDatabase.db.execute(sql`
        INSERT INTO ${kycReviews} (review_id, agent_id, agent_mobile, agent_name, submitted_at, status, version, document_count)
        SELECT 'cap-test-' || n, gen_random_uuid(), '9999000009', 'Fictional agent',
          '2026-12-01T12:00:00Z', 'pending', 1, 0
        FROM generate_series(1, 10001) AS n
      `);
      const response = await callKyc("POST", "/kyc/reports/export", mgr, {
        from: "2026-12-01T00:00:00Z",
        until: "2026-12-02T00:00:00Z",
      });
      expect(response.statusCode, response.body).toBe(422);
      expect(response.json().code).toBe("KYC_EXPORT_LIMIT");
    });

    it("surfaces a new review on the first sync even while an older scan cursor is active", async () => {
      const first = await callKyc("GET", "/kyc/queue", a);
      expect(first.statusCode).toBe(200);
      expect(first.json().syncPending).toBe(true);
      const seven = makeReview(7);
      reviews.push(seven);
      // Next sync must fetch the newest page first, so seven lands immediately alongside advancing core-page-2.
      const second = await callKyc("GET", "/kyc/open", mgr);
      expect(second.statusCode, second.body).toBe(200);
      expect(second.json().syncPending).toBe(false);
      expect(second.json().items.map((item: ReviewDetail) => item.reviewId)).toContain(
        seven.reviewId,
      );
      expect(cursors).toEqual([null, null, "core-page-2"]);
    });

    it("lists open cases for managers with officer/unassigned filters and searches officer queue by mobile", async () => {
      await prepareRejectedReview();
      await kycDatabase.db.execute(sql`
        INSERT INTO ${kycReviews} (review_id, agent_id, agent_mobile, agent_name, submitted_at, status, version, document_count)
        VALUES ('unassigned-open-01', gen_random_uuid(), '9999000010', 'Fictional unassigned', '2026-11-05T12:00:00Z', 'pending', 1, 0)
      `);

      const openAll = await callKyc("GET", "/kyc/open", mgr);
      expect(openAll.statusCode, openAll.body).toBe(200);
      const openIds = openAll.json().items.map((item: ReviewDetail) => item.reviewId);
      expect(openIds).toContain("unassigned-open-01");
      expect(openIds).not.toContain(two.reviewId);

      const unassignedOnly = await callKyc("GET", "/kyc/open?unassigned=true", mgr);
      expect(unassignedOnly.statusCode).toBe(200);
      expect(unassignedOnly.json().items.map((item: ReviewDetail) => item.reviewId)).toEqual([
        "unassigned-open-01",
      ]);

      const officerAOpen = await callKyc("GET", `/kyc/open?officerId=${officerA.id}`, mgr);
      expect(officerAOpen.statusCode).toBe(200);
      expect(
        officerAOpen
          .json()
          .items.every(
            (item: { officer: { id: string } | null }) => item.officer?.id === officerA.id,
          ),
      ).toBe(true);
      expect(
        (await callKyc("GET", `/kyc/open?officerId=${officerA.id}&unassigned=true`, mgr))
          .statusCode,
      ).toBe(422);
      expect((await callKyc("GET", "/kyc/open", a)).statusCode).toBe(403);

      // Officer mobile search matches exact 10-digit mobile scoped to own cases without leaking other officers' mobiles.
      await assignReview(five, officerB);
      const ownMobile = await callKyc("GET", `/kyc/queue?agentMobile=${four.agentMobile}`, a);
      expect(ownMobile.statusCode).toBe(200);
      expect(ownMobile.json().items.map((item: ReviewDetail) => item.reviewId)).toEqual([
        four.reviewId,
      ]);
      const otherMobile = await callKyc("GET", `/kyc/queue?agentMobile=${five.agentMobile}`, a);
      expect(otherMobile.statusCode).toBe(200);
      expect(otherMobile.json().items).toEqual([]);
      expect(otherMobile.json().assignedElsewhere).toBeUndefined();
      expect((await callKyc("GET", "/kyc/queue?agentMobile=12345", a)).statusCode).toBe(422);

      // Exact reference search for a case assigned to another officer hints assignedElsewhere without personal data.
      const otherRef = await callKyc("GET", `/kyc/queue?reference=${five.reviewId}`, a);
      expect(otherRef.statusCode).toBe(200);
      expect(otherRef.json().items).toEqual([]);
      expect(otherRef.json().assignedElsewhere).toBe(true);
      const prefixOtherRef = await callKyc(
        "GET",
        `/kyc/queue?reference=${five.reviewId.slice(0, 10)}`,
        a,
      );
      expect(prefixOtherRef.json().assignedElsewhere).toBeUndefined();
    });

    it("supports 8-digit agentCode lookup, manager officerId report filter, and audited quick upload", async () => {
      const fixture = await agent(kycDatabase);
      const savedSix = { ...six, documents: [...six.documents] };
      Object.assign(six, {
        agentId: fixture.id,
        agentMobile: fixture.mobile,
        status: "approved",
        version: 2,
        documents: [{ ...doc, documentId: "doc-bank-proof-1", type: "bank_proof" }],
      });
      try {
        const [insertedAgent] = await kycDatabase.db
          .select({ id: agents.id, agentCode: agents.agentCode, mobile: agents.mobile })
          .from(agents)
          .where(eq(agents.id, fixture.id));
        const agentCode = insertedAgent!.agentCode.toString().padStart(8, "0");

        // CRM and profile lookup by 8-digit agentCode
        const crmByCode = await callKyc("POST", "/kyc/crm/agents", crm, { agentCode });
        expect(crmByCode.statusCode).toBe(200);
        expect(crmByCode.json()).toMatchObject({
          mobile: fixture.mobile,
          agentCode: insertedAgent!.agentCode.toString(),
        });

        const lookupByCode = await callKyc("POST", "/kyc/profile/lookup", mgr, {
          agentCode,
        });
        expect(lookupByCode.statusCode).toBe(200);
        expect(lookupByCode.json().agentMobile).toBe(fixture.mobile);

        // Manager report filtered by officerId
        const mgrReport = await callKyc("POST", "/kyc/reports", mgr, {
          ...filter,
          officerId: officerA.id,
        });
        expect(mgrReport.statusCode).toBe(200);
        expect(
          mgrReport
            .json()
            .items.every(
              (item: { officer: { id: string } | null }) => item.officer?.id === officerA.id,
            ),
        ).toBe(true);

        // Quick upload role check
        const png = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 13]);
        const quickPayload = {
          agentMobile: fixture.mobile,
          imageType: "bank_proof",
          remarks: "Clearer bank proof uploaded",
          clientRef: randomUUID(),
          file: {
            filename: "bank.png",
            contentType: "image/png",
            sizeBytes: png.length,
            contentBase64: png.toString("base64"),
          },
        };
        expect(
          (await callKyc("POST", "/kyc/profile/quick-upload", crm, quickPayload)).statusCode,
        ).toBe(403);

        // Quick upload validation fieldErrors (EN and HI)
        const badSchema = await callKyc(
          "POST",
          "/kyc/profile/quick-upload",
          mgr,
          { ...quickPayload, remarks: "" },
          { ...headers, "accept-language": "hi" },
        );
        expect(badSchema.statusCode).toBe(422);
        expect(badSchema.json().fieldErrors).toHaveProperty("remarks");

        const missingDoc = await callKyc(
          "POST",
          "/kyc/profile/quick-upload",
          mgr,
          { ...quickPayload, imageType: "pan_card" },
          { ...headers, "accept-language": "hi" },
        );
        expect(missingDoc.statusCode).toBe(422);
        expect(missingDoc.json().fieldErrors?.imageType).toBeTruthy();

        // Quick upload happy path + audit log
        const ok = await callKyc("POST", "/kyc/profile/quick-upload", mgr, quickPayload);
        expect(ok.statusCode, ok.body).toBe(200);
        expect(ok.json()).toMatchObject({
          status: "pending",
          replacedDocumentId: "doc-bank-proof-1",
          imageType: "bank_proof",
        });
        const audits = await kycDatabase.db
          .select({ action: auditLog.action })
          .from(auditLog)
          .where(eq(auditLog.requestId, String(ok.headers["x-request-id"])));
        expect(audits.map((row) => row.action)).toEqual(
          expect.arrayContaining([
            "admin.kyc.quick_upload.requested",
            "admin.kyc.quick_upload.completed",
          ]),
        );
      } finally {
        Object.assign(six, savedSix);
      }
    });

    it("runs background KYC sync on a timer across two instances under one Redis lock", async () => {
      await kycRedis.del("kyc:sync:lock", "kyc:sync:recent");
      const listRequestIds: string[] = [];
      const transport = createCoreTransport(
        { ...config, CORE_BASE_URL: "https://core.invalid" },
        async (url, options) => {
          const parsed = new URL(String(url));
          const reqId = (options?.headers as Record<string, string>)?.["x-request-id"] ?? "";
          if (parsed.pathname === "/v1/kyc/reviews") {
            listRequestIds.push(reqId);
            return Response.json({ items: [six, five], nextCursor: null });
          }
          return problem(404, "KYC_REVIEW_NOT_FOUND");
        },
      );
      const logLines: string[] = [];
      const logDestination = new PassThrough();
      logDestination.on("data", (chunk: Buffer) => logLines.push(chunk.toString("utf8")));
      const syncConfig = {
        ...config,
        LOG_LEVEL: "info" as const,
        // The gate lasts 75% of this, so the second app has 1.5 s to start.
        KYC_SYNC_INTERVAL_MS: 2_000,
      };
      const firstApp = await buildApp(syncConfig, {
        database: kycDatabase,
        redis: kycRedis,
        coreReviews: createCoreReviews(transport),
        logDestination,
      });
      const secondApp = await buildApp(syncConfig, {
        database: kycDatabase,
        redis: kycRedis,
        coreReviews: createCoreReviews(transport),
      });
      try {
        await vi.waitFor(
          () => expect(logLines.join("")).toContain("KYC background sync completed"),
          { timeout: 10_000 },
        );
        // Let the second app's own tick reach the lock before the next interval.
        await new Promise((resolve) => setTimeout(resolve, 1_000));
      } finally {
        await Promise.all([firstApp.close(), secondApp.close()]);
      }
      expect(listRequestIds.length).toBe(1);
      const projected = await kycDatabase.db.select().from(kycReviews);
      expect(projected.map((row) => row.reviewId).sort()).toEqual([five.reviewId, six.reviewId]);
      const logs = logLines.join("");
      expect(logs).toContain("KYC background sync completed");
      expect(logs).toContain('"pages":1');
      expect(logs).not.toContain(five.agentMobile);
      expect(logs).not.toContain(six.agentMobile);
    });
  });

  it("enforces admin-only integrity exemptions, rejects past expiry without revoking, and audits security settings diffs", async () => {
    const adminUser = await staff("admin");
    const managerUser = await staff("manager");
    const supportUser = await staff("support");
    const adminCookie = cookieOf(await login(adminUser.email));
    const managerCookie = cookieOf(await login(managerUser.email));
    const supportCookie = cookieOf(await login(supportUser.email));

    const created = await call("POST", "/agents", managerCookie, {
      mobile: mobile(),
      name: "Integrity Test Agent",
    });
    expect(created.statusCode).toBe(201);
    const agentId = (created.json() as { agent: { id: string } }).agent.id;

    // Finding 2: support and manager get 403 on grant and revoke; admin succeeds
    for (const c of [managerCookie, supportCookie]) {
      const g = await call("POST", `/agents/${agentId}/integrity-exemption`, c, {
        reason: "Non-admin attempt",
      });
      expect(g.statusCode).toBe(403);
      const r = await call("POST", `/agents/${agentId}/integrity-exemption/revoke`, c, {
        reason: "Non-admin revoke attempt",
      });
      expect(r.statusCode).toBe(403);
    }

    const future = new Date(Date.now() + 3600_000).toISOString();
    const granted = await call("POST", `/agents/${agentId}/integrity-exemption`, adminCookie, {
      reason: "Play-less handset",
      expiresAt: future,
    });
    expect(granted.statusCode).toBe(200);

    // Finding 11: past expiresAt -> 422 without revoking active exemption
    const past = new Date(Date.now() - 60_000).toISOString();
    const pastGrant = await call("POST", `/agents/${agentId}/integrity-exemption`, adminCookie, {
      reason: "Already expired",
      expiresAt: past,
    });
    expect(pastGrant.statusCode).toBe(422);
    const detailAfterPast = await call("GET", `/agents/${agentId}`, adminCookie);
    expect(detailAfterPast.statusCode).toBe(200);
    expect(
      (detailAfterPast.json() as { integrityExemption: { reason: string } | null })
        .integrityExemption?.reason,
    ).toBe("Play-less handset");

    const revoked = await call(
      "POST",
      `/agents/${agentId}/integrity-exemption/revoke`,
      adminCookie,
      {
        reason: "Device replaced",
      },
    );
    expect(revoked.statusCode).toBe(200);
    expect(revoked.json()).toEqual({ revoked: true });

    // Owner decision 23 Dec + Finding 10 + Finding 12: security settings default off, no integrityOnUnavailable, maxAge <= 300, audit diff
    const getInitial = await call("GET", "/settings/security", adminCookie);
    expect(getInitial.statusCode).toBe(200);
    const initialBody = getInitial.json() as Record<string, unknown>;
    expect(initialBody.integrityEnforcement).toBe("off");
    expect(initialBody.singleSession).toBe("off");
    expect(initialBody).not.toHaveProperty("integrityOnUnavailable");

    const overMaxAge = await call("PUT", "/settings/security", adminCookie, {
      ...initialBody,
      locationMoneyMaxAgeS: 600,
      reason: "Too high",
    });
    expect(overMaxAge.statusCode).toBe(422);

    const updated = await call("PUT", "/settings/security", adminCookie, {
      ...initialBody,
      integrityEnforcement: "enforce",
      locationMoneyMaxAgeS: 180,
      singleSession: "web_and_app_each",
      reason: "Enable enforcement",
    });
    expect(updated.statusCode).toBe(200);
    expect(updated.json()).not.toHaveProperty("integrityOnUnavailable");
    expect((updated.json() as Record<string, unknown>).singleSession).toBe("web_and_app_each");

    const [auditRow] = await database.db
      .select()
      .from(auditLog)
      .where(eq(auditLog.action, "admin.security_settings.update"))
      .orderBy(desc(auditLog.at))
      .limit(1);
    expect(auditRow?.meta).toMatchObject({
      reason: "Enable enforcement",
      changes: {
        integrityEnforcement: { from: "off", to: "enforce" },
        locationMoneyMaxAgeS: { from: 120, to: 180 },
        singleSession: { from: "off", to: "web_and_app_each" },
      },
      before: { singleSession: "off" },
      after: { singleSession: "web_and_app_each" },
    });
  });
  it("cancels an unclaimed temporary-password row on dispatch timeout and keeps a claimed one", async () => {
    const dispatcher = createRedisOutboxDispatcher(
      { ...config, REDIS_URL: redisUri },
      50,
      database.db,
      50,
    );
    try {
      const [pending] = await database.db
        .insert(outbox)
        .values({ topic: "admin.temp_password", payload: { envelope: "sealed", recipientId: "x" } })
        .returning({ id: outbox.id });
      const result = await dispatcher.dispatch(pending!.id, { hasEmail: true, hasMobile: false });
      expect(result).toEqual({ email: "failed", sms: "none" });
      const [cancelled] = await database.db.select().from(outbox).where(eq(outbox.id, pending!.id));
      expect(cancelled!.status).toBe("failed");
      expect(cancelled!.payload).not.toHaveProperty("envelope");

      const [claimed] = await database.db
        .insert(outbox)
        .values({
          topic: "admin.temp_password",
          status: "processing",
          payload: { envelope: "sealed", recipientId: "y" },
        })
        .returning({ id: outbox.id });
      await dispatcher.dispatch(claimed!.id, { hasEmail: true, hasMobile: true });
      const [kept] = await database.db.select().from(outbox).where(eq(outbox.id, claimed!.id));
      expect(kept!.status).toBe("processing");
    } finally {
      await dispatcher.close();
    }
  });
});
