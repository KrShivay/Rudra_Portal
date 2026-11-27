import { randomUUID } from "node:crypto";
import type postgres from "postgres";
import { ApplicationError } from "../../platform/errors.js";
import { requestHash } from "../../platform/idempotency.js";
import { allowedBbpsAmount, validBbpsParams } from "../contract/bbps.js";
import {
  bbpsFetchSchema,
  type BbpsBiller,
  type BbpsBillersQuery,
  type BbpsFetchRequest,
  type CreateTransaction,
} from "../contract/schemas.js";

export const bbpsCategories = {
  items: [
    { code: "electricity", name: "Electricity" },
    { code: "water", name: "Water" },
    { code: "gas", name: "Gas" },
    { code: "broadband", name: "Broadband" },
  ],
};

const account = {
  name: "accountNumber",
  label: "Account number",
  regex: "[0-9]{8,12}",
  required: true,
  maxLength: 12,
};
const makeBiller = (
  id: string,
  name: string,
  category: string,
  amountRule: BbpsBiller["amountRule"],
  fetchRequired = true,
  params = [account],
): BbpsBiller => ({ id, name, category, fetchRequired, amountRule, params });
const billers = [
  makeBiller("cedar-power", "Cedar Power", "electricity", "exact"),
  makeBiller("harbour-electric", "Harbour Electric", "electricity", "partial", true, [
    account,
    {
      name: "division",
      label: "Division code",
      regex: "[A-Z0-9]{6}",
      required: true,
      maxLength: 6,
    },
  ]),
  makeBiller("meadow-energy", "Meadow Energy", "electricity", "any", false),
  makeBiller("fern-electric", "Fern Electric", "electricity", "exact"),
  makeBiller("summit-electric", "Summit Electric", "electricity", "partial"),
  makeBiller("linden-water", "Linden Water", "water", "partial"),
  makeBiller("creek-water", "Creek Water", "water", "exact"),
  makeBiller("lake-water", "Lake Water", "water", "any", false),
  makeBiller("orchard-gas", "Orchard Gas", "gas", "exact"),
  makeBiller("maple-gas", "Maple Gas", "gas", "partial"),
  makeBiller("spruce-fibre", "Spruce Fibre", "broadband", "any", false),
  makeBiller("ridge-broadband", "Ridge Broadband", "broadband", "any"),
];

export function listBbpsBillers({ category, q, cursor }: BbpsBillersQuery) {
  const term = q?.toLowerCase();
  const matches = billers.filter(
    (biller) =>
      (!category || biller.category === category) &&
      (!term || biller.name.toLowerCase().includes(term) || biller.id.includes(term)),
  );
  // Resolve exact IDs before substring hits, including on the first page.
  matches.sort((a, b) => Number(b.id === term) - Number(a.id === term));
  const offset = cursor === undefined ? 0 : matches.findIndex(({ id }) => id === cursor) + 1;
  if (cursor !== undefined && offset === 0)
    throw new ApplicationError(422, "VALIDATION_ERROR", "Invalid biller cursor");
  const items = matches.slice(offset, offset + 4);
  return { items, nextCursor: offset + items.length < matches.length ? items.at(-1)!.id : null };
}

export async function fetchBbpsBill(sql: postgres.Sql, input: BbpsFetchRequest) {
  const biller = billers.find(({ id }) => id === input.billerId);
  if (!biller?.fetchRequired || !validBbpsParams(biller, input.params))
    throw new ApplicationError(422, "VALIDATION_ERROR", "Invalid biller or account details");
  const accountNumber = input.params.accountNumber!;
  if (accountNumber.endsWith("0000"))
    throw new ApplicationError(404, "BILL_NOT_FOUND", "Bill not found");
  const now = Date.now();
  const expiry = new Date(accountNumber.endsWith("9999") ? now - 1000 : now + 5 * 60_000);
  const bill = {
    fetchRef: randomUUID(),
    customerName: "Asha Rao",
    billNumber: `BILL-${accountNumber.slice(-4)}`,
    billDate: new Date(now).toISOString().slice(0, 10),
    dueDate: new Date(now + 7 * 86_400_000).toISOString().slice(0, 10),
    amount: 48_600,
    ...(biller.amountRule !== "exact" && {
      minAmount: 1_000,
      maxAmount: biller.amountRule === "partial" ? 48_600 : 100_000,
    }),
    expiresAt: expiry.toISOString(),
  };
  await sql`delete from bbps_fetches where expires_at <= now()`;
  if (expiry.getTime() > now)
    await sql`insert into bbps_fetches (ref, request_hash, bill, expires_at) values (${bill.fetchRef}, ${requestHash(input)}, ${sql.json(bill)}, ${expiry})`;
  return bill;
}

export async function rejectedBbpsPayment(
  sql: postgres.TransactionSql,
  { details, amount }: Extract<CreateTransaction, { service: "bbps" }>,
) {
  const { billerId, params, fetchRef } = details;
  const biller = billers.find(({ id }) => id === billerId);
  if (!biller || !validBbpsParams(biller, params)) return true;
  if (!fetchRef) return !allowedBbpsAmount(biller, amount);
  const [row] =
    await sql`select bill from bbps_fetches where ref=${fetchRef} and request_hash=${requestHash({ billerId, params })} and expires_at > now()`;
  return !row || !allowedBbpsAmount(biller, amount, bbpsFetchSchema.parse(row.bill));
}
