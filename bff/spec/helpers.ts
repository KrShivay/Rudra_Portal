import { readFileSync } from "node:fs";
import { parseEnv } from "node:util";
import { loadConfig } from "../src/platform/config.js";

export const fakeEnv = parseEnv(readFileSync(new URL("../.env.example", import.meta.url), "utf8"));
export const testConfig = () => loadConfig({ ...fakeEnv, NODE_ENV: "test", LOG_LEVEL: "silent" });
