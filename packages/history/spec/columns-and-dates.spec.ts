import { afterEach, expect, it, vi } from "vitest";
import { istRange, istToday, reportColumns, type ReportService } from "../src";

const expected = {
  recharge: ["Transaction ID", "Operator", "Number", "Type", "Amount", "Status", "Operator ref."],
  bbps: [
    "Transaction ID",
    "Biller",
    "Category",
    "Account/consumer no.",
    "Customer name",
    "Amount",
    "Status",
    "BBPS ref.",
  ],
  bc: [
    "Transaction ID",
    "Sender",
    "Beneficiary",
    "Bank",
    "Account no.",
    "Mode",
    "Amount",
    "Fee",
    "Status",
    "Bank ref/RRN",
  ],
  settlement: [
    "Transaction ID",
    "Type",
    "Account holder",
    "Bank",
    "Account no.",
    "Mode",
    "Amount",
    "Fee",
    "GST",
    "Total",
    "Status",
    "UTR",
    "Bank reference",
  ],
  aeps: ["Transaction ID", "Type", "Bank", "Customer mobile", "Amount", "Status", "RRN"],
  upi: [
    "Transaction ID",
    "Customer mobile",
    "Amount",
    "Fee",
    "Customer pays",
    "Commission",
    "Wallet credit",
    "Status",
    "UPI reference",
  ],
  pg: [
    "Transaction ID",
    "Method",
    "Destination",
    "Amount",
    "Fee",
    "Net settlement",
    "Status",
    "Gateway reference",
  ],
  insurance: [
    "Transaction ID",
    "Policy number",
    "Premium",
    "Fee",
    "Total",
    "Status",
    "LIC reference",
  ],
  cms: [
    "Transaction ID",
    "Biller",
    "Customer reference",
    "Amount",
    "Fee",
    "Total",
    "Status",
    "Provider reference",
  ],
  network: [
    "Transaction ID",
    "Type",
    "Direction",
    "Agent",
    "Agent mobile",
    "Amount",
    "Fee",
    "Total",
    "Status",
    "Remarks",
  ],
  credit: ["Request ID", "Company account", "Mode", "UTR", "Deposit date", "Amount", "Status"],
} satisfies Record<ReportService, string[]>;

it.each(Object.keys(expected) as ReportService[])("defines the ordered %s columns", (service) => {
  const [id, ...others] = expected[service];
  const columns = reportColumns(service);
  expect(columns.map(({ label }) => label)).toEqual([
    id,
    "Date & time (IST)",
    ...others,
    "Invoice",
  ]);
  expect(columns.find(({ key }) => key === "amount")?.format).toBe("money");
  expect(columns.find(({ key }) => key === "state")?.format).toBe("status");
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
