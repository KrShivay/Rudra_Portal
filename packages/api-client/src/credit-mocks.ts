import { http, HttpResponse } from "msw";
import type {
  CreateCreditRequestApiArg,
  GetCreditAccountsApiResponse,
  GetCreditRequestApiResponse,
  ListCreditDepositBanksApiResponse,
  ListCreditDepositBranchesApiResponse,
} from "./generated-api";

const accounts: GetCreditAccountsApiResponse["accounts"] = [
  {
    id: "00000000-0000-4000-8000-000000000101",
    bankName: "Fictional Bank",
    accountLast4: "0001",
    ifsc: "FICT0000001",
    modes: ["neft", "rtgs", "imps"],
  },
  {
    id: "00000000-0000-4000-8000-000000000102",
    bankName: "Fictional Cooperative Bank",
    accountLast4: "0002",
    ifsc: "FICT0000002",
    modes: ["neft", "imps", "cash"],
  },
];
const limits = { minAmount: 10_000, maxAmount: 50_000_000 };
const depositBanks: ListCreditDepositBanksApiResponse["banks"] = [
  {
    ...accounts[0],
    modes: [...accounts[0].modes, "cheque"],
    depositDetails: {
      accountNumber: "100000000001",
      accountHolder: "Fictional Wallet Services",
      accountBranch: "Main branch",
      challanTemplate: null,
      instructions: "Ask the branch for a deposit receipt.",
    },
    hasCashBranches: false,
  },
  {
    ...accounts[1],
    depositDetails: {
      accountNumber: "100000000002",
      accountHolder: "Fictional Wallet Services",
      accountBranch: "Central branch",
      challanTemplate: "pnb",
      instructions: "Keep your cash deposit receipt for the wallet request.",
    },
    hasCashBranches: true,
  },
];
const cashBranches: ListCreditDepositBranchesApiResponse["items"] = [
  {
    name: "Central branch",
    city: "Pune",
    state: "Maharashtra",
    address: "10 Sample Road",
    pinCode: "411001",
  },
  ...Array.from({ length: 25 }, (_, index) => ({
    name: `Fictional branch ${index + 1}`,
    city: "Mumbai",
    state: "Maharashtra",
    address: `${index + 1} Fictional Street`,
    pinCode: "400001",
  })),
];
const slipTypes = ["image/png", "image/jpeg", "application/pdf"];
const istDate = (time: number) => new Date(time + 330 * 60_000).toISOString().slice(0, 10);
const toAccount = ({ bankName, accountLast4 }: (typeof accounts)[number]) => ({
  bankName,
  accountLast4,
});
type CreditView = GetCreditRequestApiResponse;

