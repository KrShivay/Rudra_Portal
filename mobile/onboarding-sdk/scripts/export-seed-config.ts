import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import {
  defaultOnboardingConfig,
  SEED_ONBOARDING_CONFIG_VERSION,
} from "../../../bff/src/modules/onboarding/default-config.js";

const here = dirname(fileURLToPath(import.meta.url));
const outPath = resolve(here, "../onboarding/src/main/assets/onboarding_config_seed.json");

mkdirSync(dirname(outPath), { recursive: true });
const payload = {
  version: SEED_ONBOARDING_CONFIG_VERSION,
  config: defaultOnboardingConfig,
};
writeFileSync(outPath, `${JSON.stringify(payload, null, 2)}\n`, "utf8");
console.log(`Wrote seed config v${SEED_ONBOARDING_CONFIG_VERSION} to ${outPath}`);
