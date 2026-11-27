import { z } from "zod";

const depositDetails = z.object({
  accountNumber: z.string(),
  accountHolder: z.string(),
  accountBranch: z.string(),
  acceptsCheque: z.boolean(),
  challanTemplate: z.enum(["pnb", "indian_bank"]).nullable(),
  instructions: z.string(),
});

const cashBranch = z.object({
  name: z.string(),
  city: z.string(),
  state: z.string(),
  address: z.string(),
  pinCode: z.string(),
});

export const depositBanksSchema = z.object({
  banks: z.array(
    z.object({
      id: z.uuid(),
      bankName: z.string(),
      accountLast4: z.string(),
      ifsc: z.string(),
      modes: z.array(z.enum(["neft", "rtgs", "imps", "cash", "cheque"])),
      depositDetails: depositDetails.omit({ acceptsCheque: true }).nullable(),
      hasCashBranches: z.boolean(),
    }),
  ),
});

export const cashBranchPageSize = 25;
export const cashBranchQuerySchema = z.object({
  search: z.string().trim().max(100).optional(),
  offset: z.coerce.number().int().min(0).max(999).optional(),
});
export const cashBranchPageSchema = z.object({
  items: z.array(cashBranch),
  nextOffset: z.number().int().nullable(),
});

export type DepositDetails = z.infer<typeof depositDetails>;
export type CashBranch = z.infer<typeof cashBranch>;
export type CashBranchQuery = z.infer<typeof cashBranchQuerySchema>;
