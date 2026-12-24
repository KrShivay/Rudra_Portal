import { http, HttpResponse } from "msw";
import { mockOutcomeMessage } from "./mock-messages";
import type {
  AddDmtBeneficiaryApiArg,
  GetDmtSenderApiArg,
  GetDmtSenderApiResponse,
  GetTransactionApiResponse,
  ListDmtBeneficiariesApiArg,
  ListDmtBeneficiariesApiResponse,
  QuoteDmtApiArg,
  GetDmtConfigApiResponse,
  GetDmtChunkApiResponse,
  RegisterDmtSenderApiArg,
  StartDmtKycOtpApiArg,
  SubmitDmtKycBiometricApiArg,
  VerifyDmtKycOtpApiArg,
  VerifyDmtSenderApiArg,
} from "./generated-api";

type Sender = GetDmtSenderApiResponse;
type Beneficiary = ListDmtBeneficiariesApiResponse["items"][number];
const otp = "123456";
const ifscTable: Record<string, { bank: string; branch: string }> = {
  FICT0000001: { bank: "Fictional Bank", branch: "Central branch" },
  FICT0000002: { bank: "Fictional Bank", branch: "Harbour branch" },
  SAMP0000001: { bank: "Sample Bank", branch: "Main branch" },
  DEMO0000001: { bank: "Demo Bank", branch: "Market branch" },
};
const limits = (kyc: Sender["kyc"], used: number) => {
  const monthly = kyc === "verified" ? 20_000_000 : 2_500_000;
  return { monthly, used, available: monthly - used };
};
const masked = (account: string) => "X".repeat(account.length - 4) + account.slice(-4);

type DmtReceipt = NonNullable<GetTransactionApiResponse["dmtReceipt"]>;
type Account = Pick<AddDmtBeneficiaryApiArg["body"], "name" | "accountNumber" | "ifsc">;

export function dmtVerificationTrigger(details: Record<string, unknown>) {
  const account = details.account as Partial<Account> | undefined;
  if (details.kind !== "verify" || typeof account?.accountNumber !== "string") return undefined;
  const suffix = Number(account.accountNumber.slice(-2));
  return [11, 12, 13].includes(suffix) ? suffix : undefined;
}

export type DmtReceiptSource = {
  config?: GetDmtConfigApiResponse;
  chunks?: (clientRef: string) => GetDmtChunkApiResponse[] | undefined;
  build?: (
    details: Record<string, unknown>,
    total: number,
    bankRef: string,
    completedAt: string,
    clientRef?: string,
  ) => DmtReceipt | undefined;
};

