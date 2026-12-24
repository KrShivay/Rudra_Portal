import { describe, expect, it } from "vitest";
import { createHash } from "node:crypto";
import type { Redis } from "ioredis";
import { createCaptchaProvider, CAPTCHA_LENGTH } from "../src/modules/auth/captcha.js";
import { renderCaptchaDataUri, renderCaptchaPng } from "../src/modules/auth/captcha-image.js";

function memoryRedis() {
  const store = new Map<string, { value: string; expiresAt: number }>();
  const read = (key: string) => {
    const entry = store.get(key);
    if (!entry) return null;
    if (Date.now() >= entry.expiresAt) {
      store.delete(key);
      return null;
    }
    return entry.value;
  };
  const redis = {
    async set(key: string, value: string, _ex: string, ttlSeconds: number) {
      store.set(key, { value, expiresAt: Date.now() + ttlSeconds * 1000 });
      return "OK";
    },
    async getdel(key: string) {
      const value = read(key);
      store.delete(key);
      return value;
    },
  } as unknown as Redis;
  return { redis, store };
}

describe("image captcha", () => {
  it("renders a valid PNG with IHDR, IDAT, and IEND chunks", () => {
    const png = renderCaptchaPng("48291");
    expect(png.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))).toBe(
      true,
    );
    expect(png.subarray(12, 16).toString("ascii")).toBe("IHDR");
    expect(png.readUInt32BE(16)).toBe(160);
    expect(png.readUInt32BE(20)).toBe(52);
    expect(png.includes(Buffer.from("IDAT", "ascii"))).toBe(true);
    expect(png.subarray(-8, -4).toString("ascii")).toBe("IEND");
    const uri = renderCaptchaDataUri("01234");
    expect(uri.startsWith("data:image/png;base64,")).toBe(true);
    const decoded = Buffer.from(uri.slice("data:image/png;base64,".length), "base64");
    expect(decoded.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))).toBe(
      true,
    );
  });

  it("issues 5-digit PNG captchas with SHA-256 in Redis and no plaintext digits in response", async () => {
    const { redis, store } = memoryRedis();
    let issuedAnswer = "";
    const provider = createCaptchaProvider(redis, 120, async (_id, answer) => {
      issuedAnswer = answer;
    });
    const issued = await provider.issue();
    expect(issued.length).toBe(CAPTCHA_LENGTH);
    expect(issued.expiresIn).toBe(120);
    expect(issued.image).toMatch(/^data:image\/png;base64,[A-Za-z0-9+/=]+$/);
    expect(issued).not.toHaveProperty("challenge");
    expect(issuedAnswer).toMatch(/^\d{5}$/);
    const serialized = JSON.stringify(issued);
    expect(serialized).not.toContain(issuedAnswer);
    expect(store.get(`captcha:${issued.id}`)?.value).toBe(
      createHash("sha256").update(issuedAnswer).digest("hex"),
    );
  });

  it("accepts the answer once (ignoring spaces) and rejects reuse, wrong answers, and expiry", async () => {
    const { redis, store } = memoryRedis();
    let answer = "";
    const provider = createCaptchaProvider(redis, 120, async (_id, code) => {
      answer = code;
    });

    const c1 = await provider.issue();
    const spaced = `${answer.slice(0, 2)} ${answer.slice(2, 4)} ${answer.slice(4)}`;
    expect(await provider.consume(c1.id, spaced)).toBe(true);
    expect(await provider.consume(c1.id, answer)).toBe(false);

    const c2 = await provider.issue();
    expect(await provider.consume(c2.id, "00000")).toBe(answer === "00000");
    expect(await provider.consume(c2.id, answer)).toBe(false);

    const c3 = await provider.issue();
    store.get(`captcha:${c3.id}`)!.expiresAt = Date.now() - 1;
    expect(await provider.consume(c3.id, answer)).toBe(false);
  });
});
