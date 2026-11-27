import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import { requestId } from "@rd/server-kit/request-id";

const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

describe("requestId", () => {
  it.each([randomUUID(), "12345678", "test-request-id-1", "a".repeat(64)])(
    "keeps valid X-Request-ID %s",
    (valid) => {
      expect(requestId({ headers: { "x-request-id": valid } })).toBe(valid);
    },
  );

  it.each([
    undefined,
    "",
    "short-1",
    "a".repeat(65),
    "bad.request.id",
    "bad_request_id",
    "bad request id",
    "bad/request?x=1",
    "line\nbreak12",
  ])("replaces missing or invalid X-Request-ID (%j) with a generated UUID", (invalid) => {
    const id = requestId({ headers: { "x-request-id": invalid } });
    expect(id).toMatch(uuidPattern);
    expect(id).not.toBe(invalid);
  });

  it("replaces array X-Request-ID headers with a generated UUID", () => {
    const id = requestId({ headers: { "x-request-id": ["valid-id-1", "valid-id-2"] } });
    expect(id).toMatch(uuidPattern);
  });
});
