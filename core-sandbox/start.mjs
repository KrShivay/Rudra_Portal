import { spawn } from "node:child_process";
import http from "node:http";

const run = (command, args) => spawn(command, args, { cwd: "/repo/bff", stdio: "inherit" });
const migration = run("pnpm", ["sim:migrate"]);
const code = await new Promise((resolve) => migration.on("exit", resolve));
if (code !== 0) process.exit(1);
const simulator = run("pnpm", ["simulator"]);
simulator.on("exit", () => process.exit(1));
for (const signal of ["SIGTERM", "SIGINT"]) {
  process.on(signal, () => {
    simulator.kill(signal);
    process.exit(0);
  });
}
const origin = "http://127.0.0.1:3201";
for (let attempt = 0; ; attempt++) {
  try {
    const response = await fetch(`${origin}/readyz`);
    if (response.ok) break;
  } catch {}
  if (attempt >= 59) throw new Error("Simulator did not become ready");
  await new Promise((resolve) => setTimeout(resolve, 1000));
}
const agentId = "42953e99-d24f-4878-a13e-832729b77916";
for (const [path, body] of [
  ["/_sim/wallets", { agentId, balance: 100000 }],
  ["/_sim/kyc/reviews/seed", { agents: [{ agentId, mobile: "9999000001" }] }],
]) {
  const response = await fetch(origin + path, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!response.ok) throw new Error(`Fixture seed failed: ${path} (${response.status})`);
}
http
  .createServer((req, res) => {
    const upstream = http.request(
      {
        hostname: "127.0.0.1",
        port: 3201,
        method: req.method,
        path: req.url,
        headers: req.headers,
      },
      (response) => {
        res.writeHead(response.statusCode, response.headers);
        response.pipe(res);
      },
    );
    upstream.on("error", () => {
      if (!res.headersSent) res.writeHead(502);
      res.end();
    });
    req.pipe(upstream);
  })
  .listen(3202, "0.0.0.0");
