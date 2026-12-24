import { http, HttpResponse } from "msw";
import type {
  ConfirmPgImpsBeneficiaryApiArg,
  ConfirmPgImpsBeneficiaryApiResponse,
  CreatePgCreditRequestApiArg,
  CreatePgCreditRequestApiResponse,
  CreatePgImpsTransferApiArg,
  CreatePgInterTransferApiArg,
  CreatePgInterTransferApiResponse,
  CreatePgIntraTransferApiArg,
  CreatePgTopUpApiArg,
  DeactivatePgImpsBeneficiaryApiArg,
  GetPgImpsTransferApiResponse,
  GetPgReportApiResponse,
  GetPgTopUpApiResponse,
  GetPgTransferConfigApiResponse,
  ListPgCreditAccountsApiResponse,
  LookupPgImpsSenderApiArg,
  LookupPgImpsSenderApiResponse,
  QuotePgImpsTransferApiArg,
  QuotePgIntraTransferApiArg,
  RegisterPgImpsSenderApiArg,
  SearchPgInterAgentApiResponse,
  SendPgImpsOtpApiArg,
  VerifyPgImpsBeneficiaryApiArg,
  VerifyPgImpsBeneficiaryApiResponse,
  VerifyPgImpsOtpApiArg,
} from "./generated-api";
import { mockOutcomeMessage } from "./mock-messages";

type Sender = Extract<LookupPgImpsSenderApiResponse, { status: "found" }>;
type SenderKey = LookupPgImpsSenderApiArg["body"];
type Otp = SendPgImpsOtpApiArg["body"];
type Intent = Omit<CreatePgImpsTransferApiArg["body"], "tpin" | "otpRef">;
const senderKey = ({ service, mobile }: SenderKey) => `${service}:${mobile}`;
const now = () => new Date().toISOString();
const later = (ms: number) => new Date(Date.now() + ms).toISOString();
const intentKey = ({ amount, expectedCharges, isMerchantOtp, nickname, beneficiaryId }: Intent) =>
  JSON.stringify([amount, expectedCharges, isMerchantOtp, nickname, beneficiaryId]);
const config: GetPgTransferConfigApiResponse = {
  imps: {
    minAmount: 10_000,
    maxAmount: 500_000,
    dailyLimit: 2_500_000,
    pennyDropFee: 200,
    feeBasisPoints: 100,
    gstBasisPoints: 1800,
  },
  intra: { minAmount: 1, maxAmount: 999_999_999, fixedBasisPoints: 20 },
  inter: { minAmount: 100, maxAmount: 999_999_900, step: 100 },
  topUp: { minAmount: 20_000, maxAmount: 500_000, step: 10_000, sessionValiditySeconds: 180 },
};
const creditAccounts: ListPgCreditAccountsApiResponse = {
  accounts: [
    {
      id: "00000000-0000-4000-8000-000000000042",
      bankName: "Fictional Bank",
      accountLast4: "0042",
      ifsc: "FICT0000001",
      modes: ["neft", "imps", "cash"],
    },
  ],
  limits: { minAmount: 100, maxAmount: 100_000_000, depositDateWindowDays: 365 },
};
const notices = {
  registered: "Registration complete.",
  otpSent: "OTP sent.",
  otpVerified: "OTP verified.",
  verified: "Bank account verified.",
  added: "Beneficiary added.",
  removed: "Beneficiary removed.",
  amount: "Enter an amount within the available limits.",
  balance: "The PG wallet balance is too low.",
  recipient: "Choose an eligible agent.",
  otp: "Enter the correct OTP.",
};
const ist = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Asia/Kolkata",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

