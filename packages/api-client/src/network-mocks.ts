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
} from "./generated-api";

const istDay = (time: number) => new Date(time + 19_800_000).toISOString().slice(0, 10);
const managerId = "00000000-0000-4000-8000-0000000000d0";
const member = (
  n: number,
  name: string,
  mobile: string,
  status: Recipient["status"],
  consented: boolean,
) =>
  ({
    id: `00000000-0000-4000-8000-00000000000${n}`,
    name,
    mobile,
    status,
    consented,
  }) satisfies Recipient;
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
  const members: Recipient[] = [
    member(1, "Asha Fictional", "9000000010", "active", true),
    member(2, "Bharat Sample", "9000000020", "active", false),
    member(3, "Chitra Demo", "9000000030", "inactive", true),
    member(4, "Dev Pending", "9000000040", "pending", false),
    member(5, "Esha Declined", "9000000001", "active", true),
    member(6, "Farid Slow", "9000000002", "active", true),
  ];
  const other = member(7, "Gita Otherline", "9000000070", "active", false);
  let consent: Consent = { accepted: false, managerId, termsVersion: "1", terms, updatedAt: null };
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
  const byId = (id: string) => [...members, other].find((item) => item.id === id);

  return [
    http.post(url("/network/members/search"), async ({ request }) => {
      const denied = sender();
      if (denied) return denied;
      const { search = "" } = (await request.json()) as { search?: string };
      const text = search.toLowerCase();
      const items = members.filter(
        (item) =>
          item.name.toLowerCase().includes(text) || item.mobile.includes(text) || item.id === text,
      );
      return HttpResponse.json({ items, nextCursor: null });
    }),
    http.post(url("/network/lookup"), async ({ request }) => {
      const denied = sender();
      if (denied) return denied;
      const { identifier } = (await request.json()) as LookupNetworkRecipientApiArg["body"];
      const found = [other].find((item) => item.id === identifier || item.mobile === identifier);
      return found
        ? HttpResponse.json({ ...found, consented: false })
        : problem(404, "NETWORK_RECIPIENT_NOT_FOUND");
    }),
    http.post(url("/network/quote"), async ({ request }) => {
      const denied = sender();
      if (denied) return denied;
      const { kind, recipientId, amount } =
        (await request.json()) as QuoteNetworkTransferApiArg["body"];
      const found = byId(recipientId);
      if (!found || (kind === "credit") !== members.includes(found))
        return problem(404, "NETWORK_RECIPIENT_NOT_FOUND");
      if (found.status !== "active") return problem(409, "NETWORK_RECIPIENT_INACTIVE");
      if (kind === "credit" && !found.consented) return problem(409, "NETWORK_NOT_CONSENTED");
      if (!Number.isInteger(amount) || amount < 100 || amount > maxAmount)
        return problem(422, "NETWORK_LIMIT_EXCEEDED");
      const fee = kind === "credit" ? 0 : 200;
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
    http.post(url("/network/transfers"), async ({ request }) => {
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
        return prior.quoteId === quoteId &&
          prior.total === expectedTotal &&
          prior.remarks === (remarks || null)
          ? HttpResponse.json(current(prior.transfer))
          : problem(409, "IDEMPOTENCY_CONFLICT");
      const quote = quotes.get(quoteId);
      if (
        !quote ||
        Date.parse(quote.expiresAt) <= Date.now() ||
        quote.total !== expectedTotal ||
        [...attempts.values()].some((attempt) => attempt.quoteId === quoteId)
      )
        return problem(422, "QUOTE_INVALID");
      const { mobile } = quote.recipient;
      const status: Transfer["status"] =
        mobile.endsWith("01") || quote.amount === 9901
          ? "failed"
          : mobile.endsWith("02") || quote.amount === 9902
            ? "pending"
            : "success";
      const createdAt = new Date().toISOString();
      const transfer: Transfer = {
        id: crypto.randomUUID(),
        kind: quote.kind,
        direction: "sent",
        counterparty: { id: quote.recipient.id, name: quote.recipient.name, mobile },
        amount: quote.amount,
        fee: quote.fee,
        total: quote.total,
        remarks: remarks || null,
        status,
        reason: status === "failed" ? "PARTNER_DECLINED" : null,
        createdAt,
        completedAt: status === "pending" ? null : createdAt,
        message: mockOutcomeMessage("network", status),
      };
      attempts.set(key, { quoteId, total: expectedTotal, remarks: remarks || null, transfer });
      return HttpResponse.json(transfer, { status: 201 });
    }),
    http.get(url("/network/transfers/:id"), ({ params }) => {
      const blocked = guard();
      if (blocked) return blocked;
      const found =
        transfers().find(({ id }) => id === params.id) ?? seededDetail?.(String(params.id));
      return found
        ? HttpResponse.json({
            ...found,
            message: found.message ?? mockOutcomeMessage("network", found.status),
          })
        : problem(404, "NETWORK_TRANSFER_NOT_FOUND");
    }),
    http.get(url("/network/transfers"), ({ request }) => {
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
    http.get(url("/network/consent"), () => guard() ?? HttpResponse.json(consent)),
    http.put(url("/network/consent"), async ({ request }) => {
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
