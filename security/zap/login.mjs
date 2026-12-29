// Logs in one fictional fixture account (agent, staff or Sales) on the LOCAL deploy only,
// then writes its session cookie to security/results/session.json (0600).
// Bearer targets (app, field, sdk, onboarding) write the token to a given file instead and keep
// running to replace it, because app and field tokens last 10 minutes.
import { execFile } from "node:child_process";
import { generateKeyPairSync, randomBytes, randomInt, randomUUID, sign } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { mkdir, rename, writeFile } from "node:fs/promises";
import { request } from "node:https";
import { homedir } from "node:os";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parseEnv, promisify } from "node:util";
import { geoHeader, loginBody, writeHeaders } from "../../load/auth.mjs";
import { hashPassword } from "../../packages/server-kit/src/password.js";
import { closeTestInbox, readCaptchaAnswer } from "../../load/test-inbox.mjs";

const exec = promisify(execFile);
const root = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const localRoot = process.env.LOCAL_ROOT || resolve(homedir(), ".rudra-local");
const port = process.env.HTTPS_PORT || "8443";
const origin = (envName, domain) => process.env[envName] || `https://${domain}:${port}`;
const origins = {
  portal: origin("PORTAL_ORIGIN", process.env.PORTAL_DOMAIN || "portal.v2.localhost"),
  api: origin("API_ORIGIN", process.env.API_DOMAIN || "api.v2.localhost"),
  admin: origin("ADMIN_ORIGIN", process.env.ADMIN_DOMAIN || "admin.v2.localhost"),
  sales: origin("SALES_ORIGIN", process.env.SALES_DOMAIN || "sales.v2.localhost"),
  adminApi: origin("ADMIN_API_ORIGIN", process.env.ADMIN_API_DOMAIN || "admin-api.v2.localhost"),
};

// Refuse anything that is not the local *.v2.localhost deployment.
for (const value of Object.values(origins)) {
  const url = new URL(value);
  if (url.protocol !== "https:" || !url.hostname.endsWith(".v2.localhost"))
    throw new Error("Refusing to log in: only https://*.v2.localhost origins are allowed");
}

const caFile = resolve(localRoot, "ca/ca.pem");
const ca = existsSync(caFile) ? readFileSync(caFile) : undefined;
if (!ca) throw new Error(`Local CA not found at ${caFile}`);

// Same sops decryption as e2e/support/local-deploy.ts; secrets stay in memory.
async function secrets(name) {
  const dir = resolve(localRoot, "secrets");
  try {
    const result = await exec(
      "sops",
      [
        "--config",
        resolve(dir, ".sops.yaml"),
        "--decrypt",
        "--input-type",
        "dotenv",
        "--output-type",
        "dotenv",
        resolve(dir, name),
      ],
      { env: { ...process.env, SOPS_AGE_KEY_FILE: resolve(dir, "age.key") }, timeout: 15_000 },
    );
    return parseEnv(result.stdout);
  } catch {
    throw new Error(`Unable to decrypt ${name} for local deployment`);
  }
}

function send(url, { method = "GET", headers = {}, body } = {}) {
  const target = new URL(url);
  return new Promise((done, fail) => {
    const req = request(
      target,
      {
        method,
        ca,
        // *.localhost is the Mac loopback where the local nginx listens.
        lookup: (_host, _opts, cb) => cb(null, [{ address: "127.0.0.1", family: 4 }]),
        headers: body === undefined ? headers : { "content-type": "application/json", ...headers },
        timeout: 20_000,
      },
      (res) => {
        const chunks = [];
        res.on("data", (c) => chunks.push(c));
        res.on("end", () => {
          let json;
          try {
            json = JSON.parse(Buffer.concat(chunks).toString("utf8"));
          } catch {
            json = undefined;
          }
          done({ status: res.statusCode, json, setCookie: res.headers["set-cookie"] || [] });
        });
      },
    );
    req.on("timeout", () => req.destroy(new Error("Request timed out")));
    req.on("error", fail);
    req.end(body === undefined ? undefined : JSON.stringify(body));
  });
}

