import { readFileSync } from "node:fs";

try {
  const summary = JSON.parse(readFileSync(process.argv[2], "utf8"));
  const tolerance = Number(process.env.SSE_DROP_TOLERANCE ?? 0.01);
  if (!Number.isFinite(tolerance) || tolerance < 0 || tolerance > 1)
    throw new Error("SSE_DROP_TOLERANCE must be between 0 and 1");

  const failures = [];
  if (!summary.readyAt) failures.push(`readyAt: ${summary.readyAt}`);
  if (
    !Number.isFinite(summary.target) ||
    !Number.isFinite(summary.minConnectedAfterReady) ||
    summary.minConnectedAfterReady < summary.target * (1 - tolerance)
  )
    failures.push(
      `minConnectedAfterReady: ${summary.minConnectedAfterReady} (target: ${summary.target}, tolerance: ${tolerance})`,
    );
  if (!Number.isFinite(summary.loginFailures) || summary.loginFailures > 0)
    failures.push(`loginFailures: ${summary.loginFailures}`);
  if (!summary.responseFailures || typeof summary.responseFailures !== "object")
    failures.push("responseFailures: missing or invalid");
  else
    for (const [key, count] of Object.entries(summary.responseFailures)) {
      if (/:5\d\d$/.test(key) && count > 0) failures.push(`responseFailures.${key}: ${count}`);
    }

  if (failures.length) {
    console.error(
      "SSE health gate failed:\n" + failures.map((failure) => `  ${failure}`).join("\n"),
    );
    process.exitCode = 1;
  } else console.log("SSE health gate passed");
} catch (error) {
  console.error(`SSE health gate failed: ${error.message}`);
  process.exitCode = 1;
}
