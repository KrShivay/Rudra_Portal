import { http, HttpResponse } from "msw";
import { mockOutcomeMessage } from "./mock-messages";
import type {
  CreateCreditRequestApiArg,
  EditCreditRequestApiArg,
  GetCreditAccountsApiResponse,
  GetCreditRequestApiResponse,
  ListCreditDepositBanksApiResponse,
  ListCreditDepositBranchesApiResponse,
  ListReportApiResponse,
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
const limits = { minAmount: 10_000, maxAmount: 50_000_000, depositDateWindowDays: 30 };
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
  problem: (status: number, code: string, attemptsLeft?: number, extra?: object) => Response,
  verifyTpin: (value?: string) => Response | null,
  nowAt: number,
) {
  const requests = new Map<string, CreditView>();
  const slips = new Set<string>();
  const attempts = new Map<string, { id: string; payload: string }>();
  const references = new Set<string>();
  const edited = new Map<string, { id: string; payload: string; view: CreditView }>();
  if (scenario !== "empty-list") {
    const now = nowAt;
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
        utr: mode === "cash" ? null : reference,
        utrLast4: mode === "cash" ? null : reference.slice(-4),
        branch: "Central branch",
        branchName: "Central branch",
        branchCode: "PUNE1",
        slipId: index === 0 ? "00000000-0000-4000-8000-000000000900" : null,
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
  const handlers = [
    http.get(
      url("/portal/credit/v1/accounts"),
      () => denied() ?? HttpResponse.json({ accounts, limits }),
    ),
    http.get(
      url("/portal/credit/v1/deposit-banks"),
      () => denied() ?? HttpResponse.json({ banks: scenario === "empty-list" ? [] : depositBanks }),
    ),
    http.get(url("/portal/credit/v1/deposit-banks/:id/branches"), ({ params, request }) => {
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
    http.post(url("/portal/credit/v1/slips"), async ({ request }) => {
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
    http.post(url("/portal/credit/v1/requests"), async ({ request }) => {
      const blocked = denied();
      if (blocked) return blocked;
      const key = request.headers.get("Idempotency-Key");
      const body = (await request.json()) as CreateCreditRequestApiArg["body"];
      const { tpin, ...details } = body;
      const rejected = verifyTpin(tpin);
      if (rejected) return rejected;
      const payload = JSON.stringify(details);
      const previous = key && attempts.get(key);
      if (previous)
        return previous.payload === payload
          ? HttpResponse.json(requests.get(previous.id))
          : problem(409, "IDEMPOTENCY_CONFLICT");
      const account = accounts.find(({ id }) => id === body.accountId);
      const now = Date.now();
      const utr = body.utr?.toUpperCase();
      if (
        !key ||
        !account ||
        !account.modes.includes(body.mode) ||
        !Number.isInteger(body.amount) ||
        body.amount < limits.minAmount ||
        body.amount > limits.maxAmount ||
        !/^\d{4}-\d{2}-\d{2}$/.test(body.depositDate) ||
        body.depositDate < istDate(now - limits.depositDateWindowDays * 86_400_000) ||
        body.depositDate > istDate(now) ||
        ((utr || body.mode !== "cash") && !/^[A-Z0-9]{6,22}$/.test(utr ?? "")) ||
        !/^[A-Za-z ]{1,55}$/.test(body.branchName?.trim() ?? "") ||
        !/^[A-Za-z0-9]{1,15}$/.test(body.branchCode?.trim() ?? "") ||
        !/^[A-Za-z0-9,. ]{1,140}$/.test(body.remarks?.trim() ?? "")
      )
        return problem(422, "VALIDATION_ERROR");
      if (!slips.has(body.slipId)) return problem(422, "INVALID_SLIP");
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
        utr: utr ?? null,
        utrLast4: utr?.slice(-4) ?? null,
        branch: body.branchName,
        branchName: body.branchName,
        branchCode: body.branchCode,
        remarks: body.remarks,
        slipId: body.slipId,
        hasSlip: true,
        state: "pending",
        reason: null,
        createdAt: at,
        updatedAt: at,
        decidedAt: null,
        message: mockOutcomeMessage("credit", "pending"),
      };
      requests.set(view.id, view);
      attempts.set(key, { id: view.id, payload });
      if (reference) references.add(reference);
      if (body.slipId) slips.delete(body.slipId);
      return HttpResponse.json(view, { status: 201 });
    }),
    http.get(url("/portal/credit/v1/requests"), ({ request }) => {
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
    http.get(url("/portal/credit/v1/requests/:id"), ({ params }) => {
      const blocked = denied();
      if (blocked) return blocked;
      const item = requests.get(String(params.id));
      return item
        ? HttpResponse.json({
            ...item,
            message: item.message ?? mockOutcomeMessage("credit", item.state),
          })
        : problem(404, "CREDIT_REQUEST_NOT_FOUND");
    }),
    http.patch(url("/portal/credit/v1/requests/:id"), async ({ params, request }) => {
      const blocked = denied();
      if (blocked) return blocked;
      const key = request.headers.get("Idempotency-Key");
      const { tpin, ...details } = (await request.json()) as EditCreditRequestApiArg["body"];
      const rejected = verifyTpin(tpin);
      if (rejected) return rejected;
      if (
        !key ||
        !Object.keys(details).length ||
        Object.keys(details).some(
          (field) =>
            !["depositDate", "branchName", "branchCode", "remarks", "slipId", "utr"].includes(
              field,
            ),
        )
      )
        return problem(422, "VALIDATION_ERROR");
      const id = String(params.id);
      const payload = JSON.stringify(details);
      const prior = edited.get(key);
      if (prior)
        return prior.id === id && prior.payload === payload
          ? HttpResponse.json(prior.view)
          : problem(409, "IDEMPOTENCY_CONFLICT");
      const item = requests.get(id);
      if (!item) return problem(404, "CREDIT_REQUEST_NOT_FOUND");
      if (item.state !== "pending") return problem(409, "CREDIT_EDIT_NOT_PENDING");
      const slipId = details.slipId ?? item.slipId;
      if (!slipId || (slipId !== item.slipId && !slips.has(slipId)))
        return problem(422, "INVALID_SLIP");
      const depositDate = details.depositDate ?? item.depositDate;
      const now = Date.now();
      if (
        depositDate !== item.depositDate &&
        (!/^\d{4}-\d{2}-\d{2}$/.test(depositDate) ||
          depositDate < istDate(now - limits.depositDateWindowDays * 86_400_000) ||
          depositDate > istDate(now))
      )
        return problem(422, "VALIDATION_ERROR");
      const branchName = details.branchName ?? item.branchName;
      const branchCode = details.branchCode ?? item.branchCode;
      const remarks = details.remarks ?? item.remarks;
      const utr = details.utr === undefined ? item.utr : (details.utr?.toUpperCase() ?? null);
      if (
        !/^[A-Za-z ]{1,55}$/.test(branchName?.trim() ?? "") ||
        !/^[A-Za-z0-9]{1,15}$/.test(branchCode?.trim() ?? "") ||
        !/^[A-Za-z0-9,. ]{1,140}$/.test(remarks?.trim() ?? "") ||
        ((utr || item.mode !== "cash") && !/^[A-Z0-9]{6,22}$/.test(utr ?? ""))
      )
        return problem(422, "VALIDATION_ERROR");
      const account = accounts.find(
        ({ accountLast4 }) => accountLast4 === item.account.accountLast4,
      )!;
      const reference = utr && `${account.id}:${utr}`;
      if (reference && utr !== item.utr && references.has(reference))
        return problem(409, "DUPLICATE_UTR");
      if (item.utr) references.delete(`${account.id}:${item.utr}`);
      if (reference) references.add(reference);
      if (slipId !== item.slipId) slips.delete(slipId);
      const view: CreditView = {
        ...item,
        depositDate,
        branch: branchName,
        branchName,
        branchCode,
        remarks,
        slipId,
        hasSlip: true,
        utr,
        utrLast4: utr?.slice(-4) ?? null,
        updatedAt: new Date(now).toISOString(),
      };
      requests.set(id, view);
      edited.set(key, { id, payload, view });
      return HttpResponse.json(view);
    }),
    http.post(url("/portal/credit/v1/requests/:id/cancel"), async ({ params, request }) => {
      const blocked = denied();
      if (blocked) return blocked;
      const item = requests.get(String(params.id));
      if (!item) return problem(404, "CREDIT_REQUEST_NOT_FOUND");
      const { remarks } = (await request.json()) as { remarks?: string };
      if (!/^[A-Za-z0-9, ]{1,140}$/.test(remarks?.trim() ?? ""))
        return problem(422, "VALIDATION_ERROR", undefined, {
          fieldErrors: { remarks: "Enter the reason for cancelling." },
        });
      if (item.reason?.code === "CANCELLED") return HttpResponse.json(item);
      if (item.state !== "pending") return problem(409, "NOT_CANCELLABLE");
      const at = new Date().toISOString();
      const cancelled: CreditView = {
        ...item,
        state: "failed",
        reason: { code: "CANCELLED" },
        updatedAt: at,
        decidedAt: at,
        message: mockOutcomeMessage("credit", "failed"),
      };
      requests.set(item.id, cancelled);
      return HttpResponse.json(cancelled);
    }),
  ];
  const reportRows = (): ListReportApiResponse["items"] =>
    [...requests.values()].map((item) => ({
      id: item.id,
      service: "credit",
      state: item.state,
      createdAt: item.createdAt,
      completedAt: item.decidedAt,
      reasonCode: item.reason?.code ?? null,
      reference: null,
      amount: item.amount,
      total: item.amount,
      companyAccount: `${item.account.bankName} ••${item.account.accountLast4}`,
      mode: item.mode,
      depositDate: item.depositDate,
      utr: item.utr,
    }));
  return { handlers, reportRows };
}
