import type {
  CreateCreditRequestApiArg,
  GetCreditAccountsApiResponse,
  GetCreditRequestApiResponse,
} from "@rd/api-client";
import { extractFieldErrors } from "@rd/platform";
import { formatInr } from "@rd/ui";
import { creditMessages } from "./messages";

export type CreditRequest = GetCreditRequestApiResponse;
export type Account = GetCreditAccountsApiResponse["accounts"][number];
export type Limits = GetCreditAccountsApiResponse["limits"];
type DraftBody<T> = T extends object ? Omit<T, "tpin" | "slipId"> : never;
type RequestBody = DraftBody<CreateCreditRequestApiArg["body"]>;
type Language = keyof typeof creditMessages;

export const modeLabels = { neft: "NEFT", rtgs: "RTGS", imps: "IMPS", cash: "Cash deposit" };

const reasonLabels: Record<NonNullable<CreditRequest["reason"]>["code"], string> = {
  INSUFFICIENT_BALANCE: "Insufficient balance.",
  LIMIT_EXCEEDED: "The request exceeded the allowed limit.",
  PARTNER_DECLINED: "The payment partner declined the request.",
  PARTNER_TIMEOUT: "The payment partner did not respond in time.",
  PARTNER_REVERSED: "The payment partner reversed the payment.",
  DEADLINE_EXCEEDED: "The request expired.",
  UTR_NOT_FOUND: "UTR not found",
  AMOUNT_MISMATCH: "Amount mismatch",
  DUPLICATE_UTR: "Duplicate reference",
  CANCELLED: "You cancelled this request.",
  CORE_REJECTED: "The wallet service rejected the request.",
  CORE_UNAVAILABLE: "The wallet service was unavailable.",
};

export function requestStatus({ state, reason }: Pick<CreditRequest, "state" | "reason">): {
  label: string;
  color: "default" | "warning" | "success" | "error";
  reason?: string;
} {
  if (state === "success") return { label: "Approved", color: "success" };
  if (state === "pending") return { label: "Pending", color: "warning" };

  const code = reason?.code;
  const message = code && reasonLabels[code];
  switch (code) {
    case "CANCELLED":
      return { label: "Cancelled", color: "default", reason: message };
    case "UTR_NOT_FOUND":
    case "AMOUNT_MISMATCH":
    case "DUPLICATE_UTR":
      return { label: "Rejected", color: "error", reason: message };
    default:
      return { label: "Failed", color: "error", reason: message };
  }
}

export const amountLabel = (paise: number) => formatInr(paise / 100);
const day = 86_400_000;
const dateKey = (timestamp: number) => new Date(timestamp).toISOString().slice(0, 10);
export const istDay = (daysAgo = 0) => dateKey(Date.now() + 330 * 60_000 - daysAgo * day);

function validDate(value: string) {
  const time = Date.parse(value);
  return /^\d{4}-\d{2}-\d{2}$/.test(value) && Number.isFinite(time) && dateKey(time) === value;
}

export type Draft = {
  accountId: string;
  mode: Account["modes"][number] | "";
  amount: string;
  depositDate: string;
  utr: string;
  branchName: string;
  branchCode: string;
  remarks: string;
};
export type Feedback = Partial<Record<keyof Draft | "slip", string>>;

export const emptyDraft = (): Draft => ({
  accountId: "",
  mode: "",
  amount: "",
  depositDate: "",
  utr: "",
  branchName: "",
  branchCode: "",
  remarks: "",
});

export const slipTypes = ["image/png", "image/jpeg", "application/pdf"];
export function checkSlip(file: File, language: Language = "en") {
  const msg = creditMessages[language];
  if (!slipTypes.includes(file.type) || !file.size) return msg.slipType;
  if (file.size > 1_048_576) return msg.slipSize;
}

export const validRemarks = (value: string) => /^[A-Za-z0-9,. ]{1,140}$/.test(value.trim());

export function depositErrors(
  draft: Pick<Draft, "depositDate" | "branchName" | "branchCode" | "remarks" | "utr" | "mode">,
  windowDays: number,
  language: Language,
  originalDate?: string,
): Feedback {
  const msg = creditMessages[language];
  const { mode, depositDate, branchName, branchCode, remarks, utr } = draft;
  const errors: Feedback = {};
  if (!validDate(depositDate)) errors.depositDate = msg.depositDateRequired;
  else if (
    depositDate !== originalDate &&
    (depositDate < istDay(windowDays) || depositDate > istDay())
  )
    errors.depositDate = msg.depositDateRange(windowDays);
  if ((utr.trim() || (mode && mode !== "cash")) && !/^[A-Z0-9]{6,22}$/.test(utr.trim()))
    errors.utr = msg.utrInvalid;
  if (!/^[A-Za-z ]{1,55}$/.test(branchName.trim())) errors.branchName = msg.branchRequired;
  if (!/^[A-Za-z0-9]{1,15}$/.test(branchCode.trim())) errors.branchCode = msg.branchCodeRequired;
  if (!validRemarks(remarks)) errors.remarks = msg.remarksRequired;
  return errors;
}

export function prepareRequest(
  draft: Draft,
  account: Account | undefined,
  limits: Limits,
  language: Language = "en",
): { errors: Feedback; body?: never } | { body: RequestBody; errors?: never } {
  const msg = creditMessages[language];
  const { accountId, mode, depositDate, remarks, branchName, branchCode, utr } = draft;
  const errors = depositErrors(draft, limits.depositDateWindowDays, language);
  const [rupees, fraction = ""] = draft.amount.trim().split(".");
  const amount = Number(rupees) * 100 + Number(fraction.padEnd(2, "0"));
  if (!account) errors.accountId = msg.accountRequired;
  if (!account || !mode || !account.modes.includes(mode)) errors.mode = msg.modeRequired;
  if (!/^\d+(\.\d{1,2})?$/.test(draft.amount.trim())) errors.amount = msg.amountInvalid;
  else if (!Number.isSafeInteger(amount) || amount < limits.minAmount || amount > limits.maxAmount)
    errors.amount = msg.amountRange(amountLabel(limits.minAmount), amountLabel(limits.maxAmount));
  if (Object.keys(errors).length || !mode) return { errors };

  const fields = {
    accountId,
    amount,
    depositDate,
    branchName: branchName.trim(),
    branchCode: branchCode.trim(),
    remarks: remarks.trim(),
  };
  return {
    body:
      mode === "cash"
        ? { ...fields, mode, utr: utr.trim() || undefined }
        : { ...fields, mode, utr: utr.trim() },
  };
}

export function submitFeedback(error: unknown, language: Language = "en"): Feedback {
  const mapped = extractFieldErrors<keyof Feedback>(error, { slipId: "slip", file: "slip" });
  if (mapped) return mapped;
  const msg = creditMessages[language];
  const code = (error as { data?: { code?: string } } | undefined)?.data?.code;
  switch (code) {
    case "DUPLICATE_UTR":
      return { utr: msg.duplicateUtr };
    case "FILE_TOO_LARGE":
    case "PAYLOAD_TOO_LARGE":
      return { slip: msg.slipSize };
    case "UNSUPPORTED_FILE":
      return { slip: msg.slipType };
    case "INVALID_SLIP":
      return { slip: msg.invalidSlip };
    default:
      return {};
  }
}

export function supportHref(reference: string) {
  if (!/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,119}$/.test(reference)) return undefined;
  return `/support?${new URLSearchParams({ reference, service: "credit" })}`;
}
