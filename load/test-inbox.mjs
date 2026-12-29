// Reads single-use AUTH-3 captcha answers from the local deploy Redis test inbox,
// with the same test-only guards as e2e/support/helpers.ts (no BFF bypass).
import { execFile, spawn } from "node:child_process";
import { homedir } from "node:os";
import { dirname, resolve } from "node:path";
import { createInterface } from "node:readline";
import { fileURLToPath } from "node:url";
import { parseEnv, promisify } from "node:util";

const exec = promisify(execFile);
const bffDir = resolve(dirname(fileURLToPath(import.meta.url)), "../bff");
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

let cachedSecrets;

function localRoot() {
  return process.env.LOCAL_ROOT || resolve(homedir(), ".rudra-local");
}

async function loadLocalSecrets() {
  if (cachedSecrets) return cachedSecrets;
  const dir = resolve(localRoot(), "secrets");
  let stdout;
  try {
    ({ stdout } = await exec(
      "sops",
      [
        "--config",
        resolve(dir, ".sops.yaml"),
        "--decrypt",
        "--input-type",
        "dotenv",
        "--output-type",
        "dotenv",
        resolve(dir, "local.env.enc"),
      ],
      { env: { ...process.env, SOPS_AGE_KEY_FILE: resolve(dir, "age.key") }, timeout: 15_000 },
    ));
  } catch {
    throw new Error("Unable to decrypt local.env.enc for local deployment test inbox");
  }
  const secrets = parseEnv(stdout);
  let redis;
  try {
    redis = new URL(secrets.REDIS_URL || "");
  } catch {
    throw new Error("Invalid local deployment Redis URL");
  }
  if (
    redis.protocol !== "redis:" ||
    redis.hostname !== "127.0.0.1" ||
    redis.port !== "56379" ||
    !redis.password
  ) {
    throw new Error("Local deployment Redis must use authenticated 127.0.0.1:56379");
  }
  cachedSecrets = secrets;
  return secrets;
}

const waiting = new Map();
let reader;

// One reader for the whole run: starting a process per captcha is too slow for 5,000 logins.
async function openReader() {
  const secrets = await loadLocalSecrets();
  const child = spawn("node", ["--import", "tsx", "../load/test-inbox-reader.mts"], {
    cwd: bffDir,
    env: {
      ...process.env,
      ...secrets,
      TEST_AUTH_HOST_MARKER: resolve(localRoot(), "etc/rudra-test-auth"),
    },
    stdio: ["pipe", "pipe", "ignore"],
  });
  const fail = () => {
    reader = undefined;
    for (const done of waiting.values()) done();
    waiting.clear();
  };
  child.on("error", fail).on("exit", fail);
  child.stdin.on("error", () => {});
  createInterface({ input: child.stdout }).on("line", (line) => {
    const [id, code] = line.split(" ");
    waiting.get(id)?.(code);
    waiting.delete(id);
  });
  return child;
}

export async function closeTestInbox() {
  const child = await reader?.catch(() => undefined);
  child?.stdin.end();
}

export async function readCaptchaAnswer(captchaId) {
  if (!uuid.test(captchaId)) throw new Error("Invalid captcha challenge ID");
  reader ??= openReader();
  let child;
  try {
    child = await reader;
  } catch (error) {
    reader = undefined;
    throw error;
  }
  const answer = await new Promise((done) => {
    waiting.set(captchaId, done);
    child.stdin.write(captchaId + "\n");
  });
  if (!/^\d{5}$/.test(answer ?? ""))
    throw new Error("Could not read captcha answer from local deployment test inbox");
  return answer;
}
