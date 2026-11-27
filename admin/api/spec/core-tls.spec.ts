import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Agent } from "undici";
import { expect, it, vi } from "vitest";
import { createCoreKyc } from "../src/modules/agents/kyc.js";

vi.mock("undici", async (importOriginal) => {
  const undici = await importOriginal<typeof import("undici")>();
  return {
    ...undici,
    Agent: vi.fn(function (options: ConstructorParameters<typeof Agent>[0]) {
      return new undici.Agent(options);
    }),
  };
});

const agentId = "00000000-0000-4000-8000-000000000001";
const record = { captured: [], documents: [] };

it("loads the Core TLS files at construction and reuses the dispatcher for HTTPS", async () => {
  const dir = mkdtempSync(join(tmpdir(), "admin-core-tls-"));
  const ca = join(dir, "ca.pem");
  const cert = join(dir, "cert.pem");
  const key = join(dir, "key.pem");
  const files = {
    ca: Buffer.from("test CA"),
    cert: Buffer.from("test cert"),
    key: Buffer.from("test key"),
  };
  const fetcher = vi.fn<typeof fetch>(async () => Response.json(record));
  try {
    writeFileSync(ca, files.ca);
    writeFileSync(cert, files.cert);
    writeFileSync(key, files.key);
    const client = createCoreKyc(
      {
        CORE_BASE_URL: "https://core.invalid",
        CORE_TLS_CA_FILE: ca,
        CORE_TLS_CERT_FILE: cert,
        CORE_TLS_KEY_FILE: key,
      },
      fetcher,
    );
    rmSync(dir, { recursive: true });

    await expect(client.record(agentId, "one")).resolves.toEqual(record);
    await expect(client.record(agentId, "two")).resolves.toEqual(record);
    expect(Agent).toHaveBeenCalledExactlyOnceWith({
      connect: { ...files, rejectUnauthorized: true },
    });
    const dispatcher = vi.mocked(Agent).mock.results[0]!.value;
    expect(fetcher).toHaveBeenCalledTimes(2);
    for (const [, init] of fetcher.mock.calls) {
      const options = init as (RequestInit & { dispatcher?: Agent }) | undefined;
      expect(options?.dispatcher).toBe(dispatcher);
      expect(options?.redirect).toBe("error");
    }
  } finally {
    await vi.mocked(Agent).mock.results[0]?.value?.close();
    rmSync(dir, { force: true, recursive: true });
  }
});

it("uses plain fetch for HTTP even with TLS paths configured", async () => {
  const fetcher = vi.fn<typeof fetch>(async () => Response.json(record));
  const client = createCoreKyc(
    {
      CORE_BASE_URL: "http://core.invalid",
      CORE_TLS_CERT_FILE: "unused-cert.pem",
      CORE_TLS_KEY_FILE: "unused-key.pem",
    },
    fetcher,
  );

  await expect(client.record(agentId, "one")).resolves.toEqual(record);
  expect(fetcher.mock.calls[0]?.[1]).not.toHaveProperty("dispatcher");
});

it("reports the TLS setting when the client certificate file cannot be read", () => {
  const dir = mkdtempSync(join(tmpdir(), "admin-core-tls-"));
  try {
    expect(() =>
      createCoreKyc({
        CORE_BASE_URL: "https://core.invalid",
        CORE_TLS_CERT_FILE: join(dir, "missing-cert.pem"),
        CORE_TLS_KEY_FILE: join(dir, "key.pem"),
      }),
    ).toThrow("Invalid configuration: CORE_TLS_CERT_FILE (unable to read mTLS file)");
  } finally {
    rmSync(dir, { recursive: true });
  }
});