export function pgTransferMocks(
  url: (path: string) => string,
  guard: (write?: boolean) => Response | null,
  verifyTpin: (tpin?: string) => Response | null,
  problem: (status: number, code: string, attemptsLeft?: number, extra?: object) => Response,
  existingBalance: () => number,
  mockOrigin: () => string,
  banks: Record<string, string>,
  storage?: Storage,
) {
  const storageKey = `rd-pg-funding:${url("")}`;
  const initial = JSON.parse(storage?.getItem(storageKey) ?? "{}") as {
    walletDelta?: number;
    topUps?: [string, GetPgTopUpApiResponse][];
  };
  let walletDelta = initial.walletDelta ?? 0;
  const topUps = new Map(initial.topUps ?? []);
  const save = () =>
    storage?.setItem(storageKey, JSON.stringify({ walletDelta, topUps: [...topUps] }));
  const adjust = (amount: number) => {
    walletDelta += amount;
    save();
  };
  const balance = () => existingBalance() + walletDelta;
  const senders = new Map<string, Sender>();
  const requiresView = new Set<string>();
  const viewGrants = new Map<string, string>();
  const bank = Object.entries(banks)[0];
  if (bank) {
    for (const service of ["SENDER_TRANSFER", "VENDOR_TRANSFER"] as const) {
      for (const mobile of ["9000000072", "9000000073"]) {
        const key = senderKey({ mobile, service });
        if (mobile.endsWith("73")) requiresView.add(key);
        senders.set(key, {
          status: "found",
          mobile,
          name: "Ravi Fictional",
          profile: {
            firstName: "Ravi",
            lastName: "Fictional",
            dob: "1988-03-01",
            gender: "male",
            pincode: "560001",
            stateName: "Karnataka",
            district: "Fictional East",
            city: "Cedar",
            address1: "12 Fictional Street",
            documentType: "aadhaar",
            idLast4: "0042",
          },
          remainingDailyLimit: config.imps.dailyLimit,
          dailyLimit: config.imps.dailyLimit,
          beneficiaries: [
            {
              id: crypto.randomUUID(),
              bankName: bank[1],
              ifsc: bank[0],
              accountNumber: "1234567892",
              nickname: "Primary beneficiary",
              holderName: "RAVI FICTIONAL",
              status: "active",
            },
          ],
        });
      }
    }
  }
  const checks = new Map<
    string,
    VerifyPgImpsBeneficiaryApiResponse & {
      scope: string;
      beneficiary?: ConfirmPgImpsBeneficiaryApiResponse;
    }
  >();
  const challenges = new Map<
    string,
    { input: Otp; expiresAt: string; attempts: number; verified: boolean; used: boolean }
  >();
  const imps = new Map<string, GetPgImpsTransferApiResponse>();
  const inter = new Map<string, CreatePgInterTransferApiResponse>();
  const slips = new Set<string>();
  const credits = new Map<string, CreatePgCreditRequestApiResponse>();
  const requester = {
    id: "00000000-0000-4000-8000-000000000071",
    name: "Sample Sub-agent",
    mobile: "9000000071",
    zone: "MH",
  };
  const mapped: SearchPgInterAgentApiResponse = {
    ...requester,
    relationship: "sub_agent",
    balance: 25_000,
  };
  const saved = new Map<string, { input: string; response: object }>();
  type ReportRow = {
    id: string;
    at: string;
    cells: string[];
    action?: NonNullable<GetPgReportApiResponse["actions"]>[number]["actions"][number];
  };
  const entries = new Map<string, { headers: string[]; rows: ReportRow[] }>();
  const field = (code: string, name: string, message: string) =>
    problem(422, code, undefined, { fieldErrors: { [name]: message } });
  const rupees = (amount: number) => (amount / 100).toFixed(2);
  const record = (report: string, headers: string[], row: ReportRow) => {
    const current = entries.get(report) ?? { headers, rows: [] };
    current.rows.unshift(row);
    entries.set(report, current);
  };
  const ledger = (id: string, amount: number) =>
    record("ledger", ["Reference", "Direction", "Amount (INR)"], {
      id,
      at: now(),
      cells: [id, amount < 0 ? "Debit" : "Credit", rupees(Math.abs(amount))],
    });
  const amountError = () => field("AMOUNT_OUT_OF_RANGE", "amount", notices.amount);
  const lowBalance = () => field("INSUFFICIENT_BALANCE", "amount", notices.balance);
  const amountValid = (
    value: number,
    bounds: { minAmount: number; maxAmount: number; step?: number },
  ) =>
    Number.isSafeInteger(value) &&
    value >= bounds.minAmount &&
    value <= bounds.maxAmount &&
    value % (bounds.step ?? 1) === 0;
  const pgFees = (fee: number) => {
    const gst = Math.round((fee * config.imps.gstBasisPoints) / 10_000);
    return { fee, gst, totalCharges: fee + gst };
  };
  const currentTopUp = (id: string) => {
    const prior = topUps.get(id);
    if (!prior) return undefined;
    if (prior.status !== "pending") return prior;
    const expired = prior.expiresAt <= now();
    const status = expired ? "expired" : "success";
    const result: GetPgTopUpApiResponse = {
      ...prior,
      status,
      redirectUrl: null,
      completedAt: now(),
      message: mockOutcomeMessage("pg", status),
    };
    topUps.set(id, result);
    if (!expired) {
      adjust(prior.amount);
      ledger(id, prior.amount);
    }
    save();
    return result;
  };
  const lookup = (input: SenderKey): LookupPgImpsSenderApiResponse => {
    const key = senderKey(input);
    if (requiresView.has(key) && (viewGrants.get(key) ?? "") <= now())
      return { status: "otp_required" };
    return senders.get(key) ?? { status: "registration_required" };
  };
  const read = <T>(path: string, run: (request: Request, id: string) => T | Response) =>
    http.get(url("/portal/pg/v1" + path), ({ request, params }) => {
      const denied = guard();
      if (denied) return denied;
      const result = run(request, String(params.id ?? ""));
      return result instanceof Response ? result : HttpResponse.json(result as object);
    });
  const body = <B, R>(
    path: string,
    run: (input: B) => R | Response,
    method: "post" | "put" = "post",
  ) =>
    http[method](url("/portal/pg/v1" + path), async ({ request }) => {
      const denied = guard(true);
      if (denied) return denied;
      const result = run((await request.json()) as B);
      return result instanceof Response ? result : HttpResponse.json(result as object);
    });
  const money = <B extends { tpin: string }, R extends object>(
    path: string,
    run: (input: B) => R | Response,
    replay: (result: R) => R = (result) => result,
  ) =>
    http.post(url("/portal/pg/v1" + path), async ({ request }) => {
      const denied = guard(true);
      if (denied) return denied;
      const input = (await request.json()) as B;
      const invalid = verifyTpin(input.tpin);
      if (invalid) return invalid;
      const key = request.headers.get("idempotency-key");
      if (!key) return problem(422, "VALIDATION_ERROR");
      const hash = path + JSON.stringify({ ...input, tpin: undefined });
      const existing = saved.get(key);
      if (existing)
        return existing.input === hash
          ? HttpResponse.json(replay(existing.response as R), { status: 200 })
          : problem(409, "IDEMPOTENCY_CONFLICT");
      const result = run(input);
      if (result instanceof Response) return result;
      saved.set(key, { input: hash, response: result });
      return HttpResponse.json(result, { status: 201 });
    });

  function impsQuote(input: QuotePgImpsTransferApiArg["body"]) {
    const savedSender = senders.get(senderKey(input));
    const beneficiary = savedSender?.beneficiaries.find(
      (item) => item.id === input.beneficiaryId && item.status === "active",
    );
    if (!savedSender || !beneficiary) return problem(404, "BENEFICIARY_NOT_FOUND");
    if (!amountValid(input.amount, config.imps) || input.amount > savedSender.remainingDailyLimit)
      return amountError();
    const fees = pgFees(Math.round((input.amount * config.imps.feeBasisPoints) / 10_000));
    const debitAmount = input.amount + fees.totalCharges;
    if (debitAmount > balance()) return lowBalance();
    return {
      ...fees,
      amount: input.amount,
      debitAmount,
      remainingDailyLimit: savedSender.remainingDailyLimit,
    };
  }
  function intraQuote(input: QuotePgIntraTransferApiArg["body"]) {
    if (input.recipientId !== requester.id)
      return field("PG_RECIPIENT_INVALID", "recipientId", notices.recipient);
    if (!amountValid(input.amount, config.intra)) return amountError();
    const fixedBasisPoints = config.intra.fixedBasisPoints;
    const fixedCharge = Math.round((input.amount * fixedBasisPoints) / 10_000);
    const customCharge = Math.round((input.amount * input.customBasisPoints) / 10_000);
    const finalAmount = input.amount - fixedCharge - customCharge;
    if (input.customBasisPoints < 0 || input.customBasisPoints > 10000 || finalAmount <= 0)
      return field(
        "PG_CUSTOM_CHARGE_INVALID",
        "customBasisPoints",
        "Enter a charge that leaves a positive amount.",
      );
    if (finalAmount > balance()) return lowBalance();
    return {
      recipientId: input.recipientId,
      amount: input.amount,
      customBasisPoints: input.customBasisPoints,
      fixedBasisPoints,
      fixedCharge,
      customCharge,
      finalAmount,
      balance: balance(),
    };
  }

  const handlers = [
    read("/transfer-config", () => config),
    read("/imps/banks", () => ({
      items: Object.entries(banks).map(([ifsc, bankName]) => ({ ifsc, bankName })),
    })),
    body<SenderKey, LookupPgImpsSenderApiResponse>("/imps/senders/lookup", lookup),
    body<{ pincode: string }, object>("/imps/pincode", ({ pincode }) => {
      if (pincode === "560001")
        return {
          pincode,
          state: "Karnataka",
          district: "Fictional East",
          tehsils: ["Cedar", "Juniper"],
        };
      if (pincode === "110001")
        return {
          pincode,
          state: "Delhi",
          district: "Fictional Central",
          tehsils: ["Example Centre"],
        };
      return field("PG_PINCODE_NOT_FOUND", "pincode", "Enter a postal code in the directory.");
    }),
    body<RegisterPgImpsSenderApiArg["body"], object>("/imps/senders", (input) => {
      const { mobile, service, idNumber, ...profile } = input;
      const key = senderKey({ mobile, service });
      if (!senders.has(key))
        senders.set(key, {
          status: "found",
          name: profile.firstName + " " + profile.lastName,
          mobile,
          profile: { ...profile, idLast4: idNumber.slice(-4) },
          remainingDailyLimit: config.imps.dailyLimit,
          dailyLimit: config.imps.dailyLimit,
          beneficiaries: [],
        });
      return { ...senders.get(key), message: notices.registered };
    }),
    body<Otp, object>("/imps/otp", (input) => {
      if (!senders.has(senderKey(input))) return problem(404, "SENDER_NOT_FOUND");
      if (input.purpose === "transfer") {
        const quote = impsQuote(input);
        if (quote instanceof Response) return quote;
        if (quote.totalCharges !== input.expectedCharges) return problem(422, "QUOTE_INVALID");
      }
      const otpRef = crypto.randomUUID();
      const expiresAt = later(300_000);
      challenges.set(otpRef, { input, expiresAt, attempts: 0, verified: false, used: false });
      return { otpRef, expiresAt, resendAvailableAt: later(30_000), message: notices.otpSent };
    }),
    body<VerifyPgImpsOtpApiArg["body"], object>("/imps/otp/verify", (input) => {
      const challenge = challenges.get(input.otpRef);
      if (
        !challenge ||
        challenge.expiresAt <= now() ||
        challenge.used ||
        senderKey(challenge.input) !== senderKey(input)
      )
        return problem(409, "PG_OTP_EXPIRED");
      if (challenge.attempts >= 3) return problem(429, "PG_OTP_LIMIT");
      if (
        input.otp !==
        (challenge.input.purpose === "transfer" && challenge.input.isMerchantOtp
          ? "654321"
          : "123456")
      ) {
        challenge.attempts += 1;
        return field("OTP_INVALID", "otp", notices.otp);
      }
      challenge.verified = true;
      if (challenge.input.purpose === "view") viewGrants.set(senderKey(input), challenge.expiresAt);
      return {
        otpRef: input.otpRef,
        purpose: challenge.input.purpose,
        message: notices.otpVerified,
      };
    }),
    body<SenderKey, object>("/imps/penny-drop/quote", (input) =>
      senders.has(senderKey(input))
        ? pgFees(config.imps.pennyDropFee)
        : problem(404, "SENDER_NOT_FOUND"),
    ),
    money<VerifyPgImpsBeneficiaryApiArg["body"], VerifyPgImpsBeneficiaryApiResponse>(
      "/imps/penny-drop",
      (input) => {
        const { bankName, ifsc, accountNumber, nickname, expectedCharges } = input;
        const scope = senderKey(input);
        if (!senders.has(scope)) return problem(404, "SENDER_NOT_FOUND");
        if (bankName !== banks[ifsc])
          return field("BANK_IFSC_MISMATCH", "ifsc", "Choose the IFSC for this bank.");
        if (accountNumber.endsWith("00"))
          return field(
            "PG_PENNY_DROP_FAILED",
            "accountNumber",
            "The bank could not verify the account.",
          );
        const fees = pgFees(config.imps.pennyDropFee);
        if (fees.totalCharges !== expectedCharges) return problem(422, "QUOTE_INVALID");
        if (fees.totalCharges > balance()) return lowBalance();
        const verificationId = crypto.randomUUID();
        const check = {
          bankName,
          ifsc,
          accountNumber,
          nickname,
          verificationId,
          holderName: "RAVI FICTIONAL",
          expiresAt: later(300_000),
          ...fees,
          message: notices.verified,
        };
        checks.set(verificationId, { ...check, scope });
        adjust(-fees.totalCharges);
        ledger(verificationId, -fees.totalCharges);
        return check;
      },
    ),
    body<ConfirmPgImpsBeneficiaryApiArg["body"], object>("/imps/beneficiaries", (input) => {
      const check = checks.get(input.verificationId);
      if (!check || check.scope !== senderKey(input) || check.expiresAt <= now())
        return problem(409, "PG_VERIFICATION_EXPIRED");
      if (!check.beneficiary) {
        const { bankName, ifsc, accountNumber, nickname, holderName } = check;
        check.beneficiary = {
          id: crypto.randomUUID(),
          bankName,
          ifsc,
          accountNumber,
          nickname,
          holderName,
          status: "active",
          message: notices.added,
        };
        senders.get(check.scope)!.beneficiaries.push(check.beneficiary);
      }
      return check.beneficiary;
    }),
    body<DeactivatePgImpsBeneficiaryApiArg["body"], object>(
      "/imps/beneficiaries/status",
      (input) => {
        const active = senders
          .get(senderKey(input))
          ?.beneficiaries.find(({ id }) => id === input.beneficiaryId);
        if (!active) return problem(404, "BENEFICIARY_NOT_FOUND");
        active.status = "inactive";
        return { ...active, message: notices.removed };
      },
      "put",
    ),
    body<QuotePgImpsTransferApiArg["body"], object>("/imps/quote", impsQuote),
    money<CreatePgImpsTransferApiArg["body"], GetPgImpsTransferApiResponse>(
      "/imps/transfers",
      (input) => {
        const quote = impsQuote(input);
        if (quote instanceof Response) return quote;
        if (quote.totalCharges !== input.expectedCharges) return problem(422, "QUOTE_INVALID");
        const grant = challenges.get(input.otpRef);
        if (
          !grant ||
          !grant.verified ||
          grant.used ||
          grant.expiresAt <= now() ||
          grant.input.purpose !== "transfer" ||
          senderKey(grant.input) !== senderKey(input) ||
          intentKey(grant.input) !== intentKey(input)
        )
          return field("PG_OTP_REQUIRED", "otpRef", "Verify the OTP for this transfer.");
        grant.used = true;
        const customer = senders.get(senderKey(input))!;
        const beneficiary = customer.beneficiaries.find(({ id }) => id === input.beneficiaryId)!;
        const id = crypto.randomUUID();
        const failed = beneficiary.accountNumber.endsWith("01");
        const { service, mobile, nickname } = input;
        const status = failed ? "failed" : "success";
        const receipt: GetPgImpsTransferApiResponse = {
          ...quote,
          id,
          service,
          mobile,
          nickname,
          beneficiary: { ...beneficiary },
          status,
          reason: failed ? "PARTNER_DECLINED" : null,
          createdAt: now(),
          message: mockOutcomeMessage("pg", status),
        };
        imps.set(id, receipt);
        if (!failed) {
          customer.remainingDailyLimit -= receipt.amount;
          adjust(-receipt.debitAmount);
          ledger(id, -receipt.debitAmount);
          record(
            "dmp",
            ["Transfer ID", "Service", "Sender mobile", "Account number", "Amount (INR)"],
            {
              id,
              at: receipt.createdAt,
              cells: [id, service, mobile, beneficiary.accountNumber, rupees(receipt.amount)],
              action: { name: "invoice", label: "Invoice", reference: id },
            },
          );
        }
        return receipt;
      },
    ),
    read("/imps/transfers", (request) => {
      const service = new URL(request.url).searchParams.get("service");
      return {
        items: [...imps.values()]
          .filter((item) => item.service === service && item.status === "success")
          .reverse()
          .slice(0, 5),
      };
    }),
    read(
      "/imps/transfers/:id",
      (_request, id) => imps.get(id) ?? problem(404, "TRANSACTION_NOT_FOUND"),
    ),
    body<{ mobile: string }, object>("/intra-ft/recipient", ({ mobile }) =>
      mobile === requester.mobile
        ? requester
        : field("PG_RECIPIENT_INVALID", "mobile", notices.recipient),
    ),
    body<QuotePgIntraTransferApiArg["body"], object>("/intra-ft/quote", intraQuote),
    money<CreatePgIntraTransferApiArg["body"], object>("/intra-ft/transfers", (input) => {
      const quote = intraQuote(input);
      if (quote instanceof Response) return quote;
      if (quote.finalAmount !== input.expectedFinalAmount) return problem(422, "QUOTE_INVALID");
      const id = crypto.randomUUID();
      adjust(-quote.finalAmount);
      ledger(id, -quote.finalAmount);
      record("intra-ft", ["Transfer ID", "Transferred (INR)"], {
        id,
        at: now(),
        cells: [id, rupees(quote.finalAmount)],
      });
      return {
        ...quote,
        id,
        recipient: requester,
        status: "success",
        createdAt: now(),
        message: mockOutcomeMessage("pg", "success"),
      };
    }),
    read("/inter-ft/agents", () => ({ items: [mapped] })),
    body<{ mobile: string }, object>("/inter-ft/agents/search", ({ mobile }) =>
      mobile === mapped.mobile
        ? mapped
        : field("PG_RECIPIENT_INVALID", "mobile", notices.recipient),
    ),
    money<CreatePgInterTransferApiArg["body"], CreatePgInterTransferApiResponse>(
      "/inter-ft/transfers",
      (input) => {
        const { counterpartyId, amount, mode, originalTransferId } = input;
        if (counterpartyId !== mapped.id)
          return field("PG_RECIPIENT_INVALID", "counterpartyId", notices.recipient);
        if (!amountValid(amount, config.inter)) return amountError();
        const original = originalTransferId ? inter.get(originalTransferId) : undefined;
        if (mode === "pull" && original?.mode !== "push")
          return field(
            "PG_ORIGINAL_TRANSFER_INVALID",
            "originalTransferId",
            "Choose the original push transfer.",
          );
        if (mode === "pull" && amount > (original?.remaining ?? 0)) return amountError();
        if (amount > (mode === "push" ? balance() : mapped.balance)) return lowBalance();
        if (mode === "pull" && original) {
          original.remaining = (original.remaining ?? 0) - amount;
          const row = entries.get("inter-ft")?.rows.find(({ id }) => id === original.id);
          if (row) {
            row.cells[7] = rupees(original.remaining);
            if (original.remaining === 0) delete row.action;
            else if (row.action?.context) row.action.context.remainingPaise = original.remaining;
          }
        }
        const delta = mode === "push" ? -amount : amount;
        const id = crypto.randomUUID();
        adjust(delta);
        mapped.balance -= delta;
        ledger(id, delta);
        const result: CreatePgInterTransferApiResponse = {
          id,
          amount,
          mode,
          originalTransferId: originalTransferId ?? null,
          remaining: mode === "push" ? amount : mode === "pull" ? (original?.remaining ?? 0) : null,
          counterparty: requester,
          status: "success",
          createdAt: now(),
          message: mockOutcomeMessage("pg", "success"),
        };
        inter.set(id, result);
        record(
          "inter-ft",
          [
            "Transfer ID",
            "Completed at (UTC)",
            "Mode",
            "Direction",
            "Amount (INR)",
            "Counterparty",
            "Counterparty ID",
            "Available to pull (INR)",
            "Original transfer ID",
          ],
          {
            id,
            at: now(),
            cells: [
              id,
              result.createdAt,
              mode,
              mode === "push" ? "Debit" : "Credit",
              rupees(amount),
              mapped.name,
              mapped.id,
              mode === "push" ? rupees(amount) : "",
              originalTransferId ?? "",
            ],
            ...(mode === "push" && {
              action: {
                name: "pull",
                label: "Pull funds",
                reference: id,
                context: { counterpartyId: mapped.id, remainingPaise: amount },
              },
            }),
          },
        );
        return result;
      },
    ),
    money<CreatePgTopUpApiArg["body"], GetPgTopUpApiResponse>(
      "/add-funds/sessions",
      ({ amount }) => {
        if (!amountValid(amount, config.topUp)) return amountError();
        const id = crypto.randomUUID();
        const result: GetPgTopUpApiResponse = {
          id,
          amount,
          status: "pending",
          redirectUrl: `${mockOrigin()}/pg/return?topUpId=${id}`,
          expiresAt: later(config.topUp.sessionValiditySeconds * 1000),
          createdAt: now(),
          completedAt: null,
          message: mockOutcomeMessage("pg", "pending"),
        };
        topUps.set(id, result);
        save();
        return result;
      },
      (session) => topUps.get(session.id) ?? session,
    ),
    read(
      "/add-funds/sessions/:id",
      (_request, id) => currentTopUp(id) ?? problem(404, "PG_PAYMENT_NOT_FOUND"),
    ),
    read("/credit/accounts", () => creditAccounts),
    http.post(url("/portal/pg/v1/credit/slips"), async ({ request }) => {
      const denied = guard(true);
      if (denied) return denied;
      if (!["image/jpeg", "image/png"].includes(request.headers.get("content-type") ?? ""))
        return field("PG_CREDIT_UNSUPPORTED_FILE", "slipId", "Choose a valid PNG or JPEG file.");
      if (!(await request.arrayBuffer()).byteLength)
        return field("VALIDATION_ERROR", "slipId", "Choose a valid PNG or JPEG file.");
      const slipId = crypto.randomUUID();
      slips.add(slipId);
      return HttpResponse.json({ slipId }, { status: 201 });
    }),
    money<CreatePgCreditRequestApiArg["body"], CreatePgCreditRequestApiResponse>(
      "/credit/requests",
      (input) => {
        const account = creditAccounts.accounts.find(({ id }) => id === input.accountId);
        if (!account?.modes.includes(input.mode))
          return field("VALIDATION_ERROR", "accountId", "Choose an account and payment mode.");
        if (!amountValid(input.amount, creditAccounts.limits)) return amountError();
        if (!slips.has(input.slipId))
          return field("VALIDATION_ERROR", "slipId", "Upload a slip to continue.");
        const utr = input.utr?.toUpperCase() ?? null;
        if (utr && [...credits.values()].some((previous) => previous.utr === utr))
          return field("DUPLICATE_UTR", "utr", "Enter an unused transaction reference.");
        const selectedDay = ist.format(new Date());
        const minDay = ist.format(
          new Date(Date.now() - creditAccounts.limits.depositDateWindowDays * 86_400_000),
        );
        if (input.depositDate < minDay || input.depositDate > selectedDay)
          return field(
            "VALIDATION_ERROR",
            "depositDate",
            "Choose a deposit date inside the available window.",
          );
        const id = crypto.randomUUID();
        const { bankName, accountLast4 } = account;
        const { amount, mode, depositDate, branchName, branchCode, remarks, slipId } = input;
        slips.delete(slipId);
        const credit: CreatePgCreditRequestApiResponse = {
          id,
          account: { bankName, accountLast4 },
          amount,
          mode,
          depositDate,
          branch: branchName,
          branchName,
          branchCode,
          remarks,
          slipId,
          hasSlip: true,
          utr,
          utrLast4: utr?.slice(-4) ?? null,
          state: "pending",
          reason: null,
          createdAt: now(),
          updatedAt: now(),
          decidedAt: null,
          message: mockOutcomeMessage("credit", "pending"),
        };
        credits.set(id, credit);
        return credit;
      },
    ),
    read(
      "/credit/requests/:id",
      (_request, id) => credits.get(id) ?? problem(404, "CREDIT_REQUEST_NOT_FOUND"),
    ),
  ];
  return {
    handlers,
    balance,
    report(reportId: string, from: string, to: string, searchField: string, search: string) {
      const report = entries.get(reportId);
      if (!report) return undefined;
      const rows = report.rows.filter(({ at, cells }) => {
        const day = ist.format(new Date(at));
        const index = searchField === "service" ? 1 : searchField === "mobile" ? 2 : 0;
        return (
          day >= from &&
          day <= to &&
          (!search || cells[index]?.toLowerCase() === search.toLowerCase())
        );
      });
      return {
        headers: report.headers,
        data: rows.map((row) => row.cells),
        actions: new Map(
          rows.flatMap((row) => (row.action ? [[row.id, row.action] as const] : [])),
        ),
      };
    },
  };
}
