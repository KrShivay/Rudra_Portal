// Logs in the fictional fixture agent and staff user on the LOCAL deploy only,
// then writes their session cookies to security/results/session.json (0600).
import { execFile } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { mkdir, writeFile } from "node:fs/promises";
import { request } from "node:https";
import { homedir } from "node:os";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parseEnv, promisify } from "node:util";

const exec = promisify(execFile);
const root = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const localRoot = process.env.LOCAL_ROOT || resolve(homedir(), ".rudra-local");
const port = process.env.HTTPS_PORT || "8443";
const origin = (envName, domain) => process.env[envName] || `https://${domain}:${port}`;
const origins = {
  portal: origin("PORTAL_ORIGIN", process.env.PORTAL_DOMAIN || "portal.v2.localhost"),
  api: origin("API_ORIGIN", process.env.API_DOMAIN || "api.v2.localhost"),
  admin: origin("ADMIN_ORIGIN", process.env.ADMIN_DOMAIN || "admin.v2.localhost"),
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

async function agentSession(env) {
  const headers = { origin: origins.portal, "x-requested-with": "portal" };
  const cookies = jar();
  const captcha = await send(`${origins.api}/portal/auth/v1/captcha`, { headers });
  const match = /^(\d+) \+ (\d+)$/.exec(captcha.json?.challenge ?? "");
  if (captcha.status !== 200 || !match) fail("Agent captcha was not issued as a sum");
  const login = await send(`${origins.api}/portal/auth/v1/login`, {
    method: "POST",
    headers,
    body: {
      mobile: "9999000002",
      password: env.TEST_FIXTURE_PASSWORD || fail("Missing TEST_FIXTURE_PASSWORD"),
      captcha: { id: captcha.json.id, answer: String(Number(match[1]) + Number(match[2])) },
    },
  });
  cookies.add(login.setCookie);
  // A 403 with a session cookie means the second factor is still pending.
  if (login.status !== 200 && login.status !== 403) fail(`Agent login failed (${login.status})`);
  if (login.status === 403 || (!cookies.has("__Host-sid") && !cookies.has("sid"))) {
    const verify = await send(`${origins.api}/portal/auth/v1/2fa/pin/verify`, {
      method: "POST",
      headers: { ...headers, cookie: cookies.header() },
      body: { code: env.TEST_FIXTURE_PIN || fail("Missing TEST_FIXTURE_PIN") },
    });
    if (verify.status !== 200) fail(`Agent PIN verification failed (${verify.status})`);
    cookies.add(verify.setCookie);
  }
  const me = await send(`${origins.api}/portal/auth/v1/me`, {
    headers: { cookie: cookies.header() },
  });
  if (me.status !== 200) fail(`Agent session check failed (${me.status})`);
  return cookies.header();
}

async function staffSession(env) {
  const headers = { origin: origins.admin, "x-requested-with": "admin" };
  const cookies = jar();
  const login = await send(`${origins.adminApi}/admin/auth/v1/login`, {
    method: "POST",
    headers,
    body: {
      email: "admin@backoffice.example",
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

const env = await secrets("fixtures.env.enc");
const session = {
  bff: { origin: origins.api, portalOrigin: origins.portal, cookie: await agentSession(env) },
  admin: {
    origin: origins.adminApi,
    adminOrigin: origins.admin,
    cookie: await staffSession(env),
  },
};
const out = resolve(root, "security/results/session.json");
await mkdir(dirname(out), { recursive: true, mode: 0o700 });
await writeFile(out, `${JSON.stringify(session)}\n`, { mode: 0o600 });
console.log("Fixture agent and staff sessions written to security/results/session.json");
