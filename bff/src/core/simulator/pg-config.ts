import type { z } from "zod";
import type { pgConfigSchema } from "../contract/pg.js";

export type PgConfig = z.infer<typeof pgConfigSchema>;
type Category = PgConfig["categories"][number]["id"];

const categories = (
  [
    ["TRAVEL", 100_000, 1_500_000],
    ["UTILITY", 100_000, 20_000_000],
    ["FASTAG", 100_000, 1_500_000],
    ["EDUCATION", 1_000_000, 10_000_000],
  ] satisfies [Category, number, number][]
).map(([id, minAmount, maxAmount]) => ({
  id,
  minAmount,
  maxAmount,
  suggestedAmounts: Array.from({ length: 5 }, (_, i) => minAmount * (i + 1)),
}));

const minAmount = Math.min(...categories.map((category) => category.minAmount));
const maxAmount = Math.max(...categories.map((category) => category.maxAmount));

export const defaultPgConfig: PgConfig = {
  minAmount,
  maxAmount,
  categories,
  sessionValiditySeconds: 180,
  feeSlabs: [
    {
      method: "card",
      cardType: "debit",
      scheme: "Visa",
      minAmount,
      maxAmount: 200_000,
      basisPoints: 50,
    },
    {
      method: "card",
      cardType: "debit",
      scheme: "Visa",
      minAmount: 200_001,
      maxAmount,
      basisPoints: 90,
    },
    { method: "card", cardType: "debit", scheme: "RuPay", minAmount, maxAmount, basisPoints: 40 },
    {
      method: "card",
      cardType: "credit",
      scheme: "Mastercard",
      minAmount,
      maxAmount,
      basisPoints: 200,
    },
    { method: "net_banking", cardType: null, minAmount, maxAmount, basisPoints: 100 },
  ],
  settlement: {
    minAmount: 10_000,
    maxAmount: 20_000_000,
    serviceFeeBasisPoints: 100,
    gstBasisPoints: 1800,
  },
};
