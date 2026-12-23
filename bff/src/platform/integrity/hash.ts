import { createHash, timingSafeEqual } from "node:crypto";
import { Transform } from "node:stream";
import type { preParsingHookHandler } from "fastify";
import { setRawBodySha256 } from "./request-checks.js";

export const EMPTY_SHA256_HEX = createHash("sha256").update("").digest("hex");

export function sha256Hex(input: Buffer | string): string {
  return createHash("sha256").update(input).digest("hex");
}

export function computeRequestHash(input: {
  method: string;
  path: string;
  idempotencyKey: string;
  bodySha256Hex: string;
  xGeo: string;
}): string {
  const canonical = [
    "rd-integrity-v1",
    input.method.toUpperCase(),
    input.path,
    input.idempotencyKey,
    input.bodySha256Hex,
    input.xGeo,
  ].join("\n");
  return createHash("sha256").update(canonical, "utf8").digest("base64url");
}

export function constantTimeEqual(a: string, b: string): boolean {
  const left = Buffer.from(a, "utf8");
  const right = Buffer.from(b, "utf8");
  if (left.length !== right.length) return false;
  return timingSafeEqual(left, right);
}

export const rawBodyHashHook: preParsingHookHandler = (request, _reply, payload, done) => {
  const hash = createHash("sha256");
  const tee = new Transform({
    transform(chunk, _encoding, callback) {
      hash.update(chunk);
      callback(null, chunk);
    },
    flush(callback) {
      setRawBodySha256(request, hash.digest("hex"));
      callback();
    },
  });
  const cleanup = () => {
    payload.unpipe(tee);
    if (!tee.destroyed) tee.destroy();
  };
  // Keep an error listener on tee for its entire lifetime so Fastify rejections
  // or early listener removal cannot trigger an unhandled 'error' event.
  tee.on("error", () => {});
  tee.on("close", () => {
    payload.unpipe(tee);
  });
  payload.on("error", (error) => {
    payload.unpipe(tee);
    if (!tee.destroyed) tee.destroy(error);
  });
  request.raw.once("close", () => {
    if (!tee.writableEnded && !tee.destroyed) cleanup();
  });
  payload.pipe(tee);
  done(null, tee);
};
