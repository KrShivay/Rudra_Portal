import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Agent, fetch as undiciFetch, Response } from "undici";
import { expect, it, vi } from "vitest";
import { createHttpCoreClient } from "../src/core/http-client.js";
import { testConfig } from "./helpers.js";

vi.mock("undici", async (importOriginal) => {
  const undici = await importOriginal<typeof import("undici")>();
  return {
    ...undici,
    Agent: vi.fn(function (options: ConstructorParameters<typeof Agent>[0]) {
      return new undici.Agent(options);
    }),
    fetch: vi.fn(),
  };
});

it("loads Core TLS files at client creation and reuses the Undici dispatcher", async () => {
  const dir = mkdtempSync(join(tmpdir(), "core-tls-"));
  const ca = join(dir, "ca.pem");
  const cert = join(dir, "cert.pem");
  const key = join(dir, "key.pem");
  const files = {
    ca: Buffer.from("test CA"),
    cert: Buffer.from("test cert"),
    key: Buffer.from("test key"),
  };
  const fallbackFetch = vi.fn<typeof fetch>();
  let client: ReturnType<typeof createHttpCoreClient> | undefined;
  try {
    writeFileSync(ca, files.ca);
    writeFileSync(cert, files.cert);
    writeFileSync(key, files.key);
    client = createHttpCoreClient(
      {
        ...testConfig(),
        CORE_BASE_URL: "https://core.invalid",
        CORE_TLS_CA_FILE: ca,
        CORE_TLS_CERT_FILE: cert,
        CORE_TLS_KEY_FILE: key,
      },
      { fetch: fallbackFetch },
    );
    rmSync(dir, { recursive: true });
    const agentId = "00000000-0000-4000-8000-000000000001";
    const wallet = {
      agentId,
      currency: "INR",
      balance: 100,
      held: 0,
      available: 100,
      asOf: "2026-01-01T00:00:00Z",
    };
    vi.mocked(undiciFetch).mockImplementation(async () => Response.json(wallet));

    await expect(client.getWallet(agentId, { requestId: "one" })).resolves.toEqual(wallet);
    await expect(client.getWallet(agentId, { requestId: "two" })).resolves.toEqual(wallet);

    expect(Agent).toHaveBeenCalledExactlyOnceWith({
      connect: { ...files, rejectUnauthorized: true },
    });
    const dispatcher = vi.mocked(Agent).mock.results[0]!.value;
    expect(undiciFetch).toHaveBeenCalledTimes(2);
    for (const [, init] of vi.mocked(undiciFetch).mock.calls) {
      expect(init?.dispatcher).toBe(dispatcher);
      expect(init?.redirect).toBe("error");
    }
    expect(fallbackFetch).not.toHaveBeenCalled();
  } finally {
    await client?.close();
    rmSync(dir, { force: true, recursive: true });
  }
});