// Keep name=value pairs only, newest value wins.
function jar() {
  const cookies = new Map();
  return {
    add(setCookie) {
      for (const line of setCookie) {
        const [pair] = line.split(";");
        const index = pair.indexOf("=");
        if (index > 0) cookies.set(pair.slice(0, index).trim(), pair.slice(index + 1).trim());
      }
    },
    header: () => [...cookies].map(([k, v]) => `${k}=${v}`).join("; "),
    has: (name) => cookies.has(name),
  };
}

const fail = (message) => {
  throw new Error(message);
};

async function acceptTermsIfNeeded(cookie, profile) {
  if (profile?.termsAccepted !== false) return;
  const view = await send(`${origins.api}/portal/profile/v1/me/profile/terms`, {
    headers: { ...writeHeaders(origins.portal), cookie },
  });
  const terms = view.json?.documents?.find((doc) => doc.document === "terms");
  if (view.status !== 200 || !terms?.currentVersion)
    fail("Current terms version missing from profile terms response");
  const accept = await send(`${origins.api}/portal/profile/v1/me/profile/terms`, {
    method: "POST",
    headers: { ...writeHeaders(origins.portal), cookie },
    body: { document: "terms", version: terms.currentVersion },
  });
  if (accept.status !== 200) fail(`Agent terms acceptance failed (${accept.status})`);
}

async function agentSession(env) {
  const cookies = jar();
  const captcha = await send(`${origins.api}/portal/auth/v1/captcha`, {
    headers: writeHeaders(origins.portal),
  });
  if (captcha.status !== 200 || typeof captcha.json?.id !== "string")
    fail("Agent captcha was not issued");
  const answer = await readCaptchaAnswer(captcha.json.id);
  const login = await send(`${origins.api}/portal/auth/v1/login`, {
    method: "POST",
    headers: writeHeaders(origins.portal),
    body: loginBody(
      "9999000002",
      env.TEST_FIXTURE_PASSWORD || fail("Missing TEST_FIXTURE_PASSWORD"),
      captcha.json.id,
      answer,
    ),
  });
  cookies.add(login.setCookie);
  // A 403 with a session cookie means the second factor is still pending.
  if (login.status !== 200 && login.status !== 403) fail(`Agent login failed (${login.status})`);
  if (login.status === 403 || (!cookies.has("__Host-sid") && !cookies.has("sid"))) {
    const verify = await send(`${origins.api}/portal/auth/v1/2fa/pin/verify`, {
      method: "POST",
      headers: { ...writeHeaders(origins.portal), cookie: cookies.header() },
      body: { code: env.TEST_FIXTURE_PIN || fail("Missing TEST_FIXTURE_PIN") },
    });
    if (verify.status !== 200) fail(`Agent PIN verification failed (${verify.status})`);
    cookies.add(verify.setCookie);
  }
  const me = await send(`${origins.api}/portal/auth/v1/me`, {
    headers: { ...writeHeaders(origins.portal), cookie: cookies.header() },
  });
  if (me.status !== 200) fail(`Agent session check failed (${me.status})`);
  await acceptTermsIfNeeded(cookies.header(), me.json);
  return cookies.header();
}

async function staffSession(env, role) {
  const headers = { origin: origins.admin, "x-requested-with": "admin" };
  const cookies = jar();
  const login = await send(`${origins.adminApi}/admin/auth/v1/login`, {
    method: "POST",
    headers,
    body: {
      email: `${role}@backoffice.example`,
      password: env.ADMIN_FIXTURE_PASSWORD || fail("Missing ADMIN_FIXTURE_PASSWORD"),
    },
  });
  if (login.status !== 200) fail(`Staff login failed (${login.status})`);
  cookies.add(login.setCookie);
  const me = await send(`${origins.adminApi}/admin/auth/v1/me`, {
    headers: { cookie: cookies.header() },
  });
  if (me.status !== 200) fail(`Staff session check failed (${me.status})`);
  return cookies.header();
}

async function readCode(mobile) {
  const { stdout } = await exec("bash", [resolve(root, "deploy/local/otp.sh"), mobile], {
    timeout: 20_000,
  });
  return stdout.trim().match(/^(\d{6})\b/)?.[1] ?? fail("Sign-in code was not found");
}

