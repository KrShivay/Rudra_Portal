import { defineConfig } from "drizzle-kit";

if (!process.env.SIM_DATABASE_URL)
  throw new Error("SIM_DATABASE_URL is required for migration commands");
export default defineConfig({
  dialect: "postgresql",
  schema: "./src/core/simulator/schema.ts",
  out: "./drizzle-sim",
  dbCredentials: { url: process.env.SIM_DATABASE_URL },
  strict: true,
});
