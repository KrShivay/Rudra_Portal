import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { setTimeout as wait } from "node:timers/promises";
import { sessionCookie } from "./auth.mjs";
import profiles from "./profiles.json" with { type: "json" };

const eventsPath = "/portal/transactions/v1/transactions/events";
const captchaId = "00000000-0000-4000-8000-000000000001";
const responses = {
  "/portal/auth/v1/captcha": [
    200,
    {},
    JSON.stringify({
      id: captchaId,
      image: "data:image/svg+xml;base64,PHN2Zz4=",
      length: 5,
      expiresIn: 120,
    }),
  ],
  "/portal/auth/v1/login": [
    403,
    { "Set-Cookie": `${sessionCookie}=pending` },
    '{"code":"TWO_FACTOR_REQUIRED"}',
  ],
  "/portal/auth/v1/2fa/pin/verify": [
    200,
    { "Set-Cookie": `${sessionCookie}=active` },
    '{"state":"active"}',
  ],
  "/portal/auth/v1/me": [200, {}, '{"termsAccepted":true}'],
  [eventsPath]: [200, { "Content-Type": "text/event-stream" }, ": heartbeat\n\n"],
};

test(
  "SSE holders exit promptly on SIGTERM when fetch abort leaves an open body",
  { timeout: 15000 },
  async (t) => {
    const server = createServer((request, response) => {
      request.resume();
      const [status, headers, body] = responses[request.url] ?? [404, {}, ""];
      response.writeHead(status, headers);
      if (request.url === eventsPath) response.write(body);
      else response.end(body);
    });
    const listening = once(server, "listening");
    server.listen(0, "127.0.0.1");
    let origin;
    try {
      await listening;
      origin = "http://127.0.0.1:" + server.address().port;
      t.after(() => {
        server.close();
        server.closeAllConnections();
      });
    } catch (error) {
      if (error.code !== "EPERM" && error.code !== "EACCES") throw error;
      t.diagnostic("Loopback listen denied. Using in-memory response bodies in the child.");
    }

    const preload = `
    import { registerHooks } from "node:module";
    registerHooks({
      resolve(specifier, context, next) {
        if (specifier === "./test-inbox.mjs")
          return { url: "data:text/javascript,export async function readCaptchaAnswer() { return '01234'; } export async function closeTestInbox() {}", shortCircuit: true };
        return next(specifier, context);
      },
    });
    const fetch = globalThis.fetch;
    const origin = ${JSON.stringify(origin)};
    const responses = ${JSON.stringify(responses)};
    globalThis.fetch = async (url, options) => {
      const { pathname } = new URL(url);
      const isSse = pathname === ${JSON.stringify(eventsPath)};
      // Keep the SSE body open after abort to exercise explicit reader cancellation.
      if (origin) return fetch(origin + pathname, { ...options, signal: isSse ? undefined : options.signal });
      const [status, headers, body] = responses[pathname];
      const stream = isSse
        ? new ReadableStream({ start: controller => controller.enqueue(new TextEncoder().encode(body)) })
        : body;
      return new Response(stream, { status, headers });
    };
  `;
    const results = mkdtempSync(join(tmpdir(), "rudra-sse-holders-"));
    const child = spawn(
      process.execPath,
      [
        "--import",
        "data:text/javascript," + encodeURIComponent(preload),
        "sse-holders.mjs",
        "smoke",
        results,
      ],
      {
        cwd: new URL("./", import.meta.url),
        env: { ...process.env, LOAD_API_ORIGIN: "https://api.v2.localhost:8443" },
        stdio: ["ignore", "ignore", "inherit"],
      },
    );
    const closed = once(child, "close");
    t.after(async () => {
      child.kill("SIGKILL");
      await closed;
      rmSync(results, { recursive: true, force: true });
    });

    const ready = join(results, "sse-ready");
    const deadline = Date.now() + 10000;
    while (
      !existsSync(ready) &&
      child.exitCode === null &&
      child.signalCode === null &&
      Date.now() < deadline
    ) {
      await wait(25);
    }
    assert.ok(existsSync(ready), "SSE holders did not become ready");
    const exited = once(child, "exit", { signal: AbortSignal.timeout(3000) });
    assert.ok(child.kill("SIGTERM"));
    assert.deepEqual(await exited, [0, null]);

    const summary = JSON.parse(readFileSync(join(results, "sse-summary.json"), "utf8"));
    assert.deepEqual(summary, {
      target: profiles.smoke.holders,
      connected: 0,
      maxConnected: profiles.smoke.holders,
      minConnectedAfterReady: profiles.smoke.holders,
      everConnected: profiles.smoke.holders,
      loginFailures: 0,
      openFailures: 0,
      disconnects: 0,
      reconnectAttempts: 0,
      reconnects: 0,
      keepaliveFailures: 0,
      responseFailures: {},
      readyAt: readFileSync(ready, "utf8").trim(),
    });
  },
);
