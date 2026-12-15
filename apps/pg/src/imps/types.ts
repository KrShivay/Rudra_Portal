import type { LookupPgImpsSenderApiArg, LookupPgImpsSenderApiResponse } from "@rd/api-client";
export type SenderKey = LookupPgImpsSenderApiArg["body"];
export type Sender = Extract<LookupPgImpsSenderApiResponse, { status: "found" }>;
export type Beneficiary = Sender["beneficiaries"][number];
export const beneficiaryFields = {
  bankName: "bankName",
  accountNumber: "accountNumber",
  ifsc: "ifsc",
  nickname: "nickname",
  expectedCharges: "accountNumber",
  verificationId: "accountNumber",
} as const;
export const validNickname = (value: string) => /^[A-Za-z0-9 .'-]{1,50}$/.test(value.trim());
