import { http, HttpResponse } from "msw";
import type {
  AddSettlementAccountApiArg,
  AddManualSettlementAccountApiArg,
  GetTransactionApiResponse,
  ListReportApiResponse,
  ListSettlementAccountsApiResponse,
  QuoteSettlementApiArg,
  QuoteSettlementApiResponse,
} from "./generated-api";

type Account = ListSettlementAccountsApiResponse["items"][number];
type Receipt = NonNullable<GetTransactionApiResponse["settlementReceipt"]>;
type Row = ListReportApiResponse["items"][number];
type Payout = Extract<QuoteSettlementApiArg["body"], { kind: "payout" }>;
type Problem = (status: number, error: string, attemptsLeft?: number, extra?: object) => Response;
const dayMs = 86_400_000;
const istDay = (time: number) => Math.floor((time + 330 * 60_000) / dayMs);
const timestamp = (time: number) => new Date(time).toISOString();
const limits = {
  minPaise: 10_000,
  impsMaxPaise: 50_000_000,
  neftMaxPaise: 100_000_000,
  dailyMaxPaise: 100_000_000,
  maxAccounts: 3,
  payoutWaitHours: 24,
} as const;
const banks = new Map([
  ["FICT0000001", { bank: "Fictional Bank", branch: "Main Branch" }],
  ["FICT0000002", { bank: "Fictional Bank", branch: "North Branch" }],
  ["DEMO0000001", { bank: "Demo Bank", branch: "Central Branch" }],
  ["EXAM0000001", { bank: "Example Bank", branch: "Central Branch" }],
]);

function makeAccount(
  accountNumber: string,
  ifsc: string,
  holderName: string,
  now = Date.now(),
): Account {
  return {
    id: crypto.randomUUID(),
    accountNumber,
    ifsc,
    holderName,
    bankName: banks.get(ifsc)!.bank,
    accountMasked: "XXXXXX" + accountNumber.slice(-4),
    status: "active",
    addedAt: timestamp(now),
    payoutAllowedAt: timestamp(now + dayMs),
    deletedAt: null,
  };
}

function quoteFor(body: QuoteSettlementApiArg["body"]): QuoteSettlementApiResponse {
  const amount = body.kind === "verify" ? 0 : body.amount;
  const fee =
    body.kind === "verify" || body.mode === "neft" ? 300 : amount <= 2_500_000 ? 600 : 1000;
  const gst = Math.round(fee * 0.18);
  return {
    quoteRef: crypto.randomUUID(),
    amount,
    fee,
    gst,
    total: amount + fee + gst,
    expiresAt: timestamp(Date.now() + 300_000),
  };
}