// Sales web signs in with a captcha and a code; the fixture zonal head sees the team's records.
async function salesSession() {
  const mobile = "9999109002";
  const headers = () => ({ ...writeHeaders(origins.sales), "X-Requested-With": "sales" });
  const captcha = await send(`${origins.sales}/sales/auth/v1/captcha`, { headers: headers() });
  if (captcha.status !== 200 || typeof captcha.json?.id !== "string")
    fail("Sales captcha was not issued");
  const login = await send(`${origins.sales}/sales/auth/v1/login`, {
    method: "POST",
    headers: headers(),
    body: {
      mobile,
      captcha: { id: captcha.json.id, answer: await readCaptchaAnswer(captcha.json.id) },
    },
  });
  if (login.status !== 200) fail(`Sales login failed (${login.status} ${login.json?.code})`);
  const code = await readCode(mobile);
  const verify = await send(
    `${origins.sales}/sales/auth/v1/challenge/${login.json.challengeId}/otp/verify`,
    { method: "POST", headers: headers(), body: { code } },
  );
  if (verify.status !== 200) fail(`Sales code check failed (${verify.status})`);
  const cookies = jar();
  cookies.add(verify.setCookie);
  const me = await send(`${origins.sales}/sales/me/v1/`, {
    headers: { ...headers(), cookie: cookies.header() },
  });
  if (me.status !== 200) fail(`Sales session check failed (${me.status})`);
  return cookies.header();
}

async function call(path, body, token) {
  const response = await send(`${origins.api}${path}`, {
    method: body === undefined ? "GET" : "POST",
    headers: { "X-Geo": geoHeader(), ...(token ? { authorization: `Bearer ${token}` } : {}) },
    body,
  });
  if (response.status !== 200 && response.status !== 201)
    fail(`${path} failed (${response.status} ${response.json?.code})`);
  return response.json;
}

// Signs in to /app or /field as a new device; the result refreshes with that device's key.
async function deviceSession(surface, mobile, password, pin) {
  const base = `/${surface}/auth/v1`;
  const keys = generateKeyPairSync("ec", { namedCurve: "prime256v1" });
  const installId = `zap-${randomUUID()}`;
  const captcha = await call(`${base}/captcha`);
  const login = await call(`${base}/login`, {
    mobile,
    captcha: { id: captcha.id, answer: await readCaptchaAnswer(captcha.id) },
    ...(password ? { password, installId } : {}),
  });
  const challenge = `${base}/challenge/${login.challengeId}/otp`;
  if (login.method === "sim_binding") await call(`${challenge}/fallback`, {});
  await call(`${challenge}/verify`, { code: await readCode(mobile) });
  const bound = await call(`${base}/device`, {
    challengeId: login.challengeId,
    installId,
    publicKey: keys.publicKey.export({ format: "der", type: "spki" }).toString("base64"),
    model: "Security scan",
    appVersion: "1.0.0",
  });
  const proof = async (purpose) => {
    const { nonceId, nonce } = await call(`${base}/nonce`, { deviceId: bound.deviceId, purpose });
    const signature = sign(
      "sha256",
      Buffer.from(`${nonce}.${bound.deviceId}.${purpose}`),
      keys.privateKey,
    );
    return { nonceId, signature: signature.toString("base64") };
  };
  let tokens = bound;
  if (bound.pin === "setup")
    tokens = await call(`${base}/pin/setup`, {
      challengeId: login.challengeId,
      deviceId: bound.deviceId,
      pin,
    });
  else if (bound.pin === "verify")
    tokens = await call(`${base}/unlock`, {
      ...(await proof("unlock")),
      deviceId: bound.deviceId,
      pin,
    });
  return {
    token: () => tokens.accessToken,
    refresh: async () => {
      const { refreshToken } = tokens;
      tokens = await call(`${base}/refresh`, { ...(await proof("refresh")), refreshToken });
    },
  };
}

