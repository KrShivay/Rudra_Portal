import type { PidOptions } from "@rd/platform";

type Modality = "finger" | "face";

function defaultPidOptions(modality: Modality): PidOptions {
  return { fType: modality === "face" ? 4 : 2, fCount: 1, env: "P", timeoutMs: 15_000 };
}

const attributeRe = /([A-Za-z]+)="([^"]*)"/g;
const wadhRe = /^[A-Za-z0-9+/=]{0,64}$/;

/**
 * Reads the capture settings Core sends as a PID options XML string.
 * Anything missing uses the default; any invalid value drops back to the defaults as a whole.
 */
export function parseServerPidOptions(raw: unknown, modality: Modality): PidOptions {
  const defaults = defaultPidOptions(modality);
  if (typeof raw !== "string" || raw.length > 4096) return defaults;
  const opts = /<Opts\s([^>]*?)\/?>/.exec(raw)?.[1];
  if (!opts) return defaults;
  const attrs = new Map<string, string>();
  for (const [, name, value] of opts.matchAll(attributeRe)) attrs.set(name, value);

  const result: PidOptions = { ...defaults };
  const fType = attrs.get("fType");
  if (fType !== undefined) {
    const n = Number(fType);
    const allowed = modality === "face" ? [4] : [0, 1, 2];
    if (!Number.isInteger(n) || !allowed.includes(n)) return defaults;
    result.fType = n;
  }
  const fCount = attrs.get("fCount");
  if (fCount !== undefined) {
    const n = Number(fCount);
    const max = modality === "face" ? 1 : 10;
    if (!Number.isInteger(n) || n < 1 || n > max) return defaults;
    result.fCount = n;
  }
  const env = attrs.get("env");
  if (env !== undefined) {
    if (env !== "P" && env !== "PP") return defaults;
    result.env = env;
  }
  const timeout = attrs.get("timeout");
  if (timeout !== undefined) {
    const n = Number(timeout);
    if (!Number.isInteger(n) || n < 5_000 || n > 60_000) return defaults;
    result.timeoutMs = n;
  }
  const wadh = attrs.get("wadh");
  if (wadh) {
    if (!wadhRe.test(wadh)) return defaults;
    result.wadh = wadh;
  }
  return result;
}
