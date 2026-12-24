import { http, HttpResponse } from "msw";
import { mockOutcomeMessage } from "./mock-messages";
import type {
  CreateNetworkTransferApiArg,
  GetNetworkConsentApiResponse as Consent,
  GetNetworkTransferApiResponse as Transfer,
  LookupNetworkRecipientApiArg,
  LookupNetworkRecipientApiResponse as Recipient,
  QuoteNetworkTransferApiArg,
  QuoteNetworkTransferApiResponse as Quote,
  SetNetworkConsentApiArg,
  SetNetworkReversalConsentApiArg,
} from "./generated-api";

const istDay = (time: number) => new Date(time + 19_800_000).toISOString().slice(0, 10);
const managerId = "00000000-0000-4000-8000-0000000000d0";
const member = (
  n: number,
  name: string,
  mobile: string,
  status: Recipient["status"],
  consented: boolean,
) => ({
  id: `00000000-0000-4000-8000-00000000000${n}`,
  name,
  mobile,
  status,
  consented,
  reversible: consented,
  balance: 100_000,
});
const terms =
  "Allow your current distributor to send credit to your wallet. You can withdraw consent for future credits at any time.";
const maxAmount = 500_000;

/** Mock network members, lookups, quotes, transfers and consent; mobile endings 01, 02 and amount 99.01/99.02 mirror the simulator. */
export function networkHandlers(
  url: (path: string) => string,
  guard: (write?: boolean) => Response | null,
  verifyTpin: (tpin: string | undefined) => Response | null,
  problem: (status: number, code: string) => Response,
  distributor: boolean,
  seededDetail?: (id: string) => Transfer | undefined,
) {
  const members = [
    member(1, "Asha Fictional", "9000000010", "active", true),
    member(2, "Bharat Sample", "9000000020", "active", false),
    member(3, "Chitra Demo", "9000000030", "inactive", true),
    member(4, "Dev Pending", "9000000040", "pending", false),
    member(5, "Esha Declined", "9000000001", "active", true),
    member(6, "Farid Slow", "9000000002", "active", true),
  ];
  const other = member(7, "Gita Otherline", "9000000070", "active", false);
  let consent: Consent = {
    accepted: false,
    managerId,
    termsVersion: "1",
    terms,
    updatedAt: null,
    reversal: {
      accepted: false,
      termsVersion: "reversal-1",
      terms:
        "Allow your current distributor to pull funds from your wallet. You can withdraw consent for future reversals at any time.",
      updatedAt: null,
    },
  };
  let challenge:
    { challengeId: string; issuedAt: number; sendsLeft: number; attemptsLeft: number } | undefined;
  const quotes = new Map<string, Quote>();
  const attempts = new Map<
    string,
    { quoteId: string; total: number; remarks: string | null; transfer: Transfer }
  >();
  const sender = () => guard() ?? (distributor ? null : problem(403, "NETWORK_NOT_SENDER"));
  function current(transfer: Transfer): Transfer {
    const settledAt = Date.parse(transfer.createdAt) + 8000;
    return transfer.status === "pending" && Date.now() >= settledAt
      ? { ...transfer, status: "success", completedAt: new Date(settledAt).toISOString() }
      : transfer;
  }
  const transfers = () => [...attempts.values()].map(({ transfer }) => current(transfer)).reverse();
  const available = (id: string, balance: number) =>
    transfers().reduce((value, transfer) => {
      if (transfer.counterparty.id !== id || transfer.status === "failed") return value;
      if (transfer.kind === "reversal") return value - transfer.amount;
      return transfer.status === "success" ? value + transfer.amount : value;
    }, balance);
  const byId = (id: string) => [...members, other].find((item) => item.id === id);

  return [
    http.post(url("/portal/network/v1/members/search"), async ({ request }) => {
      const denied = sender();
      if (denied) return denied;
      const { search = "" } = (await request.json()) as { search?: string };
      const text = search.toLowerCase();
      const items = members.filter(
        (item) =>
          item.name.toLowerCase().includes(text) || item.mobile.includes(text) || item.id === text,
      );
      return HttpResponse.json({
        items: items.map((item) => ({ ...item, balance: available(item.id, item.balance) })),
        nextCursor: null,
      });
    }),
    http.post(url("/portal/network/v1/lookup"), async ({ request }) => {
      const denied = sender();
      if (denied) return denied;
      const { identifier } = (await request.json()) as LookupNetworkRecipientApiArg["body"];
      const found = [other].find((item) => item.id === identifier || item.mobile === identifier);
      return found
        ? HttpResponse.json({ ...found, consented: false })
        : problem(404, "NETWORK_RECIPIENT_NOT_FOUND");
    }),
    http.post(url("/portal/network/v1/quote"), async ({ request }) => {
      const denied = sender();
      if (denied) return denied;
      const { kind, recipientId, amount } =
        (await request.json()) as QuoteNetworkTransferApiArg["body"];
      const found = byId(recipientId);
      if (!found || (kind !== "inter_network") !== members.includes(found))
        return problem(
          404,
          kind === "reversal" ? "NETWORK_NOT_DIRECT_MEMBER" : "NETWORK_RECIPIENT_NOT_FOUND",
        );
      if (found.status !== "active") return problem(409, "NETWORK_RECIPIENT_INACTIVE");
      if (kind === "credit" && !found.consented) return problem(409, "NETWORK_NOT_CONSENTED");
      if (kind === "reversal" && !found.reversible)
        return problem(409, "NETWORK_REVERSAL_NOT_CONSENTED");
      if (
        !Number.isInteger(amount) ||
        amount < 100 ||
        amount > maxAmount ||
        (kind === "reversal" && amount % 100)
      )
        return problem(422, "NETWORK_LIMIT_EXCEEDED");
      const fee = kind === "inter_network" ? 200 : 0;
      const quote: Quote = {
        kind,
        recipientId,
        amount,
        id: crypto.randomUUID(),
        recipient: { id: found.id, name: found.name, mobile: found.mobile },
        fee,
        total: amount + fee,
        minAmount: 100,
        maxAmount,
        expiresAt: new Date(Date.now() + 300_000).toISOString(),
      };
      quotes.set(quote.id, quote);
      return HttpResponse.json(quote);
    }),
    ...["transfers", "reversals"].map((operation) =>
      http.post(url(`/portal/network/v1/${operation}`), async ({ request }) => {
        const reversal = operation === "reversals";
        const denied = sender();
        if (denied) return denied;
        const { quoteId, expectedTotal, remarks, tpin } =
          (await request.json()) as CreateNetworkTransferApiArg["body"] & { tpin?: string };
        const auth = verifyTpin(tpin);
        if (auth) return auth;
        const key = request.headers.get("idempotency-key");
        if (!key) return problem(422, "VALIDATION_ERROR");
        const prior = attempts.get(key);
        if (prior)
          return (prior.transfer.kind === "reversal") === reversal &&
            prior.quoteId === quoteId &&
            prior.total === expectedTotal &&
            prior.remarks === (remarks || null)
            ? HttpResponse.json(current(prior.transfer))
            : problem(409, "IDEMPOTENCY_CONFLICT");
        const quote = quotes.get(quoteId);
        if (
          !quote ||
          (quote.kind === "reversal") !== reversal ||
          Date.parse(quote.expiresAt) <= Date.now() ||
          quote.total !== expectedTotal ||
          [...attempts.values()].some((attempt) => attempt.quoteId === quoteId)
        )
          return problem(422, "QUOTE_INVALID");
        const { mobile } = quote.recipient;
        const member = byId(quote.recipient.id)!;
        if (reversal && !member.reversible) return problem(409, "NETWORK_REVERSAL_NOT_CONSENTED");
        const insufficient = reversal && available(member.id, member.balance) < quote.amount;
        const status: Transfer["status"] =
          insufficient || mobile.endsWith("01") || quote.amount === 9901
            ? "failed"
            : mobile.endsWith("02") || quote.amount === 9902
              ? "pending"
              : "success";
        const createdAt = new Date().toISOString();
        const transfer: Transfer = {
          id: crypto.randomUUID(),
          kind: quote.kind,
          direction: reversal ? "received" : "sent",
          counterparty: { id: quote.recipient.id, name: quote.recipient.name, mobile },
          amount: quote.amount,
          fee: quote.fee,
          total: quote.total,
          remarks: remarks || null,
          status,
          reason: insufficient
            ? "NETWORK_MEMBER_BALANCE_INSUFFICIENT"
            : status === "failed"
              ? "PARTNER_DECLINED"
              : null,
          createdAt,
          completedAt: status === "pending" ? null : createdAt,
          message: mockOutcomeMessage("network", status),
        };
        attempts.set(key, { quoteId, total: expectedTotal, remarks: remarks || null, transfer });
        return HttpResponse.json(transfer, { status: 201 });
      }),
    ),
    http.get(url("/portal/network/v1/reversals/by-key/:key"), ({ params }) => {
      const denied = sender();
      if (denied) return denied;
      const attempt = attempts.get(String(params.key));
      return HttpResponse.json({
        transfer: attempt?.transfer.kind === "reversal" ? current(attempt.transfer) : null,
      });
    }),
    ...["transfers", "reversals"].map((operation) =>
      http.get(url(`/portal/network/v1/${operation}/:id`), ({ params }) => {
        const blocked = guard();
        if (blocked) return blocked;
        const found =
          transfers().find(({ id }) => id === params.id) ?? seededDetail?.(String(params.id));
        return found && (operation === "transfers" || found.kind === "reversal")
          ? HttpResponse.json({
              ...found,
              message: found.message ?? mockOutcomeMessage("network", found.status),
            })
          : problem(404, "NETWORK_TRANSFER_NOT_FOUND");
      }),
    ),
    http.get(url("/portal/network/v1/transfers"), ({ request }) => {
      const blocked = guard();
      if (blocked) return blocked;
      const query = new URL(request.url).searchParams;
      const kind = query.get("kind");
      const direction = query.get("direction");
      const cursor = query.get("cursor");
      const limit = Number(query.get("limit") ?? 25);
      const from = query.get("from") ?? istDay(Date.now());
      const to = query.get("to") ?? istDay(Date.now());
      const filtered = transfers().filter((item) => {
        const date = istDay(Date.parse(item.createdAt));
        return (
          item.status === "success" &&
          from <= date &&
          date <= to &&
          (!kind || item.kind === kind) &&
          (!direction || item.direction === direction)
        );
      });
      const start = cursor ? filtered.findIndex(({ id }) => id === cursor) + 1 : 0;
      if (cursor && start === 0) return problem(422, "VALIDATION_ERROR");
      const items = filtered.slice(start, start + limit);
      return HttpResponse.json({
        items,
        nextCursor: start + limit < filtered.length ? items.at(-1)!.id : null,
      });
    }),
    http.get(url("/portal/network/v1/consent"), () => guard() ?? HttpResponse.json(consent)),
    http.post(url("/portal/network/v1/consent/otp"), async ({ request }) => {
      const blocked = guard(true);
      if (blocked) return blocked;
      const body = (await request.json()) as SetNetworkReversalConsentApiArg["body"];
      if (body.managerId !== managerId || body.termsVersion !== consent.reversal.termsVersion)
        return problem(409, "NETWORK_CONSENT_CHANGED");
      const previous =
        challenge && Date.now() - challenge.issuedAt < 300_000 ? challenge : undefined;
      if (previous?.sendsLeft === 0) return problem(429, "OTP_LIMIT_REACHED");
      const resendIn = 30;
      if (previous && Date.now() - previous.issuedAt < resendIn * 1000)
        return problem(429, "OTP_RESEND_COOLDOWN");
      challenge = {
        challengeId: crypto.randomUUID(),
        issuedAt: Date.now(),
        sendsLeft: (previous?.sendsLeft ?? 3) - 1,
        attemptsLeft: 3,
      };
      return HttpResponse.json({
        challengeId: challenge.challengeId,
        expiresIn: 300,
        resendIn,
        sendsLeft: challenge.sendsLeft,
      });
    }),
    http.get(
      url("/portal/network/v1/consent/otp/:id/delivery"),
      ({ params }) =>
        guard() ??
        (challenge?.challengeId === params.id
          ? HttpResponse.json({ status: "sent" })
          : problem(404, "OTP_EXPIRED")),
    ),
    http.post(url("/portal/network/v1/consent"), async ({ request }) => {
      const blocked = guard(true);
      if (blocked) return blocked;
      const body = (await request.json()) as SetNetworkReversalConsentApiArg["body"];
      if (body.managerId !== managerId || body.termsVersion !== consent.reversal.termsVersion)
        return problem(409, "NETWORK_CONSENT_CHANGED");
      if (body.accepted) {
        if (!body.otp) return problem(422, "NETWORK_REVERSAL_OTP_REQUIRED");
        if (
          !challenge ||
          body.otp.challengeId !== challenge.challengeId ||
          Date.now() - challenge.issuedAt >= 300_000 ||
          !challenge.attemptsLeft
        )
          return problem(422, "OTP_EXPIRED");
        if (body.otp.code !== "123456") {
          const failure = (await problem(422, "OTP_INVALID").json()) as object;
          return HttpResponse.json(
            { ...failure, attemptsLeft: --challenge.attemptsLeft },
            { status: 422 },
          );
        }
        challenge.attemptsLeft = 0;
      }
      consent = {
        ...consent,
        reversal: {
          ...consent.reversal,
          accepted: body.accepted,
          updatedAt: new Date().toISOString(),
        },
      };
      members[0]!.reversible = body.accepted;
      return HttpResponse.json(consent);
    }),
    http.put(url("/portal/network/v1/consent"), async ({ request }) => {
      const blocked = guard(true);
      if (blocked) return blocked;
      const body = (await request.json()) as SetNetworkConsentApiArg["body"];
      if (body.managerId !== managerId || body.termsVersion !== consent.termsVersion)
        return problem(409, "NETWORK_CONSENT_CHANGED");
      consent = { ...consent, accepted: body.accepted, updatedAt: new Date().toISOString() };
      const first = members[0]!;
      first.consented = body.accepted;
      return HttpResponse.json(consent);
    }),
  ];
}
