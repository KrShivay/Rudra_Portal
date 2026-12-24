import { http, HttpResponse } from "msw";
import type {
  AuthenticateAepsAgentApiArg,
  GetAepsAuthenticationApiResponse,
  GetTransactionApiResponse,
  ListAepsBanksApiResponse,
  StartAepsIntentApiArg,
  ProveAepsIntentApiArg,
} from "./generated-api";

const banks: ListAepsBanksApiResponse["items"] = [
  { iin: "900001", name: "Acorn Bank" },
  { iin: "900002", name: "Bluebell Bank" },
  { iin: "900003", name: "Cedar Bank" },
  { iin: "900004", name: "Dawn Bank" },
  { iin: "900005", name: "Elm Bank" },
  { iin: "900006", name: "Fern Bank" },
  { iin: "900007", name: "Grove Bank" },
  { iin: "900008", name: "Horizon Bank" },
];
const offset = 330 * 60_000;
const day = 86_400_000;
type Receipt = NonNullable<GetTransactionApiResponse["aepsReceipt"]>;

export function createAepsMocks() {
  const limits = {
    minAmount: 10_000,
    maxAmount: 1_000_000,
    step: 5_000,
    bankSteps: { "900002": 10_000 },
  };
  const validAmount = (amount: number, iin: string) =>
    amount >= limits.minAmount &&
    amount <= limits.maxAmount &&
    amount % (iin === "900002" ? limits.bankSteps["900002"] : limits.step) === 0;
  const flags = (kind: string, iin: string) => ({
    customerOtpRequired:
      (kind === "withdrawal" || kind === "aadhaar_pay") && ["900002", "900004"].includes(iin),
    perTxn2faRequired: ["900003", "900004"].includes(iin),
    ekycRequired: iin === "900004" && !ekycVerified,
  });
  const validCapture = (value: unknown) =>
    typeof value === "string" &&
    Number(/qScore["']?\s*[=:]\s*["']?(\d{1,3})/.exec(value)?.[1]) >= 40;
  const intents = new Map<
    string,
    {
      input: StartAepsIntentApiArg["body"];
      expires: number;
      sent: boolean;
      verified: boolean;
      attempts: number;
    }
  >();
  let ekycVerified = false;
  let expiresAt = 0;
  let attempts: number[] = [];
  const recent = new Set<(typeof banks)[number]>();
  const authenticated = () => Date.now() < expiresAt;

  function receiptDetails(details: Record<string, unknown>, amount: number) {
    const { kind, iin, customerMobile, aadhaar, consent, pidData } = details;
    const bank = banks.find((item) => item.iin === iin);
    if (
      (kind !== "withdrawal" &&
        kind !== "balance" &&
        kind !== "mini_statement" &&
        kind !== "aadhaar_pay" &&
        kind !== "cash_deposit") ||
      !bank ||
      typeof customerMobile !== "string" ||
      !/^\d{10}$/.test(customerMobile) ||
      typeof aadhaar !== "string" ||
      !/^\d{12}$/.test(aadhaar) ||
      consent !== true ||
      typeof pidData !== "string" ||
      !pidData ||
      pidData.length > 20_000 ||
      !Number.isInteger(amount) ||
      (kind === "balance" || kind === "mini_statement"
        ? amount !== 0
        : !validAmount(amount, String(iin)))
    )
      return undefined;

    if (amount > 0) {
      const required = flags(kind, bank.iin);
      const intent = intents.get(String(details.intentId));
      if (
        details.intentId &&
        (!intent ||
          intent.expires <= Date.now() ||
          intent.input.kind !== kind ||
          intent.input.amount !== amount ||
          intent.input.iin !== iin ||
          intent.input.customerMobile !== customerMobile)
      )
        return undefined;
      if (
        required.ekycRequired ||
        (required.customerOtpRequired && !intent?.verified) ||
        (required.perTxn2faRequired &&
          (!intent ||
            !validCapture((details.agentCapture as { pidData?: unknown } | undefined)?.pidData)))
      )
        return undefined;
    }

    return (rrn: string, completedAt: string): Receipt => {
      if (details.intentId) intents.delete(String(details.intentId));
      recent.delete(bank);
      recent.add(bank);
      const receipt: Receipt = {
        kind,
        bankName: bank.name,
        customerMobile,
        aadhaarMasked: "XXXXXXXX" + aadhaar.slice(-4),
        rrn,
        amount,
        completedAt,
      };
      if (kind === "cash_deposit") return { ...receipt, balance: 100_500_000 + amount };
      if (kind === "balance" || kind === "withdrawal")
        return { ...receipt, balance: 100_500_000 - amount };
      if (kind === "mini_statement") {
        const date = new Date(Date.now() + offset - day).toISOString().slice(0, 10);
        return {
          ...receipt,
          miniStatement: [
            { date, narration: "ATM withdrawal", direction: "debit", amount: 50_000 },
          ],
        };
      }
      return receipt;
    };
  }

  return {
    authenticated,
    receiptDetails,
    handlers(
      url: (path: string) => string,
      denied: () => Response | null | undefined,
      problem: (status: number, code: string) => Response,
    ) {
      return [
        http.get(url("/portal/aeps/v1/limits"), () => denied() ?? HttpResponse.json(limits)),
        http.post(url("/portal/aeps/v1/intents"), async ({ request }) => {
          const rejected = denied();
          if (rejected) return rejected;
          const input = (await request.json()) as StartAepsIntentApiArg["body"];
          if (
            !banks.some(({ iin }) => iin === input.iin) ||
            !/^[6-9]\d{9}$/.test(input.customerMobile)
          )
            return problem(422, "VALIDATION_ERROR");
          if (!validAmount(input.amount, input.iin)) return problem(422, "AMOUNT_OUT_OF_RANGE");
          const intentId = crypto.randomUUID();
          const expires = Date.now() + 600_000;
          intents.set(intentId, { input, expires, sent: false, verified: false, attempts: 0 });
          return HttpResponse.json({
            intentId,
            expiresAt: new Date(expires).toISOString(),
            ...flags(input.kind, input.iin),
          });
        }),
        http.post(url("/portal/aeps/v1/intents/:intentId/proofs"), async ({ request, params }) => {
          const rejected = denied();
          if (rejected) return rejected;
          const intent = intents.get(String(params.intentId));
          if (!intent || intent.expires <= Date.now()) return problem(422, "AEPS_INTENT_REQUIRED");
          const proof = (await request.json()) as ProveAepsIntentApiArg["body"];
          if (proof.action === "ekyc") {
            if (intent.input.iin !== "900004" || !validCapture(proof.pidData))
              return problem(422, "KYC_FAILED");
            ekycVerified = true;
          } else {
            if (!flags(intent.input.kind, intent.input.iin).customerOtpRequired)
              return problem(422, "VALIDATION_ERROR");
            if (proof.action === "send_otp") intent.sent = true;
            else if (!intent.sent || intent.attempts >= 5 || proof.otp !== "123456") {
              if (intent.sent) intent.attempts++;
              return problem(422, "OTP_INVALID");
            } else intent.verified = true;
          }
          return HttpResponse.json({ accepted: true });
        }),
        http.get(url("/portal/aeps/v1/banks"), () => {
          const rejected = denied();
          if (rejected) return rejected;
          const lastFive = [...recent].reverse().slice(0, 5);
          return HttpResponse.json({
            items: [...lastFive, ...banks.filter((bank) => !lastFive.includes(bank))],
            recent: lastFive,
          } satisfies ListAepsBanksApiResponse);
        }),
        http.get(
          url("/portal/aeps/v1/authentication"),
          () =>
            denied() ??
            HttpResponse.json<GetAepsAuthenticationApiResponse>(
              authenticated()
                ? { authenticated: true, validUntil: new Date(expiresAt).toISOString() }
                : { authenticated: false, validUntil: null },
            ),
        ),
        http.post(url("/portal/aeps/v1/authenticate"), async ({ request }) => {
          const rejected = denied();
          if (rejected) return rejected;
          const raw = await request.text();
          if (new TextEncoder().encode(raw).length > 64 * 1024)
            return problem(413, "PAYLOAD_TOO_LARGE");
          const now = Date.now();
          attempts = attempts.filter((at) => now - at < 600_000);
          if (attempts.length >= 5) return problem(429, "RATE_LIMITED");
          attempts.push(now);
          const { pidData, deviceInfo } = JSON.parse(raw) as AuthenticateAepsAgentApiArg["body"];
          if (typeof pidData !== "string" || !pidData || pidData.length > 20_000 || !deviceInfo)
            return problem(422, "VALIDATION_ERROR");
          const score = /qScore["']?\s*[=:]\s*["']?(\d{1,3})/.exec(pidData)?.[1];
          // Mock captures may come from a simulated RD device without a qScore.
          if (score !== undefined && Number(score) < 40) return problem(422, "AGENT_AUTH_FAILED");
          expiresAt = (Math.floor((now + offset) / day) + 1) * day - offset;
          return HttpResponse.json({ validUntil: new Date(expiresAt).toISOString() });
        }),
      ];
    },
  };
}
