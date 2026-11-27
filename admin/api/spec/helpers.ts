import { readFileSync } from "node:fs";
import { parseEnv } from "node:util";
import { loadConfig } from "../src/platform/config.js";

export const fakeEnv = parseEnv(readFileSync(new URL("../.env.example", import.meta.url), "utf8"));
export const testConfig = () => loadConfig({ ...fakeEnv, NODE_ENV: "test", LOG_LEVEL: "silent" });

export const panHmac = "c844e6139e75d8e5681187f6f0dad23c4cbca13acf9f1e97209a0787af3b1bdc";
export const dobHmac = "d5559ae39331991363f61ee006bd206d4175fef1cbdcbf3942f86da20af75c61";
