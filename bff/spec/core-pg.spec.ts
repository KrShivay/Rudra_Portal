import { expect, it } from "vitest";
import {
  pgBinRequestSchema,
  pgBrowserUrlSchema,
  pgPaymentRequestSchema,
} from "../src/core/contract/pg.js";
import { pgScenario, quotePg } from "../src/core/simulator/pg.js";

it("accepts only a six-to-eight digit BIN and confines it to card requests", () => {
  for (const bin of ["400000", "40000000"])
    expect(pgBinRequestSchema.safeParse({ bin }).success).toBe(true);
  expect(pgBinRequestSchema.safeParse({ bin: "4111111111111111" }).success).toBe(false);
  expect(
    pgPaymentRequestSchema.safeParse({
      method: "net_banking",
      amount: 50000,
      expectedFee: 500,
      accountId: null,
      bin: "400000",
    }).success,
  ).toBe(false);
});

it("accepts only HTTPS and loopback HTTP hosted URLs without credentials", () => {
  for (const url of ["javascript:alert(1)", "http://example.test", "https://foo:bar@example.test"])
    expect(pgBrowserUrlSchema.safeParse(url).success).toBe(false);
  for (const url of ["https://example.test/pay", "http://127.0.0.1:3201/_sim/pg/hosted/id"])
    expect(pgBrowserUrlSchema.safeParse(url).success).toBe(true);
});

it("applies fee slabs, rounding and deterministic hosted outcomes", () => {
  expect(quotePg({ method: "card", bin: "400000", amount: 200_000 }).fee).toBe(1000);
  expect(quotePg({ method: "card", bin: "400000", amount: 200_001 }).fee).toBe(1800);
  expect(quotePg({ method: "net_banking", amount: 50_051 })).toMatchObject({
    fee: 501,
    settlementAmount: 49_550,
    card: null,
  });
  expect([50000, 50100, 50200, 50300].map(pgScenario)).toEqual([
    "success",
    "failed",
    "delayed",
    "expired",
  ]);
});
