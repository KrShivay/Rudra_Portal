import { writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { setTimeout as wait } from "node:timers/promises";
import { loginBody, sessionCookie, writeHeaders } from "./auth.mjs";
import fixtures from "./fixtures.json" with { type: "json" };
import profiles from "./profiles.json" with { type: "json" };
import { closeTestInbox, readCaptchaAnswer } from "./test-inbox.mjs";

const profile = profiles[process.argv[2]];
const results = process.argv[3];
if (!Object.hasOwn(profiles, process.argv[2]) || !results)
  throw new Error("Usage: node load/sse-holders.mjs <smoke|peak|soak> <results-directory>");

const apiOrigin = new URL(process.env.LOAD_API_ORIGIN ?? "https://api.v2.localhost:8443");
if (apiOrigin.protocol !== "https:" || apiOrigin.hostname !== "api.v2.localhost")
  throw new Error("SSE holders require the local deploy API");
const api = apiOrigin.origin;
const portalOrigin = process.env.LOAD_PORTAL_ORIGIN ?? "https://portal.v2.localhost:8443";
const sessionsOut = process.env.LOAD_SESSIONS_OUT;
const stop = new AbortController();
const readers = new Set();
const sessions = [];

const stats = {
  target: profile.holders,
  connected: 0,
  maxConnected: 0,
  minConnectedAfterReady: null,
  everConnected: 0,
  loginFailures: 0,
  openFailures: 0,
  disconnects: 0,
  reconnectAttempts: 0,
  reconnects: 0,
  keepaliveFailures: 0,
  responseFailures: {},
  readyAt: null,
};

function writeSummary() {
  writeFileSync(resolve(results, "sse-summary.json"), JSON.stringify(stats, null, 2) + "\n");
}

function forceShutdown() {
  writeSummary();
  process.exit(1);
}

stop.signal.addEventListener(
  "abort",
  () => {
    // The fetch abort alone may leave a body read pending.
    for (const reader of readers) void reader.cancel().catch(() => {});
  },
  { once: true },
);

let shutdownTimer;
function shutdown() {
  if (shutdownTimer) forceShutdown();
  shutdownTimer = setTimeout(forceShutdown, 10000).unref();
  stop.abort();
}
for (const signal of ["SIGINT", "SIGTERM"]) process.on(signal, shutdown);

function recordStatus(phase, status) {
  const key = phase + ":" + status;
  stats.responseFailures[key] = (stats.responseFailures[key] ?? 0) + 1;
}

function updateConnected(delta) {
  stats.connected += delta;
  stats.maxConnected = Math.max(stats.maxConnected, stats.connected);
  if (stats.connected === stats.target && !stats.readyAt) {
    if (sessionsOut) writeFileSync(sessionsOut, JSON.stringify(sessions) + "\n", { mode: 0o600 });
    stats.readyAt = new Date().toISOString();
    stats.minConnectedAfterReady = stats.connected;
    writeFileSync(resolve(results, "sse-ready"), stats.readyAt + "\n");
  }
  if (stats.readyAt && !stop.signal.aborted)
    stats.minConnectedAfterReady = Math.min(stats.minConnectedAfterReady, stats.connected);
}

const timedSignal = () => AbortSignal.any([stop.signal, AbortSignal.timeout(15000)]);
function cookieFrom(response) {
  const cookie = response.headers
    .getSetCookie()
    .map((value) => value.split(";", 1)[0])
    .find((value) => value.startsWith(sessionCookie + "="));
  if (!cookie) throw new Error("Missing session cookie");
  return cookie;
}

async function jsonRequest(path, status, body, cookie) {
  const baseHeaders = writeHeaders(portalOrigin);
  const response = await fetch(api + path, {
    ...(body && { method: "POST", body: JSON.stringify(body) }),
    headers: cookie ? { ...baseHeaders, Cookie: cookie } : baseHeaders,
    signal: timedSignal(),
    redirect: "error",
  });
  if (response.status !== status) {
    recordStatus(path, response.status);
    await response.body?.cancel();
    throw new Error("Unexpected auth response status");
  }
  return response;
}

async function acceptTermsIfNeeded(cookie, profile) {
  if (profile?.termsAccepted !== false) return;
  const view = await (
    await jsonRequest("/portal/profile/v1/me/profile/terms", 200, undefined, cookie)
  ).json();
  const terms = view.documents?.find((doc) => doc.document === "terms");
  if (!terms?.currentVersion)
    throw new Error("Current terms version missing from profile terms response");
  await jsonRequest(
    "/portal/profile/v1/me/profile/terms",
    200,
    { document: "terms", version: terms.currentVersion },
    cookie,
  );
}

async function login(mobile) {
  const captcha = await (await jsonRequest("/portal/auth/v1/captcha", 200)).json();
  const answer = await readCaptchaAnswer(captcha.id);
  const pending = await jsonRequest(
    "/portal/auth/v1/login",
    403,
    loginBody(mobile, fixtures.password, captcha.id, answer),
  );
  if ((await pending.json()).code !== "TWO_FACTOR_REQUIRED")
    throw new Error("Password step did not issue a pending session");
  const active = await jsonRequest(
    "/portal/auth/v1/2fa/pin/verify",
    200,
    { code: fixtures.pin },
    cookieFrom(pending),
  );
  if ((await active.json()).state !== "active")
    throw new Error("PIN step did not activate session");
  const cookie = cookieFrom(active);
  const me = await (await jsonRequest("/portal/auth/v1/me", 200, undefined, cookie)).json();
  await acceptTermsIfNeeded(cookie, me);
  return cookie;
}

async function keepalive(cookie) {
  try {
    const response = await jsonRequest("/portal/auth/v1/me", 200, undefined, cookie);
    await response.arrayBuffer();
  } catch {
    if (!stop.signal.aborted) stats.keepaliveFailures++;
  }
}

async function hold(cookie) {
  // SSE heartbeats peek at the session. /me advances its idle expiry.
  const keepaliveTimer = setInterval(() => void keepalive(cookie), 300000);
  let opened = false;
  let retryDelay = 1000;
  let attempts = 0;
  try {
    while (!stop.signal.aborted) {
      if (attempts++) stats.reconnectAttempts++;
      const stream = new AbortController();
      const expire = () => stream.abort();
      let timeout = setTimeout(expire, 15000);
      let connected = false;
      let reader;
      try {
        const response = await fetch(api + "/portal/transactions/v1/transactions/events", {
          redirect: "error",
          headers: { Cookie: cookie, Accept: "text/event-stream" },
          signal: AbortSignal.any([stop.signal, stream.signal]),
        });
        if (
          response.status !== 200 ||
          !response.headers.get("content-type")?.startsWith("text/event-stream")
        ) {
          recordStatus("sse", response.status);
          await response.body?.cancel();
          if (response.status === 401 || response.status === 403) break;
          throw new Error("Unexpected SSE response");
        }
        reader = response.body.getReader();
        readers.add(reader);
        while (!stop.signal.aborted) {
          const { done, value } = await reader.read();
          if (done) break;
          if (!value.length) continue;
          clearTimeout(timeout);
          timeout = setTimeout(expire, 75000);
          if (!connected) {
            if (opened) stats.reconnects++;
            else stats.everConnected++;
            opened = connected = true;
            retryDelay = 1000;
            updateConnected(1);
          }
        }
      } catch {
        // A timeout or transport error follows the same reconnect path as an EOF.
      } finally {
        clearTimeout(timeout);
        if (reader) {
          readers.delete(reader);
          void reader.cancel().catch(() => {});
          reader.releaseLock();
        }
        if (!stop.signal.aborted) {
          if (connected) stats.disconnects++;
          else stats.openFailures++;
        }
        if (connected) updateConnected(-1);
      }
      if (!stop.signal.aborted) {
        await wait(retryDelay + Math.random() * 500, undefined, { signal: stop.signal }).catch(
          () => {},
        );
        retryDelay = Math.min(15000, retryDelay * 2);
      }
    }
  } finally {
    clearInterval(keepaliveTimer);
  }
}

const holders = [];
const start = Date.now();
let next = 1;
async function launch() {
  while (!stop.signal.aborted && next <= profile.holders) {
    const index = next++;
    const scheduled = start + ((index - 1) / profile.holders) * profile.sseRampSeconds * 1000;
    try {
      await wait(Math.max(0, scheduled - Date.now()), undefined, { signal: stop.signal });
      const mobile = String(fixtures.mobileBase + index);
      const cookie = await login(mobile);
      if (sessionsOut) sessions.push({ mobile, cookie });
      holders.push(hold(cookie));
    } catch {
      if (!stop.signal.aborted) stats.loginFailures++;
    }
  }
}

const progress = setInterval(() => {
  console.log(
    `SSE ${stats.connected}/${stats.target}, login failures ${stats.loginFailures}, reconnects ${stats.reconnects}, disconnects ${stats.disconnects}`,
  );
}, 10000);
try {
  await Promise.all(Array.from({ length: Math.min(32, profile.holders) }, launch));
  if (stats.loginFailures) stop.abort();
  await Promise.all(holders);
} finally {
  clearTimeout(shutdownTimer);
  clearInterval(progress);
  writeSummary();
  await closeTestInbox();
}
if (!stats.readyAt || !stop.signal.aborted) process.exitCode = 1;
