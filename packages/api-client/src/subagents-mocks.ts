import { HttpResponse, http } from "msw";
import { mockOutcomeMessage } from "./mock-messages";
import type {
  CreateSubAgentApiArg,
  GetSubAgentApiResponse,
  SetSubAgentStatusApiArg,
  UpdateSubAgentServicesApiArg,
} from "./generated-api";

type SubAgent = GetSubAgentApiResponse;
type Code = SubAgent["services"][number]["code"];
const managerLimit = 10_000_000;
const states = [
  { code: "KA", name: "Karnataka" },
  { code: "MH", name: "Maharashtra" },
  { code: "TN", name: "Tamil Nadu" },
];
const catalogue: { code: Code; name: string }[] = [
  { code: "recharge", name: "Recharge" },
  { code: "bbps", name: "Bill payments" },
  { code: "bc", name: "Money transfer" },
  { code: "aeps", name: "AePS" },
];
const stored = new Map<string, string>();

function build(
  index: number,
  first: string,
  last: string,
  status: SubAgent["status"],
  enabled: Code[],
  limit: number,
): SubAgent {
  return {
    id: `30000000-0000-4000-8000-00000000000${index}`,
    name: `${first} ${last}`,
    mobileMasked: `XXXXXX000${index}`,
    status,
    createdAt: new Date(Date.UTC(2026, 10, 20 - index, 6, 30)).toISOString(),
    enabledServices: enabled,
    firstName: first,
    lastName: last,
    address: "12 Sample Street",
    state: { code: "MH", name: "Maharashtra" },
    pinCode: "411001",
    limit,
    managerLimit,
    services: catalogue.map((item) => ({ ...item, enabled: enabled.includes(item.code) })),
  };
}
const summary = ({
  firstName: _first,
  lastName: _last,
  address: _address,
  state: _state,
  pinCode: _pin,
  limit: _limit,
  managerLimit: _managerLimit,
  services: _services,
  ...rest
}: SubAgent) => rest;

export function subAgentHandlers(
  url: (path: string) => string,
  authorize: () => Response | null,
  verifyTpin: (value?: string) => Response | null,
  problem: (status: number, error: string) => Response,
  distributor: boolean,
) {
  const agents: SubAgent[] = [
    build(1, "Asha", "Fictional", "active", ["recharge", "bbps"], 2_500_000),
    build(2, "Bharat", "Sample", "active", ["recharge"], 1_000_000),
    build(3, "Chitra", "Demo", "inactive", [], 500_000),
    build(4, "Dev", "Pending", "pending", [], 0),
  ];
  const gate = () => authorize() ?? (distributor ? null : problem(403, "SUBAGENT_NOT_MANAGER"));
  const find = (id: unknown) => agents.find((item) => item.id === id);
  const apply = (target: SubAgent, patch: Partial<SubAgent>) => {
    Object.assign(target, patch);
    target.enabledServices = target.services
      .filter(({ enabled }) => enabled)
      .map(({ code }) => code);
    return target;
  };
  return [
    http.get(
      url("/portal/subagents/v1/states"),
      () => gate() ?? HttpResponse.json({ items: states }),
    ),
    http.get(url("/portal/subagents/v1"), ({ request }) => {
      const denied = gate();
      if (denied) return denied;
      const query = new URL(request.url).searchParams;
      const search = query.get("search")?.toLowerCase();
      const status = query.get("status");
      const limit = Number(query.get("limit") ?? 25);
      const offset = Number(query.get("cursor") ?? 0);
      const rows = agents.filter(
        (item) =>
          (!status || item.status === status) &&
          (!search ||
            item.name.toLowerCase().includes(search) ||
            item.mobileMasked.endsWith(search)),
      );
      const page = rows.slice(offset, offset + limit);
      return HttpResponse.json({
        items: page.map(summary),
        nextCursor: offset + limit < rows.length ? String(offset + limit) : null,
      });
    }),
    http.post(url("/portal/subagents/v1"), async ({ request }) => {
      const denied = gate();
      if (denied) return denied;
      const { body } = {
        body: (await request.json()) as CreateSubAgentApiArg["body"],
      };
      const rejected = verifyTpin(body.tpin);
      if (rejected) return rejected;
      const key = request.headers.get("idempotency-key") ?? "";
      const replay = find(stored.get(key));
      if (replay) return HttpResponse.json(replay);
      if (agents.some((item) => item.mobileMasked.endsWith(body.mobile.slice(-4))))
        return problem(409, "SUBAGENT_MOBILE_REGISTERED");
      const state = states.find(({ code }) => code === body.state);
      if (!state) return problem(422, "SUBAGENT_STATE_INVALID");
      if (body.pinCode.endsWith("000")) return problem(422, "SUBAGENT_PIN_INVALID");
      const created = build(agents.length + 1, body.firstName, body.lastName, "pending", [], 0);
      Object.assign(created, {
        id: crypto.randomUUID(),
        mobileMasked: `XXXXXX${body.mobile.slice(-4)}`,
        address: body.address,
        state,
        pinCode: body.pinCode,
        createdAt: new Date().toISOString(),
      });
      agents.unshift(created);
      stored.set(key, created.id);
      return HttpResponse.json(
        { ...created, message: mockOutcomeMessage("subagent", "created") },
        { status: 201 },
      );
    }),
    http.get(url("/portal/subagents/v1/:id"), ({ params }) => {
      const denied = gate();
      if (denied) return denied;
      const found = find(params.id);
      return found ? HttpResponse.json(found) : problem(404, "SUBAGENT_NOT_FOUND");
    }),
    http.put(url("/portal/subagents/v1/:id/status"), async ({ params, request }) => {
      const denied = gate();
      if (denied) return denied;
      const body = (await request.json()) as SetSubAgentStatusApiArg["body"];
      const rejected = verifyTpin(body.tpin);
      if (rejected) return rejected;
      const found = find(params.id);
      if (!found) return problem(404, "SUBAGENT_NOT_FOUND");
      if (found.status === "pending") return problem(409, "SUBAGENT_STATUS_LOCKED");
      return HttpResponse.json({
        ...apply(found, { status: body.status }),
        message: mockOutcomeMessage("subagent", "updated"),
      });
    }),
    http.put(url("/portal/subagents/v1/:id/services"), async ({ params, request }) => {
      const denied = gate();
      if (denied) return denied;
      const body = (await request.json()) as UpdateSubAgentServicesApiArg["body"];
      const rejected = verifyTpin(body.tpin);
      if (rejected) return rejected;
      const found = find(params.id);
      if (!found) return problem(404, "SUBAGENT_NOT_FOUND");
      if (body.services.some(({ code }) => !catalogue.some((item) => item.code === code)))
        return problem(422, "SUBAGENT_SERVICE_NOT_ALLOWED");
      if (body.limit !== undefined && body.limit > managerLimit)
        return problem(422, "SUBAGENT_LIMIT_TOO_HIGH");
      return HttpResponse.json({
        ...apply(found, {
          limit: body.limit ?? found.limit,
          services: found.services.map((item) => {
            const change = body.services.find(({ code }) => code === item.code);
            return change ? { ...item, enabled: change.enabled } : item;
          }),
        }),
        message: mockOutcomeMessage("subagent", "updated"),
      });
    }),
  ];
}