export function dmtHandlers(
  url: (path: string) => string,
  session: () => Response | null,
  problem: (status: number, code: string) => Response,
  source: DmtReceiptSource = {},
) {
  const senders = new Map<string, Sender>([
    [
      "9876543210",
      {
        mobile: "9876543210",
        name: "Meera Fictional",
        status: "active",
        kyc: "none",
        aadhaarMasked: null,
        limits: limits("none", 0),
      },
    ],
  ]);
  const beneficiaries = new Map<string, Beneficiary[]>([
    [
      "9876543210",
      [
        {
          id: "00000000-0000-4000-8000-000000000301",
          name: "Ravi Fictional",
          bankName: "Fictional Bank",
          ifsc: "FICT0000001",
          accountMasked: "XXXXXX7890",
          verified: false,
          verifiedName: null,
        },
        {
          id: "00000000-0000-4000-8000-000000000302",
          name: "Anita Sample",
          bankName: "Sample Bank",
          ifsc: "SAMP0000001",
          accountMasked: "XXXXXX4321",
          verified: false,
          verifiedName: null,
        },
      ],
    ],
  ]);
  const pending = new Map<string, string>();
  const accounts = new Map<string, string>([
    ["00000000-0000-4000-8000-000000000301", "1234567890"],
  ]);
  const config: GetDmtConfigApiResponse = source.config ?? {
    splitEnabled: true,
    chunkAmount: 500_000,
    requiredSenderFields: [],
  };
  const quotes = new Map<
    string,
    { amount: number; fee: number; chunks: { amount: number; fee: number }[] }
  >();
  const chunkResults = new Map<
    string,
    {
      entries: GetDmtChunkApiResponse[];
      pendingReceipt: GetDmtChunkApiResponse["receipt"];
      settleAt: number;
    }
  >();
  source.chunks = (clientRef) => {
    const tracked = chunkResults.get(clientRef);
    if (!tracked) return;
    if (Date.now() >= tracked.settleAt) {
      tracked.entries = tracked.entries.map((chunk) =>
        chunk.state === "pending"
          ? {
              ...chunk,
              state: "success",
              completedAt: new Date(tracked.settleAt).toISOString(),
              message: mockOutcomeMessage("bc", "success"),
              receipt: tracked.pendingReceipt,
            }
          : chunk,
      );
    }
    return tracked.entries;
  };
  const verifications = new Map<
    string,
    { mobile: string; account: Account; verifiedName: string; completedAt: number }
  >();
  source.build = (details, total, bankRef, completedAt, clientRef) => {
    const mobile = String(details.senderMobile);
    if (details.kind === "verify" && details.account) {
      const account = details.account as Partial<Account>;
      const { name, accountNumber, ifsc } = account;
      if (
        known(mobile)?.status !== "active" ||
        details.beneficiaryId !== undefined ||
        typeof name !== "string" ||
        typeof accountNumber !== "string" ||
        !/^\d{9,18}$/.test(accountNumber) ||
        typeof ifsc !== "string" ||
        !ifscTable[ifsc] ||
        total !== 300
      )
        return undefined;
      const verifiedName = accountNumber.endsWith("42") ? "ASHA FICTIONAL" : "RAVI FICTIONAL";
      const verificationRef = crypto.randomUUID();
      verifications.set(verificationRef, {
        mobile,
        account: { name, accountNumber, ifsc },
        verifiedName,
        completedAt: Date.parse(completedAt),
      });
      return {
        kind: "verify",
        senderMobile: mobile,
        beneficiaryName: verifiedName,
        bankName: ifscTable[ifsc].bank,
        accountNumber,
        ifsc,
        amount: 0,
        fee: total,
        bankRef,
        verificationRef,
        completedAt,
      };
    }
    const target = beneficiaries.get(mobile)?.find(({ id }) => id === details.beneficiaryId);
    if (!target) return undefined;
    const base = {
      bankRef,
      senderMobile: mobile,
      beneficiaryName: target.name,
      bankName: target.bankName,
      accountNumber: accounts.get(target.id) ?? target.accountMasked,
      ifsc: target.ifsc,
      completedAt,
    };
    if (details.kind === "verify") {
      target.verified = true;
      target.verifiedName = target.name.toUpperCase();
      return { ...base, kind: "verify", amount: 0, fee: total };
    }
    const quote = quotes.get(String(details.quoteRef));
    const mode = details.mode === "neft" ? "neft" : "imps";
    if (clientRef && quote && quote.chunks.length > 1) {
      const settleAt = Date.now() + 3000;
      let pendingReceipt: GetDmtChunkApiResponse["receipt"];
      const partial = base.accountNumber.endsWith("73");
      const chunks = quote.chunks.map((chunk, index): GetDmtChunkApiResponse => {
        const id = crypto.randomUUID();
        const state =
          partial && index === 1 ? "pending" : partial && index === 2 ? "failed" : "success";
        const reference = `DMT-${id}`;
        const receipt = {
          ...base,
          ...chunk,
          kind: "transfer" as const,
          bankRef: reference,
          mode,
          completedAt: state === "pending" ? new Date(settleAt).toISOString() : completedAt,
        };
        if (state === "pending") pendingReceipt = receipt;
        return {
          ...chunk,
          id,
          reference,
          state,
          reasonCode: state === "failed" ? "PARTNER_DECLINED" : null,
          completedAt: state === "pending" ? null : completedAt,
          message: mockOutcomeMessage("bc", state),
          ...(state === "success" && { receipt }),
        };
      });
      chunkResults.set(clientRef, { entries: chunks, pendingReceipt, settleAt });
    }
    return {
      ...base,
      kind: "transfer",
      mode,
      amount: quote?.amount ?? total,
      fee: quote?.fee ?? 0,
      utr: "UTR" + bankRef.slice(-8),
    };
  };
  const kycRefs = new Set<string>();
  const known = (mobile: string) => senders.get(mobile);
  const guard = (mobile: string, active = true) => {
    const sender = known(mobile);
    if (!sender) return { denied: problem(404, "SENDER_NOT_FOUND") };
    if (active && sender.status !== "active") return { denied: problem(409, "SENDER_NOT_ACTIVE") };
    return { sender };
  };
  const route = (path: string) => url("/portal/dmt/v1" + path);

  return [
    http.get(route("/config"), () => session() ?? HttpResponse.json(config)),
    http.get(route("/banks"), () => {
      const banks = new Map(
        Object.entries(ifscTable).map(([code, entry]) => [code.slice(0, 4), entry.bank]),
      );
      return (
        session() ??
        HttpResponse.json({ items: [...banks].map(([ifscPrefix, name]) => ({ ifscPrefix, name })) })
      );
    }),
    http.get(route("/transfers/:clientRef/chunks/:chunkId"), ({ params }) => {
      const denied = session();
      if (denied) return denied;
      const chunks = source.chunks?.(String(params.clientRef));
      const chunk = chunks?.find(({ id }) => id === params.chunkId);
      return chunk ? HttpResponse.json(chunk) : problem(404, "NOT_FOUND");
    }),
    http.post(route("/senders/lookup"), async ({ request }) => {
      const unauthorized = session();
      if (unauthorized) return unauthorized;
      const { mobile } = (await request.json()) as GetDmtSenderApiArg["body"];
      const { sender, denied } = guard(mobile, false);
      return denied ?? HttpResponse.json(sender);
    }),
    http.post(route("/senders"), async ({ request }) => {
      const denied = session();
      if (denied) return denied;
      const body = (await request.json()) as RegisterDmtSenderApiArg["body"];
      const missing = config.requiredSenderFields.filter((field) => !body[field]);
      if (missing.length) {
        const messages = {
          address: "Enter a valid address.",
          dateOfBirth: "Enter your date of birth.",
          pincode: "Enter a six-digit PIN code.",
        };
        return HttpResponse.json(
          {
            type: "about:blank",
            title: "Validation error",
            status: 422,
            code: "VALIDATION_ERROR",
            detail: "Sender registration fields are required.",
            requestId: "mock-dmt",
            fieldErrors: Object.fromEntries(missing.map((field) => [field, messages[field]])),
          },
          { status: 422, headers: { "Content-Type": "application/problem+json" } },
        );
      }
      if (known(body.mobile)?.status === "active") return problem(409, "SENDER_EXISTS");
      senders.set(body.mobile, {
        mobile: body.mobile,
        name: body.name,
        status: "otp_pending",
        kyc: "none",
        aadhaarMasked: null,
        limits: limits("none", 0),
      });
      const otpRef = crypto.randomUUID();
      pending.set(otpRef, body.mobile);
      return HttpResponse.json({ otpRef }, { status: 201 });
    }),
    http.post(route("/senders/verify"), async ({ request }) => {
      const unauthorized = session();
      if (unauthorized) return unauthorized;
      const body = (await request.json()) as VerifyDmtSenderApiArg["body"];
      const { sender, denied } = guard(body.mobile, false);
      if (denied) return denied;
      if (pending.get(body.otpRef) !== sender.mobile || body.otp !== otp)
        return problem(422, "OTP_INVALID");
      pending.delete(body.otpRef);
      const active: Sender = { ...sender, status: "active" };
      senders.set(sender.mobile, active);
      return HttpResponse.json(active);
    }),
    http.post(route("/senders/kyc/otp"), async ({ request }) => {
      const unauthorized = session();
      if (unauthorized) return unauthorized;
      const body = (await request.json()) as StartDmtKycOtpApiArg["body"];
      const { denied } = guard(body.mobile);
      if (denied) return denied;
      if (!body.consent) return problem(422, "VALIDATION_ERROR");
      const kycRef = crypto.randomUUID();
      kycRefs.add(kycRef);
      return HttpResponse.json({ kycRef });
    }),
    http.post(route("/senders/kyc/otp/verify"), async ({ request }) => {
      const unauthorized = session();
      if (unauthorized) return unauthorized;
      const body = (await request.json()) as VerifyDmtKycOtpApiArg["body"];
      const { sender, denied } = guard(body.mobile);
      if (denied) return denied;
      if (!kycRefs.has(body.kycRef) || body.otp !== otp) return problem(422, "OTP_INVALID");
      kycRefs.delete(body.kycRef);
      const verified: Sender = {
        ...sender,
        kyc: "verified",
        aadhaarMasked: "XXXXXXXX0000",
        limits: limits("verified", sender.limits.used),
      };
      senders.set(sender.mobile, verified);
      return HttpResponse.json(verified);
    }),
    http.post(route("/senders/kyc/biometric"), async ({ request }) => {
      const unauthorized = session();
      if (unauthorized) return unauthorized;
      const body = (await request.json()) as SubmitDmtKycBiometricApiArg["body"];
      const { sender, denied } = guard(body.mobile);
      if (denied) return denied;
      // Fictional rule: a PID block reporting a quality score below 40 is rejected.
      const score = Number(/qScore="(\d+)"/.exec(body.pidData)?.[1] ?? 0);
      if (!body.consent || score < 40) return problem(422, "KYC_FAILED");
      const verified: Sender = {
        ...sender,
        kyc: "verified",
        aadhaarMasked: "XXXXXXXX0000",
        limits: limits("verified", sender.limits.used),
      };
      senders.set(sender.mobile, verified);
      return HttpResponse.json(verified);
    }),
    http.post(route("/senders/beneficiaries/lookup"), async ({ request }) => {
      const unauthorized = session();
      if (unauthorized) return unauthorized;
      const { mobile } = (await request.json()) as ListDmtBeneficiariesApiArg["body"];
      const { denied } = guard(mobile, false);
      if (denied) return denied;
      return HttpResponse.json({
        items: (beneficiaries.get(mobile) ?? []).map((item) => {
          const accountNumber = accounts.get(item.id);
          return accountNumber === undefined ? item : { ...item, accountNumber };
        }),
      });
    }),
    http.post(route("/senders/beneficiaries"), async ({ request }) => {
      const unauthorized = session();
      if (unauthorized) return unauthorized;
      const body = (await request.json()) as AddDmtBeneficiaryApiArg["body"];
      const { mobile } = body;
      const { denied } = guard(mobile);
      if (denied) return denied;
      const verification = body.verificationRef && verifications.get(body.verificationRef);
      const now = Date.now();
      if (
        body.verificationRef &&
        (!verification ||
          verification.mobile !== mobile ||
          verification.account.accountNumber !== body.accountNumber ||
          verification.account.ifsc !== body.ifsc ||
          now < verification.completedAt ||
          now >= verification.completedAt + 30 * 60_000)
      )
        return problem(422, "VERIFICATION_INVALID");
      const bank = ifscTable[body.ifsc];
      if (!bank) return problem(422, "VALIDATION_ERROR");
      const list = beneficiaries.get(mobile) ?? [];
      const accountMasked = masked(body.accountNumber);
      const existing = list.find(
        (item) => accounts.get(item.id) === body.accountNumber && item.ifsc === body.ifsc,
      );
      if (existing && (!verification || existing.verified))
        return problem(409, "BENEFICIARY_EXISTS");
      const created: Beneficiary = {
        id: existing?.id ?? crypto.randomUUID(),
        name: verification ? verification.verifiedName : body.name,
        bankName: bank.bank,
        ifsc: body.ifsc,
        accountMasked,
        verified: Boolean(verification),
        verifiedName: verification ? verification.verifiedName : null,
      };
      accounts.set(created.id, body.accountNumber);
      if (body.verificationRef) verifications.delete(body.verificationRef);
      beneficiaries.set(
        mobile,
        existing
          ? list.map((item) => (item.id === existing.id ? created : item))
          : [...list, created],
      );
      return HttpResponse.json(created, { status: 201 });
    }),
    http.delete(route("/beneficiaries/:id"), ({ params }) => {
      const denied = session();
      if (denied) return denied;
      for (const [mobile, list] of beneficiaries) {
        if (list.some(({ id }) => id === params.id)) {
          beneficiaries.set(
            mobile,
            list.filter(({ id }) => id !== params.id),
          );
          return new HttpResponse(null, { status: 204 });
        }
      }
      return problem(404, "BENEFICIARY_NOT_FOUND");
    }),
    http.get(route("/ifsc/:ifsc"), ({ params }) => {
      const ifsc = String(params.ifsc);
      const info = ifscTable[ifsc];
      return session() ?? (info ? HttpResponse.json({ ifsc, ...info }) : problem(404, "NOT_FOUND"));
    }),
    http.post(route("/quote"), async ({ request }) => {
      const denied = session();
      if (denied) return denied;
      const body = (await request.json()) as QuoteDmtApiArg["body"];
      const { sender, denied: unknown } = guard(body.senderMobile);
      if (unknown) return unknown;
      const amount = body.kind === "transfer" ? body.amount : 0;
      if (body.kind === "transfer" && amount > sender.limits.available)
        return problem(422, "VALIDATION_ERROR");
      const chunks = [];
      for (
        let remaining = config.splitEnabled ? amount : 0;
        remaining > 0;
        remaining -= config.chunkAmount
      ) {
        const value = Math.min(config.chunkAmount, remaining);
        chunks.push({ amount: value, fee: Math.min(5000, 1000 + Math.round(value / 100)) });
      }
      const fee =
        body.kind === "verify"
          ? 300
          : config.splitEnabled
            ? chunks.reduce((total, chunk) => total + chunk.fee, 0)
            : Math.min(5000, 1000 + Math.round(amount / 100));
      const quoteRef = crypto.randomUUID();
      quotes.set(quoteRef, { amount, fee, chunks });
      return HttpResponse.json({
        quoteRef,
        amount,
        fee,
        total: amount + fee,
        ...(chunks.length && { split: { chunkCount: chunks.length, chunks } }),
        expiresAt: new Date(Date.now() + 5 * 60_000).toISOString(),
      });
    }),
  ];
}