// A fictional partner client in the local database. Its secret is new on every run and only the
// hash is stored; the client is switched off again when the run ends.
async function partnerClient() {
  const clientId = "zap-scan";
  const secret = randomBytes(24).toString("base64url");
  const sql = (statement) =>
    exec(
      "docker",
      [
        ...["exec", process.env.PG_CONTAINER || "v2-local-postgres", "psql", "-X", "-q"],
        ...["-v", "ON_ERROR_STOP=1", "-U", "postgres", "-d", "bff", "-c", statement],
      ],
      { timeout: 20_000 },
    ).catch(() => fail("The scan's partner client could not be saved in the local database"));
  await sql(`INSERT INTO public.sdk_clients
      (id, tenant, name, client_id, secret_hash, allowed_journeys, allowed_origins, status)
    VALUES (gen_random_uuid(), 'rudrapay-default', 'Security scan (fictional)', '${clientId}',
      '${await hashPassword(secret)}', '{attendance,location}', '{}', 'active')
    ON CONFLICT (client_id) DO UPDATE SET secret_hash = excluded.secret_hash, status = 'active'`);
  process.once("SIGTERM", () => {
    void sql(
      `UPDATE public.sdk_clients SET status = 'disabled' WHERE client_id = '${clientId}'`,
    ).finally(() => process.exit(0));
  });
  return `Basic ${Buffer.from(`${clientId}:${secret}`).toString("base64")}`;
}

// Returns a function that gives a fresh token each time it is called.
async function bearerSource(name, env) {
  if (name === "onboarding") {
    // A new fictional applicant in the test-inbox range; requests keep the session alive.
    const mobile = `99991${randomInt(5000, 10_000)}1`;
    const letter = () => String.fromCharCode(65 + randomInt(0, 26));
    const pan = `ABC${letter()}${letter()}${String(randomInt(0, 10_000)).padStart(4, "0")}A`;
    const started = await call("/sdk/onboarding/v1/sessions", { mobile, pan, locale: "en" });
    const path = `/sdk/onboarding/v1/sessions/${started.sessionId}/otp/verify`;
    const verified = await call(path, { otp: await readCode(mobile) });
    const created = await send(`${origins.api}/sdk/onboarding/v1/application`, {
      method: "POST",
      headers: {
        "X-Geo": geoHeader(),
        authorization: `Bearer ${verified.accessToken}`,
        "Idempotency-Key": randomUUID(),
      },
      body: { agentType: "agent" },
    });
    if (created.status !== 200) fail(`Application was not created (${created.status})`);
    return async () => created.json.accessToken;
  }
  if (name === "sdk") {
    const authorization = await partnerClient();
    return async () => {
      const issued = await send(`${origins.api}/partner/sdk/v1/sessions`, {
        method: "POST",
        headers: { authorization },
        body: { subject: "zap-scan" },
      });
      if (!issued.json?.token) fail(`SDK session failed (${issued.status} ${issued.json?.code})`);
      return issued.json.token;
    };
  }
  const session =
    name === "app"
      ? await deviceSession(
          "app",
          "9999000002",
          env.TEST_FIXTURE_PASSWORD || fail("Missing TEST_FIXTURE_PASSWORD"),
          env.TEST_FIXTURE_PIN || fail("Missing TEST_FIXTURE_PIN"),
        )
      : await deviceSession("field", "9999109002");
  let first = true;
  return async () => {
    if (!first) await session.refresh();
    first = false;
    return session.token();
  };
}

const target = process.argv[2];
const env = await secrets("fixtures.env.enc");
let session;
let nextToken;
try {
  if (["app", "field", "sdk", "onboarding"].includes(target))
    nextToken = await bearerSource(target, env);
  else if (target === "api") session = { cookie: await agentSession(env) };
  else if (target === "sales") session = { cookie: await salesSession() };
  else if (target === "admin" || target === "manager")
    session = { cookie: await staffSession(env, target) };
  else if (target === "kyc") session = { cookie: await staffSession(env, "kyc_manager") };
  else fail("Usage: login.mjs api|admin|manager|sales|kyc | app|field|sdk|onboarding <token file>");
} finally {
  await closeTestInbox();
}
if (nextToken) {
  const file = process.argv[3] ?? fail("A token file is required");
  for (;;) {
    await writeFile(`${file}.new`, await nextToken(), { mode: 0o600 });
    await rename(`${file}.new`, file);
    await new Promise((done) => setTimeout(done, 5 * 60_000));
  }
}
const out = resolve(root, "security/results/session.json");
await mkdir(dirname(out), { recursive: true, mode: 0o700 });
await writeFile(out, `${JSON.stringify(session)}\n`, { mode: 0o600 });
console.log(`Fixture ${target} session written to security/results/session.json`);
