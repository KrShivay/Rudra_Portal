import postgres from "postgres";
import {
  resealOnboardingBindings,
  resealOnboardingDocuments,
} from "../src/modules/onboarding/reseal.js";
import { resealSlips } from "../src/modules/credit/reseal.js";
import { loadConfig } from "../src/platform/config.js";
import { createKeyring } from "../src/platform/keyring.js";

const config = loadConfig();
const pool = postgres(config.DATABASE_URL, { max: 1 });
try {
  const keyring = createKeyring(config);
  const options = { rotate: process.argv.includes("--rotate") };
  const slips = await resealSlips(pool, keyring, config.DATA_KEY_CURRENT_VERSION, options);
  const onboardingDocuments = await resealOnboardingDocuments(
    pool,
    keyring,
    config.DATA_KEY_CURRENT_VERSION,
    options,
  );
  const onboardingBindings = await resealOnboardingBindings(
    pool,
    keyring,
    config.DATA_KEY_CURRENT_VERSION,
    options,
  );
  console.log({ slips, onboardingDocuments, onboardingBindings });
  if (slips.failed || onboardingDocuments.failed || onboardingBindings.failed) process.exitCode = 1;
} finally {
  await pool.end();
}
