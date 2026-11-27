import { migrateSimulator } from "../src/core/simulator/migrate.js";

if (process.env.DEPLOY_ENV === "production") throw new Error("Invalid configuration: DEPLOY_ENV");
if (!process.env.SIM_DATABASE_URL) throw new Error("Invalid configuration: SIM_DATABASE_URL");
await migrateSimulator(process.env.SIM_DATABASE_URL);
