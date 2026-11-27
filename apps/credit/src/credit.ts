import type {
  CreateCreditRequestApiArg,
  GetCreditAccountsApiResponse,
  GetCreditRequestApiResponse,
} from "@rd/api-client";
import { isInlineApiError } from "@rd/platform";
import { formatInr } from "@rd/ui";

export type CreditRequest = GetCreditRequestApiResponse;
export type Account = GetCreditAccountsApiResponse["accounts"][number];
export type Limits = GetCreditAccountsApiResponse["limits"];
type RequestBody = CreateCreditRequestApiArg["body"];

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

export function validDate(value: string) {
  const time = Date.parse(value);
  return /^\d{4}-\d{2}-\d{2}$/.test(value) && Number.isFinite(time) && dateKey(time) === value;
}

export type Draft = {
  accountId: string;
  mode: Account["modes"][number] | "";
  amount: string;
  depositDate: string;
  utr: string;
  branch: string;
  remarks: string;
};
export type Feedback = Partial<Record<keyof Draft | "slip", string>>;

export const emptyDraft = (): Draft => ({
  accountId: "",
  mode: "",
  amount: "",
  depositDate: "",
  utr: "",
  branch: "",
  remarks: "",
});

export const slipTypes = ["image/png", "image/jpeg", "application/pdf"];
const slipTypeError = "Choose a PNG, JPEG or PDF file.";
const slipSizeError = "Choose a slip no larger than 1 MB.";

export function checkSlip(file: File) {
  if (!slipTypes.includes(file.type) || !file.size) return slipTypeError;
  if (file.size > 1_048_576) return slipSizeError;
}

export function prepareRequest(
  draft: Draft,
  account: Account | undefined,
  limits: Limits,
): { errors: Feedback; body?: never } | { body: RequestBody; errors?: never } {
  const { accountId, mode, depositDate, remarks, branch, utr } = draft;
  const errors: Feedback = {};
  const [rupees, fraction = ""] = draft.amount.trim().split(".");
  const amount = Number(rupees) * 100 + Number(fraction.padEnd(2, "0"));

  if (!account) errors.accountId = "Choose a company account.";
  if (!account || !mode || !account.modes.includes(mode)) errors.mode = "Choose a payment mode.";
  if (!/^\d+(\.\d{1,2})?$/.test(draft.amount.trim())) {
    errors.amount = "Enter an amount in rupees with up to two decimal places.";
  } else if (
    !Number.isSafeInteger(amount) ||
    amount < limits.minAmount ||
    amount > limits.maxAmount
  ) {
    errors.amount = `Enter an amount from ${amountLabel(limits.minAmount)} to ${amountLabel(limits.maxAmount)}.`;
  }
  if (!validDate(depositDate)) errors.depositDate = "Enter the deposit date.";
  else if (depositDate < istDay(30) || depositDate > istDay())
    errors.depositDate = "Choose a deposit date from the last 30 days through today (IST).";

  if (mode && mode !== "cash" && !/^[A-Z0-9]{6,22}$/.test(utr.trim()))
    errors.utr = "Enter 6–22 letters or digits for the UTR or reference.";
  if (mode === "cash" && branch.length > 60) errors.branch = "Use up to 60 characters.";
  if (remarks.length > 140) errors.remarks = "Use up to 140 characters.";
  if (Object.keys(errors).length || !mode) return { errors };

  const fields = { accountId, amount, depositDate, remarks: remarks.trim() || undefined };
  return {
    body:
      mode === "cash"
        ? { ...fields, mode, branch: branch.trim() || undefined }
        : { ...fields, mode, utr: utr.trim() },
  };
}

export function submitFeedback(error: unknown): Feedback {
  const { data, status } =
    (error as { data?: { code?: string; detail?: string }; status?: unknown } | null) ?? {};
  const fieldCode = data?.code === "UNSUPPORTED_FILE" || data?.code === "VALIDATION_ERROR";
  if (
    !isInlineApiError(error) &&
    !(fieldCode && typeof status === "number" && status >= 400 && status < 500)
  )
    return {};
  switch (data?.code) {
    case "DUPLICATE_UTR":
      return { utr: "This UTR or reference has already been used for this account." };
    case "FILE_TOO_LARGE":
    case "PAYLOAD_TOO_LARGE":
      return { slip: slipSizeError };
    case "UNSUPPORTED_FILE":
      return { slip: slipTypeError };
    case "INVALID_SLIP":
      return { slip: "Remove the slip and select it again before retrying." };
    case "VALIDATION_ERROR":
      switch (data.detail) {
        case "Amount is outside credit request limits":
          return { amount: "The amount is outside the current request limits." };
        case "Deposit date must be within the last 30 days in IST":
          return {
            depositDate: "Choose a deposit date from the last 30 days through today (IST).",
          };
        case "Account or payment mode unavailable":
          return {
            accountId:
              "This account or payment mode is unavailable. Choose another account or mode.",
          };
        default:
          return {};
      }
    default:
      return {};
  }
}

export function supportHref(reference: string) {
  if (!/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,119}$/.test(reference)) return undefined;
  return `/support?${new URLSearchParams({ reference, service: "credit" })}`;
}
