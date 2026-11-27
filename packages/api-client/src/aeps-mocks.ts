import { http, HttpResponse } from "msw";
import type {
  AuthenticateAepsAgentApiArg,
  GetAepsAuthenticationApiResponse,
  GetTransactionApiResponse,
  ListAepsBanksApiResponse,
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
        kind !== "aadhaar_pay") ||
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
      (kind === "balance" || kind === "mini_statement" ? amount !== 0 : amount < 1)
    )
      return undefined;

    return (rrn: string, completedAt: string): Receipt => {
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
        http.get(url("/aeps/banks"), () => {
          const rejected = denied();
          if (rejected) return rejected;
          const lastFive = [...recent].reverse().slice(0, 5);
          return HttpResponse.json({
            items: [...lastFive, ...banks.filter((bank) => !lastFive.includes(bank))],
            recent: lastFive,
          } satisfies ListAepsBanksApiResponse);
        }),
        http.get(
          url("/aeps/authentication"),
          () =>
            denied() ??
            HttpResponse.json<GetAepsAuthenticationApiResponse>(
              authenticated()
                ? { authenticated: true, validUntil: new Date(expiresAt).toISOString() }
                : { authenticated: false, validUntil: null },
            ),
        ),
        http.post(url("/aeps/authenticate"), async ({ request }) => {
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
