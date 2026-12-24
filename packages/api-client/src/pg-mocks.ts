import { http, HttpResponse } from "msw";
import { pgTransferMocks } from "./pg-transfer-mocks";
import { mockOutcomeMessage } from "./mock-messages";
import type {
  AddPgAccountApiArg,
  CreatePgSettlementApiArg,
  CreatePgSettlementApiResponse,
  LookupPgCustomerApiResponse,
  QuotePgSettlementApiArg,
  SendPgCustomerOtpApiArg,
  VerifyPgBankAccountApiArg,
  VerifyPgBankAccountApiResponse,
  CreatePgSessionApiArg,
  GetPgConfigApiResponse,
  GetPgPaymentApiResponse,
  ListPgAccountsApiResponse,
  QuotePgApiArg,
  SetPgAccountStatusApiArg,
  VerifyPgAccountApiArg,
} from "./generated-api";

type Payment = GetPgPaymentApiResponse;
type Account = ListPgAccountsApiResponse["items"][number];

const categories: GetPgConfigApiResponse["categories"] = [
  {
    id: "TRAVEL",
    minAmount: 100_000,
    maxAmount: 1_500_000,
    suggestedAmounts: [100000, 200000, 300000, 400000, 500000],
  },
  {
    id: "UTILITY",
    minAmount: 100_000,
    maxAmount: 20_000_000,
    suggestedAmounts: [100000, 200000, 300000, 400000, 500000],
  },
  {
    id: "FASTAG",
    minAmount: 100_000,
    maxAmount: 1_500_000,
    suggestedAmounts: [100000, 200000, 300000, 400000, 500000],
  },
  {
    id: "EDUCATION",
    minAmount: 1_000_000,
    maxAmount: 10_000_000,
    suggestedAmounts: [1000000, 2000000, 3000000, 4000000, 5000000],
  },
];

const config: GetPgConfigApiResponse = {
  minAmount: 100_000,
  maxAmount: 20_000_000,
  categories,
  sessionValiditySeconds: 180,
  feeSlabs: [
    {
      method: "card",
      cardType: "debit",
      scheme: "Visa",
      minAmount: 100_000,
      maxAmount: 200_000,
      basisPoints: 50,
    },
    {
      method: "card",
      cardType: "debit",
      scheme: "Visa",
      minAmount: 200_001,
      maxAmount: 20_000_000,
      basisPoints: 90,
    },
    {
      method: "card",
      cardType: "debit",
      scheme: "RuPay",
      minAmount: 100_000,
      maxAmount: 20_000_000,
      basisPoints: 40,
    },
    {
      method: "card",
      cardType: "credit",
      scheme: "Mastercard",
      minAmount: 100_000,
      maxAmount: 20_000_000,
      basisPoints: 200,
    },
    {
      method: "net_banking",
      cardType: null,
      minAmount: 100_000,
      maxAmount: 20_000_000,
      basisPoints: 100,
    },
  ],
  settlement: {
    minAmount: 10_000,
    maxAmount: 20_000_000,
    serviceFeeBasisPoints: 100,
    gstBasisPoints: 1800,
  },
};

const banks: Record<string, string> = {
  FICT0000001: "Fictional Bank",
  FICT0000002: "Fictional Bank",
  SAMP0000001: "Sample Co-operative Bank",
  DEMO0000001: "Demo Bank of India",
};

const notices = {
  accountVerified: "Bank account verified. Confirm the details to add it.",
  accountAdded: "Bank account added.",
  otpSent: "OTP sent to the customer.",
  otpVerified: "Customer OTP verified.",
  emailUpdated: "Customer email updated.",
  settled: "The PG wallet payout was successful.",
};

const istDate = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Asia/Kolkata",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});
const iso = (ms: number) => new Date(ms).toISOString();
const reportLabels = [
  ["settle-now", "Settle Now Report"],
  ["ledger", "Ledger Report"],
  ["settle-history", "Settle History"],
  ["payment-history", "Payment History"],
  ["commission", "Commission Report"],
  ["bill-payment", "Bill Payment"],
  ["credit-request", "Credit Request Report"],
  ["inter-ft", "Inter FT"],
  ["intra-ft", "Intra FT History"],
  ["ecollect", "Ecollect Report"],
  ["dmp", "DMP Report"],
] as const;
const reports = reportLabels.map(([id, label]) => ({
  id,
  label,
  filters: [
    { name: "from", label: "From date", type: "date", required: true },
    { name: "to", label: "To date", type: "date", required: true },
    ...(id === "settle-now" || id === "payment-history" || id === "dmp"
      ? [
          {
            name: "searchField",
            label: "Search by",
            type: "select",
            required: false,
            options: [
              { value: "mobile", label: id === "dmp" ? "Sender mobile" : "Customer mobile" },
              { value: "id", label: "Transaction ID" },
              ...(id === "dmp" ? [{ value: "service", label: "Service" }] : []),
            ],
          },
          { name: "search", label: "Search value", type: "text", required: false },
        ]
      : []),
  ],
}));

