import { z } from "zod";

const label = z.string().trim().min(1).max(100);
const challanTemplate = z.enum(["pnb", "indian_bank"]);

export const depositDetails = z.strictObject({
  accountNumber: z.string().regex(/^\d{6,34}$/),
  accountHolder: label,
  accountBranch: label,
  acceptsCheque: z.boolean(),
  challanTemplate: challanTemplate.nullable(),
  instructions: z.string().trim().max(500),
});

const branch = z.strictObject({
  name: label,
  city: label,
  state: label,
  address: z.string().trim().min(1).max(250),
  pinCode: z.string().regex(/^\d{6}$/),
});

export const cashBranches = z.array(branch).max(1000);

export type DepositDetails = z.infer<typeof depositDetails>;
export type CashBranch = z.infer<typeof branch>;