export function createSettlementMocks(problem: Problem) {
  const accounts = [
    {
      ...makeAccount("700012340001", "FICT0000001", "Fictional Agent", Date.now() - 2 * dayMs),
      id: "10000000-0000-4000-8000-000000000001",
    },
    {
      ...makeAccount("700012340002", "DEMO0000001", "Fictional Agent"),
      id: "10000000-0000-4000-8000-000000000002",
    },
  ];
  const quotes = new Map<string, { body: Payout; quote: QuoteSettlementApiResponse }>();
  const verifications = new Map<
    string,
    { accountNumber: string; ifsc: string; holderName: string; expiresAt: number }
  >();
  const slips = new Map<string, Account | null>();
  const challenges = new Map<
    string,
    {
      id: string;
      resendAt: number;
      expiresAt: number;
      sendsLeft: number;
      attemptsLeft: number;
    }
  >();
  const added = new Map<string, Account>();
  const directory = [...banks].map(([ifsc, { bank, branch }]) => ({
    bankId: ifsc.slice(0, 4),
    bank,
    branch,
    ifsc,
  }));
  const deletes = new Map<string, string>();
  const outcomes = new Map<
    string,
    { receipt: Receipt; final: GetTransactionApiResponse; at: number; reverseAt?: number }
  >();

  function latest(view: GetTransactionApiResponse) {
    const outcome = outcomes.get(view.id);
    if (!outcome || Date.now() < outcome.at) return view;
    if (outcome.reverseAt !== undefined && Date.now() >= outcome.reverseAt) {
      const reversedAt = timestamp(outcome.reverseAt);
      return {
        ...outcome.final,
        state: "reversed",
        reason: { code: "PARTNER_REVERSED" },
        updatedAt: reversedAt,
        reversedAt,
        settlementReceipt: undefined,
      } as const;
    }
    return outcome.final;
  }

  function dailyUsedPaise() {
    return [...outcomes.values()].reduce((total, outcome) => {
      const { receipt, final, at } = outcome;
      const state = Date.now() < at ? "pending" : latest(final).state;
      return receipt.kind === "payout" &&
        ["pending", "success"].includes(state) &&
        istDay(Date.parse(final.createdAt)) === istDay(Date.now())
        ? total + receipt.amount
        : total;
    }, 0);
  }

  function readyAccount(accountId: unknown) {
    const account = accounts.find(({ id }) => id === accountId);
    if (!account) return problem(404, "ACCOUNT_NOT_FOUND");
    if (
      account.status !== "active" ||
      !account.payoutAllowedAt ||
      Date.parse(account.payoutAllowedAt) > Date.now()
    )
      return problem(409, "ACCOUNT_NOT_READY", undefined, { availableAt: account.payoutAllowedAt });
    return account;
  }

  return {
    latest,
    reportRows(): Row[] {
      return [...outcomes.values()].map(({ receipt, final, at }) => {
        const { id, createdAt, completedAt, state, reason, partnerRef } = latest(final);
        return {
          id,
          service: "settlement",
          createdAt,
          completedAt: Date.now() < at ? null : completedAt,
          state: Date.now() < at ? "pending" : state,
          reasonCode: Date.now() < at ? null : (reason?.code ?? null),
          reference: Date.now() < at ? null : partnerRef,
          kind: receipt.kind,
          accountNumber: receipt.accountNumber,
          ifsc: receipt.ifsc,
          bankName: receipt.bankName,
          holderName: receipt.holderName || null,
          mode: receipt.mode,
          amount: receipt.amount,
          total: receipt.total,
          fee: receipt.fee,
          gst: receipt.gst,
          utr: Date.now() >= at && partnerRef ? (receipt.utr ?? partnerRef) : null,
        };
      });
    },
    create(view: GetTransactionApiResponse, details: Record<string, unknown>) {
      const bankRef = "SET-" + view.id.slice(0, 8).toUpperCase();
      let description: Omit<Receipt, "completedAt" | "bankRef">;
      let trigger: number;
      let limitExceeded = false;
      let verificationRef: string | undefined;
      if (details.kind === "verify") {
        const { accountNumber, ifsc } = (details.account ?? {}) as {
          accountNumber?: string;
          ifsc?: string;
        };
        if (
          !accountNumber ||
          !/^[A-Z0-9]{6,25}$/.test(accountNumber) ||
          !ifsc ||
          !/^[A-Z]{4}0[A-Z0-9]{6}$/.test(ifsc)
        )
          return problem(422, "VALIDATION_ERROR");
        const bank = banks.get(ifsc);
        if (!bank) return problem(404, "NOT_FOUND");
        const { amount, fee, gst, total } = quoteFor({ kind: "verify" });
        if (view.amount !== total) return problem(422, "QUOTE_INVALID");
        trigger = accountNumber.endsWith("0000") ? 13 : 0;
        const holderName = trigger ? "" : "Fictional Agent";
        if (!trigger) verificationRef = crypto.randomUUID();
        description = {
          kind: "verify",
          accountNumber,
          ifsc,
          bankName: bank.bank,
          holderName,
          amount,
          fee,
          gst,
          total,
        };
      } else if (details.kind === "payout") {
        const { quoteRef, mode, accountId } = details;
        const stored = typeof quoteRef === "string" ? quotes.get(quoteRef) : undefined;
        if (
          !stored ||
          stored.body.accountId !== accountId ||
          stored.body.mode !== mode ||
          stored.quote.total !== view.amount ||
          Date.parse(stored.quote.expiresAt) <= Date.now()
        )
          return problem(422, "QUOTE_INVALID");
        const account = readyAccount(accountId);
        if (account instanceof Response) return account;
        const { amount, fee, gst, total } = stored.quote;
        trigger = amount % 100;
        if (trigger === 17) return problem(503, "SERVICE_UNAVAILABLE");
        quotes.delete(stored.quote.quoteRef);
        limitExceeded = dailyUsedPaise() + amount > limits.dailyMaxPaise;
        const { accountNumber, ifsc, bankName, holderName } = account;
        description = {
          kind: "payout",
          accountId: account.id,
          accountNumber,
          ifsc,
          bankName,
          holderName,
          mode: stored.body.mode,
          amount,
          fee,
          gst,
          total,
          utr: "UTR-" + bankRef,
        };
      } else return problem(422, "VALIDATION_ERROR");

      const at = Date.now() + (!limitExceeded && [11, 12, 15, 16].includes(trigger) ? 1300 : 0);
      const completedAt = timestamp(at);
      const receipt: Receipt = { ...description, completedAt, bankRef };
      if (verificationRef) {
        receipt.verifiedName = description.holderName;
        receipt.verificationRef = verificationRef;
        verifications.set(verificationRef, {
          accountNumber: receipt.accountNumber,
          ifsc: receipt.ifsc,
          holderName: receipt.holderName,
          expiresAt: at + 30 * 60_000,
        });
      }
      const failed = limitExceeded || trigger === 12 || trigger === 13;
      const final: GetTransactionApiResponse = {
        ...view,
        completedAt,
        updatedAt: completedAt,
        ...(failed
          ? {
              state: "failed",
              reason: { code: limitExceeded ? "LIMIT_EXCEEDED" : "PARTNER_DECLINED" },
            }
          : { state: "success", partnerRef: bankRef, settlementReceipt: receipt }),
      };
      outcomes.set(view.id, {
        receipt,
        final,
        at,
        ...(!failed && trigger === 14 && { reverseAt: at + 1300 }),
      });
    },
    handlers(
      url: (path: string) => string,
      authorize: () => Response | null,
      verifyTpin: (value?: string) => Response | null,
      otpCode: string,
    ) {
      return [
        http.get(
          url("/portal/settlement/v1/accounts"),
          () =>
            authorize() ??
            HttpResponse.json({
              items: [...accounts].sort((a, b) =>
                a.status === b.status
                  ? (b.deletedAt ?? b.addedAt).localeCompare(a.deletedAt ?? a.addedAt)
                  : a.status === "active"
                    ? -1
                    : 1,
              ),
              limits: { ...limits, dailyUsedPaise: dailyUsedPaise() },
            } satisfies ListSettlementAccountsApiResponse),
        ),
        http.post(url("/portal/settlement/v1/accounts"), async ({ request }) => {
          const denied = authorize();
          if (denied) return denied;
          const { accountNumber, ifsc, verificationRef, holderName, sendOtp, otp } =
            (await request.json()) as AddSettlementAccountApiArg["body"];
          const verification = verifications.get(verificationRef);
          if (
            !verification ||
            verification.expiresAt <= Date.now() ||
            verification.accountNumber !== accountNumber ||
            verification.ifsc !== ifsc
          )
            return problem(422, "VERIFICATION_INVALID");
          if (!/^[A-Za-z0-9][A-Za-z0-9 ./]{0,79}$/.test(holderName ?? ""))
            return problem(422, "VALIDATION_ERROR", undefined, {
              fieldErrors: { holderName: "Enter the account holder name." },
            });
          const otpFlag =
            holderName.toLowerCase().replace(/[ ./]/g, "") ===
            verification.holderName.toLowerCase().replace(/[ ./]/g, "")
              ? 0
              : 1;
          const binding = `${verificationRef}:${holderName}`;
          const previous = added.get(binding);
          if (previous) return HttpResponse.json({ ...previous, otpFlag }, { status: 201 });
          const active = accounts.filter(
            ({ status }) => status === "active" || status === "pending",
          );
          if (active.some((item) => item.accountNumber === accountNumber && item.ifsc === ifsc))
            return problem(409, "ACCOUNT_EXISTS");
          if (active.length >= limits.maxAccounts) return problem(409, "ACCOUNT_LIMIT");
          if (otpFlag) {
            const mobileMasked = "******0001";
            const now = Date.now();
            const prior = challenges.get(binding);
            if (otp) {
              if (!prior || prior.id !== otp.challengeId || prior.expiresAt <= now)
                return problem(422, "OTP_EXPIRED");
              if (!prior.attemptsLeft) return problem(429, "OTP_LIMIT_REACHED");
              if (otp.code !== otpCode)
                return problem(422, "OTP_INVALID", --prior.attemptsLeft, {
                  fieldErrors: { "otp.code": "Enter the correct six-digit OTP." },
                });
            } else if (sendOtp) {
              if (prior?.resendAt && prior.resendAt > now)
                return problem(429, "OTP_RESEND_COOLDOWN");
              if (prior?.sendsLeft === 0) return problem(429, "OTP_LIMIT_REACHED");
              const sendsLeft = (prior?.sendsLeft ?? 3) - 1;
              const id = crypto.randomUUID();
              const resendIn = sendsLeft ? 30 : null;
              challenges.set(binding, {
                id,
                resendAt: now + (resendIn ?? 0) * 1000,
                expiresAt: now + 300_000,
                sendsLeft,
                attemptsLeft: 3,
              });
              return HttpResponse.json(
                {
                  otpFlag,
                  otpSent: true,
                  mobileMasked,
                  message: "Enter the OTP sent to your registered mobile.",
                  challengeId: id,
                  expiresIn: 300,
                  resendIn,
                  sendsLeft,
                },
                { status: 202 },
              );
            } else {
              return HttpResponse.json(
                {
                  otpFlag,
                  otpSent: false,
                  mobileMasked,
                  message: "The names differ. Send an OTP to confirm this account.",
                },
                { status: 202 },
              );
            }
          }
          const account = makeAccount(accountNumber, ifsc, verification.holderName);
          accounts.push(account);
          added.set(binding, account);
          return HttpResponse.json({ ...account, otpFlag }, { status: 201 });
        }),
        http.post(url("/portal/settlement/v1/slips"), async ({ request }) => {
          const denied = authorize();
          if (denied) return denied;
          const type = request.headers.get("content-type");
          const { byteLength } = await request.arrayBuffer();
          if (byteLength > 1_048_576) return problem(413, "FILE_TOO_LARGE");
          if (!byteLength || !["image/png", "image/jpeg", "application/pdf"].includes(type ?? ""))
            return problem(422, "UNSUPPORTED_FILE");
          const slipId = crypto.randomUUID();
          slips.set(slipId, null);
          return HttpResponse.json({ slipId }, { status: 201 });
        }),
        http.post(url("/portal/settlement/v1/accounts/manual"), async ({ request }) => {
          const denied = authorize();
          if (denied) return denied;
          const { accountNumber, ifsc, holderName, bankName, slipId, tpin } =
            (await request.json()) as AddManualSettlementAccountApiArg["body"];
          const rejected = verifyTpin(tpin);
          if (rejected) return rejected;
          if (!slips.has(slipId)) return problem(422, "INVALID_SLIP");
          const prior = slips.get(slipId);
          if (prior) return HttpResponse.json(prior, { status: 201 });
          if (
            !/^[A-Z0-9]{6,25}$/.test(accountNumber ?? "") ||
            !/^[A-Za-z0-9][A-Za-z0-9 ./]{0,79}$/.test(holderName ?? "") ||
            !banks.has(ifsc)
          )
            return problem(422, "VALIDATION_ERROR");
          if (banks.get(ifsc)?.bank !== bankName) return problem(422, "BANK_IFSC_MISMATCH");
          const active = accounts.filter(
            ({ status }) => status === "active" || status === "pending",
          );
          if (active.some((item) => item.accountNumber === accountNumber && item.ifsc === ifsc))
            return problem(409, "ACCOUNT_EXISTS");
          if (active.length >= limits.maxAccounts) return problem(409, "ACCOUNT_LIMIT");
          const deniedReview = accountNumber.endsWith("0000");
          const account: Account = {
            ...makeAccount(accountNumber, ifsc, holderName),
            status: deniedReview ? "denied" : "pending",
            payoutAllowedAt: null,
            remarks: deniedReview
              ? "Please upload a legible cancelled cheque."
              : "Your cancelled cheque is awaiting review.",
          };
          slips.set(slipId, account);
          accounts.push(account);
          return HttpResponse.json(account, { status: 201 });
        }),
        http.get(
          url("/portal/settlement/v1/banks"),
          () =>
            authorize() ??
            HttpResponse.json({
              items: [...new Map(directory.map(({ bankId, bank }) => [bankId, bank]))].map(
                ([id, name]) => ({ id, name }),
              ),
            }),
        ),
        http.get(
          url("/portal/settlement/v1/banks/:bankId/states"),
          ({ params }) =>
            authorize() ??
            HttpResponse.json({
              items: directory.some(({ bankId }) => bankId === params.bankId)
                ? [{ id: "MH", name: "Maharashtra" }]
                : [],
            }),
        ),
        http.get(
          url("/portal/settlement/v1/banks/:bankId/states/:stateId/districts"),
          ({ params }) =>
            authorize() ??
            HttpResponse.json({
              items:
                params.stateId === "MH" && directory.some(({ bankId }) => bankId === params.bankId)
                  ? [{ id: "PUNE", name: "Pune" }]
                  : [],
            }),
        ),
        http.get(
          url("/portal/settlement/v1/banks/:bankId/states/:stateId/districts/:districtId/branches"),
          ({ params }) =>
            authorize() ??
            HttpResponse.json({
              items:
                params.stateId === "MH" && params.districtId === "PUNE"
                  ? directory
                      .filter(({ bankId }) => bankId === params.bankId)
                      .map(({ ifsc, branch }) => ({ id: ifsc, name: branch, ifsc }))
                  : [],
            }),
        ),
        http.delete(url("/portal/settlement/v1/accounts/:id"), async ({ request, params }) => {
          const denied = authorize();
          if (denied) return denied;
          const key = request.headers.get("Idempotency-Key");
          if (!key || !/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(key))
            return problem(422, "VALIDATION_ERROR");
          const { tpin } = (await request.json()) as { tpin?: string };
          const rejected = verifyTpin(tpin);
          if (rejected) return rejected;
          const prior = deletes.get(key);
          if (prior && prior !== params.id) return problem(409, "IDEMPOTENCY_CONFLICT");
          const account = accounts.find(({ id }) => id === params.id);
          if (!account) return problem(404, "ACCOUNT_NOT_FOUND");
          deletes.set(key, account.id);
          account.status = "deleted";
          account.deletedAt ??= timestamp(Date.now());
          return new HttpResponse(null, { status: 204 });
        }),
        http.post(url("/portal/settlement/v1/quote"), async ({ request }) => {
          const denied = authorize();
          if (denied) return denied;
          const body = (await request.json()) as QuoteSettlementApiArg["body"];
          if (body.kind === "payout") {
            if (!["imps", "neft"].includes(body.mode) || !Number.isInteger(body.amount))
              return problem(422, "VALIDATION_ERROR");
            const max = body.mode === "imps" ? limits.impsMaxPaise : limits.neftMaxPaise;
            if (body.amount < limits.minPaise || body.amount > max)
              return problem(422, "AMOUNT_OUT_OF_RANGE");
            const account = readyAccount(body.accountId);
            if (account instanceof Response) return account;
          } else if (body.kind !== "verify") return problem(422, "VALIDATION_ERROR");
          const quote = quoteFor(body);
          if (body.kind === "payout") quotes.set(quote.quoteRef, { body, quote });
          return HttpResponse.json(quote);
        }),
        http.get(url("/portal/settlement/v1/ifsc/:ifsc"), ({ params }) => {
          const denied = authorize();
          if (denied) return denied;
          const ifsc = String(params.ifsc);
          if (!/^[A-Z]{4}0[A-Z0-9]{6}$/.test(ifsc)) return problem(422, "VALIDATION_ERROR");
          const bank = banks.get(ifsc);
          return bank ? HttpResponse.json({ ifsc, ...bank }) : problem(404, "NOT_FOUND");
        }),
      ];
    },
  };
}