const cards = {
  "4": { type: "debit", network: "Visa" },
  "5": { type: "credit", network: "Mastercard" },
  "6": { type: "debit", network: "RuPay" },
} as const;
const cardFor = (bin: string) =>
  /^\d{6,8}$/.test(bin) ? cards[bin[0] as keyof typeof cards] : undefined;
function quoteFor(input: QuotePgApiArg["body"]) {
  const card = input.method === "card" ? cardFor(input.bin) : null;
  if (card === undefined) return undefined;
  const bounds = input.category
    ? config.categories.find(({ id }) => id === input.category)
    : config;
  if (!bounds || input.amount < bounds.minAmount || input.amount > bounds.maxAmount)
    return undefined;
  const rule = config.feeSlabs.find(
    (slab) =>
      slab.method === input.method &&
      slab.cardType === (card?.type ?? null) &&
      (!slab.scheme || slab.scheme === card?.network) &&
      input.amount >= slab.minAmount &&
      input.amount <= slab.maxAmount,
  );
  if (!rule) return undefined;
  const fee = Math.round((input.amount * rule.basisPoints) / 10000);
  return {
    amount: input.amount,
    method: input.method,
    card,
    fee,
    settlementAmount: input.amount - fee,
    category: input.category ?? null,
    last4: input.method === "card" ? (input.last4 ?? null) : null,
  };
}

