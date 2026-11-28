import { expect, it } from "vitest";
import { INLINE_API_ERROR_CODES, isInlineApiError, isUnresolvedMoneyError } from "../src/errors";

it.each(INLINE_API_ERROR_CODES.filter((code) => code !== "VALIDATION_ERROR"))(
  "keeps field-bound 422 %s inline",
  (code) => {
    expect(isInlineApiError({ status: 422, data: { code } })).toBe(true);
  },
);

it.each([
  "Amount is outside credit request limits",
  "Deposit date must be within the last 30 days in IST",
  "Account or payment mode unavailable",
])("keeps credit validation inline for %s without fieldErrors", (detail) => {
  expect(isInlineApiError({ status: 422, data: { code: "VALIDATION_ERROR", detail } })).toBe(true);
});

it.each([
  [true, { status: 401 }],
  [true, { status: 422, data: { code: "VALIDATION_ERROR", fieldErrors: { amount: "Required" } } }],
  [true, { status: 422, data: { code: "OTHER", attemptsLeft: 0 } }],
  [true, { status: 403, data: { code: "TWO_FACTOR_REQUIRED" } }],
  [true, { status: 403, data: { code: "SETUP_REQUIRED" } }],
  [true, { status: 400, data: { code: "INVALID_SLIP" } }],
  [true, { status: 403, data: { code: "AGENT_AUTH_FAILED" } }],
  [false, { status: "FETCH_ERROR" }],
  [false, { status: "TIMEOUT_ERROR" }],
  [false, { status: "PARSING_ERROR", originalStatus: 401 }],
  [false, { status: 500 }],
  [false, { status: 429 }],
  [false, { status: 403, data: { code: "SERVICE_NOT_ENABLED" } }],
  [true, { status: 404, data: { code: "BILL_NOT_FOUND" } }],
  [true, { status: 409, data: { code: "DUPLICATE_UTR" } }],
  [true, { status: 413, data: { code: "FILE_TOO_LARGE" } }],
  [true, { status: 413, data: { code: "PAYLOAD_TOO_LARGE" } }],
  [true, { status: 415, data: { code: "UNSUPPORTED_FILE" } }],
  [false, { status: 404, data: { code: "OTHER" } }],
  [false, { status: 500, data: { code: "BILL_NOT_FOUND" } }],
  [false, { status: 503, data: { code: "PAYLOAD_TOO_LARGE", attemptsLeft: 0 } }],
  [false, { status: 422, data: { code: "VALIDATION_ERROR" } }],
  [
    false,
    {
      status: 422,
      data: { code: "VALIDATION_ERROR", detail: "The request does not match the expected schema." },
    },
  ],
  [false, { status: 422, data: { code: "OTHER" } }],
  [false, undefined],
])("returns %s for %j", (inline, error) => {
  expect(isInlineApiError(error)).toBe(inline);
});

it.each([
  [true, { status: "FETCH_ERROR" }],
  [true, { status: "TIMEOUT_ERROR" }],
  [true, new Error("Network failure")],
  [true, { status: "PARSING_ERROR", originalStatus: 502 }],
  [true, { status: 500 }],
  [true, { status: 504, data: { detail: "Gateway timeout" } }],
  [false, { status: 503 }],
  [false, { status: "PARSING_ERROR", originalStatus: 503 }],
  [false, { status: 409, data: { code: "REQUEST_IN_PROGRESS" } }],
  [false, { status: 500, data: { code: "REQUEST_IN_PROGRESS" } }],
  [false, { status: 423, data: { code: "TPIN_LOCKED" } }],
  [false, { status: 429, data: { code: "MONEY_COOLDOWN" } }],
  [false, { status: 422, data: { code: "TPIN_INVALID" } }],
  [false, { status: 429 }],
  [false, { status: 422, data: { code: "ACCOUNT_REJECTED" } }],
  [false, { status: "PARSING_ERROR", originalStatus: 401 }],
  [false, undefined],
  [false, null],
])("isUnresolvedMoneyError returns %s for %j", (unresolved, error) => {
  expect(isUnresolvedMoneyError(error)).toBe(unresolved);
});
