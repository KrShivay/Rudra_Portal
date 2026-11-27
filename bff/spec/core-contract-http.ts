import { readFileSync } from "node:fs";
import { Agent } from "undici";

export function createContractHttp(env?: NodeJS.ProcessEnv) {
  const cert = env?.CORE_CONTRACT_TLS_CERT_FILE;
  const key = env?.CORE_CONTRACT_TLS_KEY_FILE;
  const ca = env?.CORE_CONTRACT_TLS_CA_FILE;
  let dispatcher: Agent | undefined;
  if (cert !== undefined || key !== undefined || ca !== undefined) {
    if (!cert || !key) {
      throw new Error("Set both CORE_CONTRACT_TLS_CERT_FILE and CORE_CONTRACT_TLS_KEY_FILE.");
    }
    dispatcher = new Agent({
      connect: {
        cert: readFileSync(cert),
        key: readFileSync(key),
        ca: ca ? readFileSync(ca) : undefined,
        rejectUnauthorized: true,
      },
    });
  }

  return {
    fetch(url: URL, init?: RequestInit) {
      if (!dispatcher) return fetch(url, init);
      if (url.protocol !== "https:") throw new Error("Core contract mTLS requires an HTTPS URL.");
      // Node's fetch accepts a per-request Undici dispatcher.
      const options = { ...init, dispatcher, redirect: "error" as const };
      return fetch(url, options);
    },
    close: () => dispatcher?.destroy(),
  };
}
