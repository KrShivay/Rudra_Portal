import { afterEach, expect, it, vi } from "vitest";
import { istRange, istToday, reportColumns, type ReportService } from "../src";

const expected = {
  recharge: ["number", "amount", "operator", "kind", "id", "reference"],
  bbps: [
    "biller",
    "customerName",
    "amount",
    "category",
    "account",
    "fee",
    "total",
    "id",
    "reference",
  ],
  bc: [
    "beneficiaryName",
    "amount",
    "senderName",
    "bankName",
    "accountNumber",
    "mode",
    "fee",
    "id",
    "reference",
  ],
  settlement: [
    "holderName",
    "amount",
    "kind",
    "bankName",
    "accountNumber",
    "mode",
    "fee",
    "gst",
    "total",
    "id",
    "utr",
    "reference",
  ],
  aeps: ["customerMobile", "amount", "kind", "bankName", "id", "reference"],
  upi: ["customerMobile", "amount", "fee", "total", "commission", "walletCredit", "id", "utr"],
  pg: ["accountNumber", "amount", "kind", "fee", "settlementAmount", "id", "reference"],
  insurance: ["policyNumber", "amount", "fee", "total", "id", "reference"],
  cms: ["cmsKind", "biller", "amount", "account", "fee", "total", "id", "reference"],
  network: [
    "counterpartyName",
    "amount",
    "kind",
    "transferDirection",
    "counterpartyMobile",
    "fee",
    "total",
    "remarks",
    "id",
  ],
  credit: ["companyAccount", "amount", "mode", "depositDate", "id", "utr"],
} satisfies Record<ReportService, string[]>;

it.each(Object.keys(expected) as ReportService[])("defines the ordered %s columns", (service) => {
  const columns = reportColumns(service);
  expect(columns.map(({ key }) => key)).toEqual(["createdAt", ...expected[service], "invoice"]);
  expect(columns.find(({ key }) => key === "amount")?.format).toBe("money");
  expect(columns.find(({ key }) => key === "createdAt")?.format).toBe("datetime");
});

afterEach(() => vi.useRealTimers());

it("switches from February to March at midnight IST", () => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2028-02-29T18:29:59.999Z"));
  expect(istToday()).toBe("2028-02-29");
  expect(istRange("thisMonth")).toEqual({ from: "2028-02-01", to: "2028-02-29" });

  vi.setSystemTime(new Date("2028-02-29T18:30:00.000Z"));
  expect(istToday()).toBe("2028-03-01");
  expect(istRange("today")).toEqual({ from: "2028-03-01", to: "2028-03-01" });
  expect(istRange("yesterday")).toEqual({ from: "2028-02-29", to: "2028-02-29" });
  expect(istRange("last7")).toEqual({ from: "2028-02-24", to: "2028-03-01" });
  expect(istRange("thisMonth")).toEqual({ from: "2028-03-01", to: "2028-03-01" });
});