export function creditHandlers(
  url: (path: string) => string,
  scenario: string,
  session: () => Response | null,
  problem: (status: number, code: string) => Response,
) {
  const requests = new Map<string, CreditView>();
  const slips = new Set<string>();
  const attempts = new Map<string, { id: string; payload: string }>();
  const references = new Set<string>();
  if (scenario !== "empty-list") {
    const now = Date.now();
    for (let index = 0; index < 28; index++) {
      const account = accounts[index % accounts.length];
      const created = now - index * 30_000;
      const at = new Date(created).toISOString();
      const state = (["pending", "success", "failed"] as const)[index % 3];
      const mode = account.modes[index % account.modes.length];
      const reference = `FICT${String(index).padStart(6, "0")}`;
      const view: CreditView = {
        id: `00000000-0000-4000-8000-${String(500 + index).padStart(12, "0")}`,
        account: toAccount(account),
        mode,
        amount: 250_000 + index * 10_000,
        depositDate: istDate(created),
        utrLast4: mode === "cash" ? null : reference.slice(-4),
        branch: mode === "cash" ? "Central branch" : null,
        remarks: index === 0 ? "Transfer for wallet funding" : null,
        hasSlip: index === 0,
        state,
        reason: state === "failed" ? { code: index === 5 ? "CANCELLED" : "UTR_NOT_FOUND" } : null,
        createdAt: at,
        updatedAt: at,
        decidedAt: state === "pending" ? null : at,
      };
      requests.set(view.id, view);
      if (mode !== "cash") references.add(`${account.id}:${reference}`);
    }
  }
  const denied = () =>
    scenario === "server-error"
      ? problem(503, "SERVICE_UNAVAILABLE")
      : scenario === "unauthorized"
        ? problem(401, "SESSION_EXPIRED")
        : session();
  return [
    http.get(url("/credit/accounts"), () => denied() ?? HttpResponse.json({ accounts, limits })),
    http.get(
      url("/credit/deposit-banks"),
      () => denied() ?? HttpResponse.json({ banks: scenario === "empty-list" ? [] : depositBanks }),
    ),
    http.get(url("/credit/deposit-banks/:id/branches"), ({ params, request }) => {
      const blocked = denied();
      if (blocked) return blocked;
      if (params.id !== accounts[1].id) return problem(404, "NOT_FOUND");
      const query = new URL(request.url).searchParams;
      const term = (query.get("search") ?? "").trim().toLowerCase();
      const offset = Number(query.get("offset") ?? 0);
      const matches = cashBranches.filter((branch) =>
        Object.values(branch).some((value) => value.toLowerCase().includes(term)),
      );
      const end = offset + 25;
      return HttpResponse.json({
        items: matches.slice(offset, end),
        nextOffset: end < matches.length ? end : null,
      });
    }),
    http.post(url("/credit/slips"), async ({ request }) => {
      const blocked = denied();
      if (blocked) return blocked;
      const type = request.headers.get("Content-Type")?.split(";")[0] ?? "";
      if (!slipTypes.includes(type)) return problem(415, "UNSUPPORTED_FILE");
      const { byteLength } = await request.arrayBuffer();
      if (byteLength > 1_048_576) return problem(413, "FILE_TOO_LARGE");
      if (!byteLength) return problem(422, "UNSUPPORTED_FILE");
      const slipId = crypto.randomUUID();
      slips.add(slipId);
      return HttpResponse.json({ slipId }, { status: 201 });
    }),
    http.post(url("/credit/requests"), async ({ request }) => {
      const blocked = denied();
      if (blocked) return blocked;
      const key = request.headers.get("Idempotency-Key");
      const body = (await request.json()) as CreateCreditRequestApiArg["body"];
      const payload = JSON.stringify(body);
      const previous = key && attempts.get(key);
      if (previous)
        return previous.payload === payload
          ? HttpResponse.json(requests.get(previous.id))
          : problem(409, "IDEMPOTENCY_CONFLICT");
      const account = accounts.find(({ id }) => id === body.accountId);
      const now = Date.now();
      const utr = body.mode === "cash" ? undefined : body.utr?.toUpperCase();
      if (
        !key ||
        !account ||
        !account.modes.includes(body.mode) ||
        !Number.isInteger(body.amount) ||
        body.amount < limits.minAmount ||
        body.amount > limits.maxAmount ||
        !/^\d{4}-\d{2}-\d{2}$/.test(body.depositDate) ||
        body.depositDate < istDate(now - 30 * 86_400_000) ||
        body.depositDate > istDate(now) ||
        (body.mode !== "cash" && !/^[A-Z0-9]{6,22}$/.test(utr ?? ""))
      )
        return problem(422, "VALIDATION_ERROR");
      if (body.slipId && !slips.has(body.slipId)) return problem(422, "INVALID_SLIP");
      const reference = utr && `${account.id}:${utr}`;
      if (reference && (scenario === "duplicate-utr" || references.has(reference)))
        return problem(409, "DUPLICATE_UTR");
      const at = new Date(now).toISOString();
      const view: CreditView = {
        id: crypto.randomUUID(),
        account: toAccount(account),
        mode: body.mode,
        amount: body.amount,
        depositDate: body.depositDate,
        utrLast4: utr?.slice(-4) ?? null,
        branch: body.mode === "cash" ? (body.branch ?? null) : null,
        remarks: body.remarks ?? null,
        hasSlip: Boolean(body.slipId),
        state: "pending",
        reason: null,
        createdAt: at,
        updatedAt: at,
        decidedAt: null,
      };
      requests.set(view.id, view);
      attempts.set(key, { id: view.id, payload });
      if (reference) references.add(reference);
      if (body.slipId) slips.delete(body.slipId);
      return HttpResponse.json(view, { status: 201 });
    }),
    http.get(url("/credit/requests"), ({ request }) => {
      const blocked = denied();
      if (blocked) return blocked;
      const query = new URL(request.url).searchParams;
      const from = query.get("from") ?? "";
      const to = query.get("to") ?? "";
      const days = (Date.parse(to) - Date.parse(from)) / 86_400_000;
      if (!Number.isFinite(days) || days < 0 || days >= 31) return problem(422, "VALIDATION_ERROR");
      const state = query.get("state");
      const cursor = query.get("cursor");
      const key = (item: CreditView) => `${item.createdAt}:${item.id}`;
      const items = [...requests.values()]
        .filter((item) => {
          const day = istDate(Date.parse(item.createdAt));
          return (
            day >= from &&
            day <= to &&
            (!state || item.state === state) &&
            (!cursor || key(item) < cursor)
          );
        })
        .sort((a, b) => key(b).localeCompare(key(a)));
      return HttpResponse.json({
        items: items.slice(0, 25),
        nextCursor: items.length > 25 ? key(items[24]) : null,
      });
    }),
    http.get(url("/credit/requests/:id"), ({ params }) => {
      const blocked = denied();
      if (blocked) return blocked;
      const item = requests.get(String(params.id));
      return item ? HttpResponse.json(item) : problem(404, "CREDIT_REQUEST_NOT_FOUND");
    }),
    http.post(url("/credit/requests/:id/cancel"), ({ params }) => {
      const blocked = denied();
      if (blocked) return blocked;
      const item = requests.get(String(params.id));
      if (!item) return problem(404, "CREDIT_REQUEST_NOT_FOUND");
      if (item.reason?.code === "CANCELLED") return HttpResponse.json(item);
      if (item.state !== "pending") return problem(409, "NOT_CANCELLABLE");
      const at = new Date().toISOString();
      const cancelled: CreditView = {
        ...item,
        state: "failed",
        reason: { code: "CANCELLED" },
        updatedAt: at,
        decidedAt: at,
      };
      requests.set(item.id, cancelled);
      return HttpResponse.json(cancelled);
    }),
  ];
}