export function pgHandlers(
  url: (path: string) => string,
  guard: (write?: boolean) => Response | null,
  verifyTpin: (tpin?: string) => Response | null,
  problem: (status: number, code: string, attemptsLeft?: number, extra?: object) => Response,
  storage?: Storage,
  seededDetail?: (id: string) => Payment | undefined,
) {
  const fieldProblem = (status: number, code: string, field: string, message: string) =>
    problem(status, code, undefined, { fieldErrors: { [field]: message } });
  const paymentsKey = `rd-pg-payments:${url("")}`;
  // Persist mock state used after the hosted return when session storage is enabled.
  const payments = new Map<string, Payment>(
    JSON.parse(storage?.getItem(paymentsKey) ?? "[]") as [string, Payment][],
  );
  const requests = new Map<string, { id: string; input: string }>();
  const accounts = new Map<string, Account>();
  const attempts = new Map<string, number>();
  const customersKey = `rd-pg-customers:${url("")}`;
  const customers = new Map<string, LookupPgCustomerApiResponse>(
    JSON.parse(storage?.getItem(customersKey) ?? "[]") as [string, LookupPgCustomerApiResponse][],
  );
  const saveCustomers = () => storage?.setItem(customersKey, JSON.stringify([...customers]));
  const accountOwners = new Map<string, string>();
  const checks = new Map<
    string,
    { details: VerifyPgBankAccountApiResponse; customerId: string; accountId?: string }
  >();
  const otp = new Map<
    string,
    {
      id: string;
      customerId: string;
      input: SendPgCustomerOtpApiArg["body"];
      time: number;
      expires: number;
      attempts: number;
      verified: boolean;
      closed: boolean;
    }
  >();
  const payoutKey = `rd-pg-payouts:${url("")}`;
  const payouts = new Map<string, { input: string; payout: CreatePgSettlementApiResponse }>(
    JSON.parse(storage?.getItem(payoutKey) ?? "[]") as [
      string,
      { input: string; payout: CreatePgSettlementApiResponse },
    ][],
  );
  const paymentIntent = (input: Extract<CreatePgSessionApiArg["body"], { mode: "settle_now" }>) => {
    const { accountId, amount, category, bin, last4, expectedFee } = input;
    return { accountId, amount, category, bin, last4, expectedFee };
  };
  const mockOrigin = () =>
    typeof window === "undefined" ? "http://127.0.0.1:4209" : window.location.origin;
  const same = (left: object, right: object) =>
    JSON.stringify(Object.entries(left).sort()) === JSON.stringify(Object.entries(right).sort());
  function current(payment: Payment): Payment {
    if (payment.status !== "pending") return payment;
    const suffix = Math.floor(payment.amount / 100) % 100;
    const started = Date.parse(payment.createdAt);
    const now = Date.now();
    if (now < started + (suffix === 3 ? 10_000 : suffix === 2 ? 8000 : 500)) return payment;
    const status = suffix === 3 ? "expired" : suffix === 1 ? "failed" : "success";
    const updated: Payment = {
      ...payment,
      status,
      completedAt: new Date(now).toISOString(),
      reason:
        status === "expired" ? "SESSION_EXPIRED" : status === "failed" ? "PAYMENT_DECLINED" : null,
      providerRef: status === "success" ? `PG-${payment.id}` : null,
    };
    payments.set(updated.id, updated);
    storage?.setItem(paymentsKey, JSON.stringify([...payments]));
    return updated;
  }
  function successful() {
    return [...payments.values()].map(current).filter(({ status }) => status === "success");
  }
  function paymentBalance() {
    const collected = successful().reduce(
      (sum, payment) => sum + (payment.mode === "settle_later" ? payment.settlementAmount : 0),
      0,
    );
    return (
      collected - [...payouts.values()].reduce((sum, { payout }) => sum + payout.debitAmount, 0)
    );
  }

  const transfers = pgTransferMocks(
    url,
    guard,
    verifyTpin,
    problem,
    paymentBalance,
    mockOrigin,
    banks,
    storage,
  );
  const { balance } = transfers;

  async function verifyBank(request: Request, customerId = "") {
    const rejected = guard(true);
    if (rejected) return rejected;
    if (customerId && customers.get(customerId)?.status !== "verified")
      return customers.has(customerId)
        ? problem(409, "PG_CUSTOMER_STATE")
        : problem(404, "PG_CUSTOMER_NOT_FOUND");
    const body = (await request.json()) as VerifyPgBankAccountApiArg["body"];
    const { accountNumber, ifsc, accountType } = body;
    if (
      !/^[A-Za-z0-9]{6,40}$/.test(accountNumber) ||
      !/^[A-Z]{4}[A-Z0-9]{7}$/.test(ifsc) ||
      !["savings", "current"].includes(accountType)
    )
      return problem(422, "VALIDATION_ERROR");
    const bankName = banks[ifsc];
    if (!bankName)
      return fieldProblem(422, "PG_IFSC_NOT_FOUND", "ifsc", "This IFSC was not found.");
    if (accountNumber.endsWith("00"))
      return fieldProblem(
        422,
        "PG_PENNY_DROP_FAILED",
        "accountNumber",
        "The bank could not verify this account number.",
      );
    const verificationId = crypto.randomUUID();
    const details = {
      ...body,
      bankName,
      verificationId,
      holderName: "RAVI FICTIONAL",
      expiresAt: iso(Date.now() + 300_000),
      message: notices.accountVerified,
    };
    checks.set(verificationId, { customerId, details });
    return HttpResponse.json(details);
  }

  async function addAccount(request: Request, customerId = "") {
    const rejected = guard(true);
    if (rejected) return rejected;
    const { verificationId, tpin } = (await request.json()) as AddPgAccountApiArg["body"];
    const pinError = verifyTpin(tpin);
    if (pinError) return pinError;
    if (!request.headers.get("idempotency-key")) return problem(422, "VALIDATION_ERROR");
    const check = checks.get(verificationId);
    if (!check || check.customerId !== customerId) return problem(404, "PG_ACCOUNT_NOT_FOUND");
    const prior = check.accountId && accounts.get(check.accountId);
    if (prior) return HttpResponse.json({ ...prior, message: notices.accountAdded });
    if (Date.parse(check.details.expiresAt) <= Date.now())
      return problem(409, "PG_VERIFICATION_EXPIRED");
    const { accountNumber, accountType, ifsc, bankName, holderName } = check.details;
    const owned = [...accounts.values()].filter(
      (account) => accountOwners.get(account.id) === customerId,
    );
    const existing = owned.find(
      (account) => account.accountNumber === accountNumber && account.ifsc === ifsc,
    );
    if (!existing && owned.length >= 10) return problem(409, "PG_ACCOUNT_LIMIT");
    const account: Account = {
      id: existing?.id ?? crypto.randomUUID(),
      accountNumber,
      accountType,
      ifsc,
      bankName,
      holderName,
      last4: accountNumber.slice(-4),
      status: "active",
      otpExpiresAt: null,
    };
    accounts.set(account.id, account);
    accountOwners.set(account.id, customerId);
    check.accountId = account.id;
    return HttpResponse.json({ ...account, message: notices.accountAdded });
  }

  function listAccounts(customerId = "") {
    const rejected = guard();
    if (rejected) return rejected;
    if (customerId && customers.get(customerId)?.status !== "verified")
      return customers.has(customerId)
        ? problem(409, "PG_CUSTOMER_STATE")
        : problem(404, "PG_CUSTOMER_NOT_FOUND");
    return HttpResponse.json({
      items: [...accounts.values()].filter(
        (account) => accountOwners.get(account.id) === customerId,
      ),
    });
  }

  function settlementQuote({ accountId, amount }: QuotePgSettlementApiArg["body"]) {
    const account = accounts.get(accountId);
    if (!account || accountOwners.get(accountId) !== "")
      return problem(404, "PG_ACCOUNT_NOT_FOUND");
    if (account.status !== "active") return problem(409, "PG_ACCOUNT_NOT_ACTIVE");
    const { minAmount, maxAmount, serviceFeeBasisPoints, gstBasisPoints } = config.settlement;
    if (!Number.isInteger(amount) || amount < minAmount || amount > maxAmount)
      return problem(422, "AMOUNT_OUT_OF_RANGE");
    const serviceFee = Math.round((amount * serviceFeeBasisPoints) / 10_000);
    const gst = Math.round((serviceFee * gstBasisPoints) / 10_000);
    const totalCharges = serviceFee + gst;
    const debitAmount = amount + totalCharges;
    const availableBalance = balance();
    if (debitAmount > availableBalance)
      return fieldProblem(
        422,
        "INSUFFICIENT_BALANCE",
        "amount",
        "The PG wallet balance is too low.",
      );
    return { accountId, amount, serviceFee, gst, totalCharges, debitAmount, availableBalance };
  }

  function reportRows(reportId: string, query: URLSearchParams) {
    const inRange = (timestamp: string) => {
      const day = istDate.format(new Date(timestamp));
      return day >= (query.get("from") ?? "") && day <= (query.get("to") ?? day);
    };
    const newReport = transfers.report(
      reportId,
      query.get("from") ?? "",
      query.get("to") ?? istDate.format(new Date()),
      query.get("searchField") ?? "",
      query.get("search") ?? "",
    );
    if (newReport && reportId !== "ledger") return newReport;
    const money = (paise: number) => (paise / 100).toFixed(2);
    const paid = successful()
      .filter((row) => row.completedAt && inRange(row.completedAt))
      .reverse();
    const settled = [...payouts.values()]
      .map(({ payout }) => payout)
      .filter((row) => inRange(row.createdAt))
      .reverse();
    if (reportId === "settle-history")
      return {
        headers: ["Settlement ID", "Amount (INR)", "Account number", "Bank"],
        data: settled.map((row) => [
          row.id,
          money(row.amount),
          row.accountNumber ?? "",
          row.bankName ?? "",
        ]),
      };
    if (reportId === "ledger")
      return {
        headers: ["Reference", "Direction", "Amount (INR)"],
        data: [
          ...(newReport?.data ?? []),
          ...settled.map((row) => [row.id, "Debit", money(row.debitAmount)]),
          ...paid
            .filter((row) => row.mode === "settle_later")
            .map((row) => [row.id, "Credit", money(row.settlementAmount)]),
        ],
      };
    const mode =
      reportId === "settle-now"
        ? "settle_now"
        : reportId === "payment-history"
          ? "settle_later"
          : null;
    const search = query.get("search")?.toLowerCase();
    const searchField = query.get("searchField");
    return {
      headers: ["Transaction ID", "Amount (INR)", "Category", "Customer mobile", "Account number"],
      data: mode
        ? paid
            .filter(
              (row) =>
                row.mode === mode &&
                (!search ||
                  (searchField === "mobile"
                    ? row.customerMobile
                    : searchField === "id"
                      ? row.id
                      : undefined
                  )?.toLowerCase() === search),
            )
            .map((row) => [
              row.id,
              money(row.amount),
              row.category ?? "",
              row.customerMobile ?? "",
              row.accountNumber ?? "",
            ])
        : [],
    };
  }

  return [
    ...transfers.handlers,
    http.get(url("/portal/pg/v1/config"), () => guard() ?? HttpResponse.json(config)),
    http.post(url("/portal/pg/v1/bin"), async ({ request }) => {
      const rejected = guard();
      if (rejected) return rejected;
      const { bin } = (await request.json()) as { bin: string };
      const card = cardFor(bin);
      return card
        ? HttpResponse.json(card)
        : fieldProblem(422, "PG_BIN_UNSUPPORTED", "bin", "This card BIN is unsupported.");
    }),
    http.post(url("/portal/pg/v1/quote"), async ({ request }) => {
      const rejected = guard();
      if (rejected) return rejected;
      const body = (await request.json()) as QuotePgApiArg["body"];
      if (body.method === "card" && !cardFor(body.bin))
        return fieldProblem(422, "PG_BIN_UNSUPPORTED", "bin", "This card BIN is unsupported.");
      const quote = quoteFor(body);
      return quote ? HttpResponse.json(quote) : problem(422, "AMOUNT_OUT_OF_RANGE");
    }),
    http.post(url("/portal/pg/v1/sessions"), async ({ request }) => {
      const rejected = guard(true);
      if (rejected) return rejected;
      const { tpin, ...input } = (await request.json()) as CreatePgSessionApiArg["body"];
      const pinError = verifyTpin(tpin);
      if (pinError) return pinError;
      const key = request.headers.get("idempotency-key") ?? "";
      if (!key) return problem(422, "VALIDATION_ERROR");
      const previous = requests.get(key);
      if (previous && previous.input !== JSON.stringify(input))
        return problem(409, "IDEMPOTENCY_CONFLICT");
      const prior = previous && payments.get(previous.id);
      const quote = quoteFor(input);
      if (!quote || quote.fee !== input.expectedFee) return problem(422, "QUOTE_INVALID");
      const account = input.accountId ? accounts.get(input.accountId) : undefined;
      if (!prior && input.mode === "settle_now") {
        const customer = customers.get(input.customerId);
        if (!customer) return problem(404, "PG_CUSTOMER_NOT_FOUND");
        if (customer.status !== "verified") return problem(409, "PG_CUSTOMER_STATE");
        if (!customer.email) return problem(409, "PG_EMAIL_REQUIRED");
        if (!account || accountOwners.get(account.id) !== input.customerId)
          return problem(404, "PG_ACCOUNT_NOT_FOUND");
        if (account.status !== "active") return problem(409, "PG_ACCOUNT_NOT_ACTIVE");
        const challenge = otp.get(input.otpRef);
        if (
          !challenge ||
          !challenge.verified ||
          challenge.closed ||
          challenge.expires <= Date.now() ||
          challenge.customerId !== customer.id ||
          challenge.input.purpose !== "payment" ||
          !same(challenge.input.intent, paymentIntent({ ...input, tpin }))
        )
          return problem(409, "PG_OTP_REQUIRED");
        challenge.closed = true;
      }
      const now = Date.now();
      const payment: Payment = prior
        ? current(prior)
        : {
            ...quote,
            id: crypto.randomUUID(),
            status: "pending",
            providerRef: null,
            reason: null,
            completedAt: null,
            accountId: input.accountId,
            accountLast4: account?.last4 ?? null,
            mode: input.mode,
            customerMobile:
              input.mode === "settle_later"
                ? input.customerMobile
                : customers.get(input.customerId)?.mobile,
            accountNumber: account?.accountNumber ?? null,
            holderName: account?.holderName ?? null,
            bankName: account?.bankName ?? null,
            ifsc: account?.ifsc ?? null,
            accountType: account?.accountType ?? null,
            createdAt: new Date(now).toISOString(),
            expiresAt: new Date(
              now + (Math.floor(input.amount / 100) % 100 === 3 ? 10 : 180) * 1000,
            ).toISOString(),
          };
      payments.set(payment.id, payment);
      requests.set(key, { id: payment.id, input: JSON.stringify(input) });
      storage?.setItem(paymentsKey, JSON.stringify([...payments]));
      const origin = mockOrigin();
      return HttpResponse.json(
        {
          ...payment,
          redirectUrl: payment.status === "pending" ? `${origin}/pg/return?id=${payment.id}` : null,
          message: mockOutcomeMessage("pg", payment.status),
        },
        { status: prior ? 200 : 201 },
      );
    }),
    http.get(url("/portal/pg/v1/payments/:id"), ({ params }) => {
      const rejected = guard();
      if (rejected) return rejected;
      const payment = payments.get(String(params.id));
      const item = payment ? current(payment) : seededDetail?.(String(params.id));
      return item
        ? HttpResponse.json({ ...item, message: mockOutcomeMessage("pg", item.status) })
        : problem(404, "PG_PAYMENT_NOT_FOUND");
    }),
    http.get(url("/portal/pg/v1/payments"), ({ request }) => {
      const rejected = guard();
      if (rejected) return rejected;
      const query = new URL(request.url).searchParams;
      const date = new Intl.DateTimeFormat("en-CA", {
        timeZone: "Asia/Kolkata",
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
      });
      const rows = [...payments.values()]
        .reverse()
        .map(current)
        .filter((row) => {
          const day = date.format(new Date(row.createdAt));
          return (
            day >= (query.get("from") ?? "") &&
            day <= (query.get("to") ?? day) &&
            row.status === "success"
          );
        });
      const after = rows.findIndex((row) => row.id === query.get("cursor")) + 1;
      const limit = Number(query.get("limit") ?? 25);
      const items = rows.slice(after, after + limit);
      return HttpResponse.json({
        items,
        nextCursor: after + limit < rows.length ? (items.at(-1)?.id ?? null) : null,
      });
    }),
    http.post(url("/portal/pg/v1/accounts/ifsc"), async ({ request }) => {
      const rejected = guard();
      if (rejected) return rejected;
      const { ifsc } = (await request.json()) as { ifsc: string };
      return banks[ifsc]
        ? HttpResponse.json({ ifsc, bankName: banks[ifsc] })
        : fieldProblem(422, "PG_IFSC_NOT_FOUND", "ifsc", "This IFSC was not found.");
    }),
    http.post(url("/portal/pg/v1/accounts/penny-drop"), ({ request }) => verifyBank(request)),
    http.get(url("/portal/pg/v1/accounts"), () => listAccounts()),
    http.post(url("/portal/pg/v1/accounts"), ({ request }) => addAccount(request)),
    http.post(url("/portal/pg/v1/customers/lookup"), async ({ request }) => {
      const rejected = guard(true);
      if (rejected) return rejected;
      const { mobile } = (await request.json()) as { mobile: string };
      if (!/^[6-9]\d{9}$/.test(mobile)) return problem(422, "VALIDATION_ERROR");
      const existing = [...customers.values()].find((row) => row.mobile === mobile);
      if (existing) return HttpResponse.json(existing);
      const customer: LookupPgCustomerApiResponse = {
        id: crypto.randomUUID(),
        mobile,
        email: null,
        name: null,
        status: "otp_required",
        digiLockerVerified: false,
      };
      customers.set(customer.id, customer);
      saveCustomers();
      return HttpResponse.json(customer);
    }),
    http.post(url("/portal/pg/v1/customers/:customerId/otp"), async ({ request, params }) => {
      const rejected = guard(true);
      if (rejected) return rejected;
      const customerId = String(params.customerId);
      const customer = customers.get(customerId);
      if (!customer) return problem(404, "PG_CUSTOMER_NOT_FOUND");
      const input = (await request.json()) as SendPgCustomerOtpApiArg["body"];
      if (
        input.purpose === "onboarding"
          ? customer.status !== "otp_required"
          : customer.status !== "verified"
      )
        return problem(409, "PG_CUSTOMER_STATE");
      if (input.purpose === "payment" && !customer.email) return problem(409, "PG_EMAIL_REQUIRED");
      const time = Date.now();
      const recent = [...otp.values()].filter(
        (item) =>
          item.customerId === customerId &&
          item.input.purpose === input.purpose &&
          time - item.time < 600_000,
      );
      if (recent.length >= 3) return problem(429, "PG_OTP_LIMIT");
      if (recent.some((item) => time - item.time < 30_000)) return problem(429, "PG_OTP_COOLDOWN");
      for (const item of recent) item.closed = true;
      const id = crypto.randomUUID();
      const expires = time + 300_000;
      otp.set(id, {
        id,
        customerId,
        input,
        time,
        expires,
        attempts: 0,
        verified: false,
        closed: false,
      });
      return HttpResponse.json({
        otpRef: id,
        expiresAt: iso(expires),
        resendAvailableAt: iso(time + 30_000),
        message: notices.otpSent,
      });
    }),
    http.post(
      url("/portal/pg/v1/customers/:customerId/otp/verify"),
      async ({ request, params }) => {
        const rejected = guard(true);
        if (rejected) return rejected;
        const customer = customers.get(String(params.customerId));
        if (!customer) return problem(404, "PG_CUSTOMER_NOT_FOUND");
        const body = (await request.json()) as { otpRef: string; otp: string };
        const item = otp.get(body.otpRef);
        if (!item || item.customerId !== customer.id || item.closed || item.expires <= Date.now())
          return problem(409, "PG_OTP_EXPIRED");
        if (item.attempts >= 3) return problem(429, "PG_OTP_LIMIT");
        if (body.otp !== "123456") {
          if (!item.verified) item.attempts++;
          return fieldProblem(422, "OTP_INVALID", "otp", "Enter the correct customer OTP.");
        }
        if (!item.verified && item.input.purpose === "onboarding") customer.status = "kyc_required";
        item.verified = true;
        saveCustomers();
        return HttpResponse.json({ customer, otpRef: item.id, message: notices.otpVerified });
      },
    ),
    http.post(url("/portal/pg/v1/customers/:customerId/digilocker/start"), ({ params }) => {
      const rejected = guard(true);
      if (rejected) return rejected;
      const customer = customers.get(String(params.customerId));
      if (!customer) return problem(404, "PG_CUSTOMER_NOT_FOUND");
      if (customer.status !== "kyc_required") return problem(409, "PG_CUSTOMER_STATE");
      // MSW stands in for the hosted provider before the UI opens the simulated return.
      Object.assign(customer, {
        status: "verified",
        digiLockerVerified: true,
        name: "Ravi Fictional",
      });
      saveCustomers();
      return HttpResponse.json({
        redirectUrl: `${mockOrigin()}/pg/return?customerId=${customer.id}`,
        expiresAt: iso(Date.now() + 600_000),
      });
    }),
    http.get(url("/portal/pg/v1/customers/:customerId/digilocker/status"), ({ params }) => {
      const rejected = guard();
      if (rejected) return rejected;
      const customer = customers.get(String(params.customerId));
      return customer ? HttpResponse.json(customer) : problem(404, "PG_CUSTOMER_NOT_FOUND");
    }),
    http.put(url("/portal/pg/v1/customers/:customerId/profile"), async ({ request, params }) => {
      const rejected = guard(true);
      if (rejected) return rejected;
      const customer = customers.get(String(params.customerId));
      if (!customer) return problem(404, "PG_CUSTOMER_NOT_FOUND");
      if (customer.status !== "verified") return problem(409, "PG_CUSTOMER_STATE");
      const { email } = (await request.json()) as { email: string };
      if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return problem(422, "VALIDATION_ERROR");
      customer.email = email;
      saveCustomers();
      return HttpResponse.json({ ...customer, message: notices.emailUpdated });
    }),
    http.get(url("/portal/pg/v1/customers/:customerId/accounts"), ({ params }) =>
      listAccounts(String(params.customerId)),
    ),
    http.post(
      url("/portal/pg/v1/customers/:customerId/accounts/penny-drop"),
      ({ request, params }) => verifyBank(request, String(params.customerId)),
    ),
    http.post(url("/portal/pg/v1/customers/:customerId/accounts"), ({ request, params }) =>
      addAccount(request, String(params.customerId)),
    ),
    http.get(
      url("/portal/pg/v1/wallet"),
      () => guard() ?? HttpResponse.json({ balance: balance(), currency: "INR" }),
    ),
    http.post(url("/portal/pg/v1/settlement/charges"), async ({ request }) => {
      const rejected = guard();
      if (rejected) return rejected;
      const result = settlementQuote((await request.json()) as QuotePgSettlementApiArg["body"]);
      return result instanceof Response ? result : HttpResponse.json(result);
    }),
    http.post(url("/portal/pg/v1/settlements"), async ({ request }) => {
      const rejected = guard(true);
      if (rejected) return rejected;
      const { tpin, expectedCharges, ...input } =
        (await request.json()) as CreatePgSettlementApiArg["body"];
      const pinError = verifyTpin(tpin);
      if (pinError) return pinError;
      const key = request.headers.get("idempotency-key");
      if (!key) return problem(422, "VALIDATION_ERROR");
      const hash = JSON.stringify({ ...input, expectedCharges });
      const existing = payouts.get(key);
      if (existing)
        return existing.input === hash
          ? HttpResponse.json(existing.payout)
          : problem(409, "IDEMPOTENCY_CONFLICT");
      const quote = settlementQuote(input);
      if (quote instanceof Response) return quote;
      if (quote.totalCharges !== expectedCharges) return problem(422, "QUOTE_INVALID");
      const { accountNumber, bankName, holderName, ifsc, accountType } = accounts.get(
        input.accountId,
      )!;
      const payout: CreatePgSettlementApiResponse = {
        ...quote,
        accountNumber,
        bankName,
        holderName,
        ifsc,
        accountType,
        id: crypto.randomUUID(),
        status: "success",
        createdAt: iso(Date.now()),
        message: notices.settled,
      };
      payouts.set(key, { input: hash, payout });
      storage?.setItem(payoutKey, JSON.stringify([...payouts]));
      return HttpResponse.json(payout, { status: 201 });
    }),
    http.get(url("/portal/pg/v1/stats"), ({ request }) => {
      const rejected = guard();
      if (rejected) return rejected;
      const period = new URL(request.url).searchParams.get("period");
      if (period !== "daily" && period !== "monthly") return problem(422, "VALIDATION_ERROR");
      const to = istDate.format(new Date());
      const from = period === "daily" ? to : to.slice(0, 8) + "01";
      const rows = successful().filter(
        ({ completedAt }) => completedAt && istDate.format(new Date(completedAt)) >= from,
      );
      const totals = config.categories.map(({ id }) =>
        rows
          .filter((row) => row.category === id)
          .reduce(
            (sum, row) => ({
              ...sum,
              count: sum.count + 1,
              amount: sum.amount + row.amount,
              fee: sum.fee + row.fee,
              settlementAmount: sum.settlementAmount + row.settlementAmount,
            }),
            { category: id, count: 0, amount: 0, fee: 0, settlementAmount: 0 },
          ),
      );
      return HttpResponse.json({ period, from, to, totals });
    }),
    http.get(url("/portal/pg/v1/reports"), () => guard() ?? HttpResponse.json({ items: reports })),
    http.get(url("/portal/pg/v1/reports/:reportId"), ({ request, params }) => {
      const rejected = guard();
      if (rejected) return rejected;
      const id = String(params.reportId);
      if (!reports.some((report) => report.id === id)) return problem(404, "PG_REPORT_NOT_FOUND");
      const query = new URL(request.url).searchParams;
      const report = reportRows(id, query);
      const { data, headers } = report;
      const transferActions = "actions" in report ? report.actions : undefined;
      const limit = Number(query.get("limit") ?? 25);
      const cursor = query.get("cursor");
      const after = cursor ? data.findIndex((row) => row[0] === cursor) + 1 : 0;
      if (cursor && !after) return problem(422, "PG_REPORT_CURSOR_INVALID");
      const page = data.slice(after, after + limit);
      const action = id === "settle-now" || id === "payment-history";
      return HttpResponse.json({
        rows: [headers, ...page],
        nextCursor: after + limit < data.length ? (page.at(-1)?.[0] ?? null) : null,
        ...((action || transferActions) && {
          actions: page.flatMap((row, index) => {
            const operation = action
              ? { name: "details", label: "Details", reference: row[0] }
              : transferActions?.get(row[0]!);
            return operation ? [{ rowIndex: index + 1, actions: [operation] }] : [];
          }),
        }),
      });
    }),
    http.get(url("/portal/pg/v1/reports/:reportId/export"), ({ request, params }) => {
      const rejected = guard();
      if (rejected) return rejected;
      const id = String(params.reportId);
      if (!reports.some((report) => report.id === id)) return problem(404, "PG_REPORT_NOT_FOUND");
      const { data, headers } = reportRows(id, new URL(request.url).searchParams);
      const csv = [headers, ...data]
        .map((row) => row.map((cell) => '"' + cell.replaceAll('"', '""') + '"').join(","))
        .join("\r\n");
      return new HttpResponse(csv, {
        headers: {
          "Content-Type": "text/csv; charset=utf-8",
          "Content-Disposition": `attachment; filename="${id}.csv"`,
        },
      });
    }),
    http.post(url("/portal/pg/v1/accounts/:id/verify"), async ({ request, params }) => {
      const rejected = guard(true);
      if (rejected) return rejected;
      const { otp } = (await request.json()) as VerifyPgAccountApiArg["body"];
      const account = accounts.get(String(params.id));
      if (!account || accountOwners.get(account.id) !== "")
        return problem(404, "PG_ACCOUNT_NOT_FOUND");
      if (account.status !== "pending") return HttpResponse.json(account);
      if (Date.parse(account.otpExpiresAt!) <= Date.now()) return problem(409, "PG_OTP_EXPIRED");
      const used = attempts.get(account.id) ?? 0;
      if (used >= 3) return problem(429, "PG_OTP_LIMIT");
      if (otp !== "123456") {
        attempts.set(account.id, used + 1);
        return problem(422, "OTP_INVALID");
      }
      const updated = { ...account, status: "active", otpExpiresAt: null } as const;
      accounts.set(account.id, updated);
      return HttpResponse.json(updated);
    }),
    http.put(url("/portal/pg/v1/accounts/:id/status"), async ({ request, params }) => {
      const rejected = guard(true);
      if (rejected) return rejected;
      const { status, tpin } = (await request.json()) as SetPgAccountStatusApiArg["body"];
      const pinError = verifyTpin(tpin);
      if (pinError) return pinError;
      const account = accounts.get(String(params.id));
      if (!account || accountOwners.get(account.id) !== "")
        return problem(404, "PG_ACCOUNT_NOT_FOUND");
      if (account.status === "pending") return problem(409, "PG_ACCOUNT_NOT_ACTIVE");
      const updated = { ...account, status };
      accounts.set(account.id, updated);
      return HttpResponse.json(updated);
    }),
  ];
}
