import { loadSimulatorConfig } from "./core/simulator/config.js";
import { startSimulator } from "./core/simulator/app.js";
import { installShutdown } from "@rd/server-kit/shutdown";

async function main() {
  const config = loadSimulatorConfig(process.env);
  const server = await startSimulator(config);
  installShutdown(server.close, config.SHUTDOWN_TIMEOUT_MS);
}
void main().catch(() => {
  process.stderr.write("Simulator startup failed\n");
  process.exitCode = 1;
});
