import { sleep } from "k6";
import exec from "k6/execution";
import http from "k6/http";
import { Rate } from "k6/metrics";
import { buildMoneyRequest, writeHeaders } from "../auth.mjs";
import { preparePayment, services } from "./money.js";

const fixtures = JSON.parse(open("../fixtures.json"));
const profile = JSON.parse(open("../profiles.json"))[__ENV.LOAD_PROFILE];
const sessions = JSON.parse(open(__ENV.LOAD_SESSIONS_FILE || "/results/k6-sessions.json"));
const api = __ENV.LOAD_API_ORIGIN;
const portalOrigin = __ENV.LOAD_PORTAL_ORIGIN;
const summaryProbe = http.expectedStatuses(401, 404);
const authOk = new Rate("load_auth_ok");
const moneyOk = new Rate("load_money_ok");
const browseOk = new Rate("load_browse_ok");
const seconds = (n) => n + "s";
const ramp = profile.browseRampSeconds;
const hold = seconds(profile.holdSeconds);
const browseExecutor = ramp
  ? {
      executor: "ramping-vus",
      startVUs: 0,
      stages: [
        { duration: seconds(ramp), target: profile.browseVUs },
        { duration: hold, target: profile.browseVUs },
      ],
    }
  : { executor: "constant-vus", vus: profile.browseVUs, duration: hold };

export const options = {
  hosts: { "api.v2.localhost": __ENV.LOAD_K6_DIAL_ADDRESS },
  noCookiesReset: true,
  maxRedirects: 0,
  discardResponseBodies: true,
  systemTags: ["scenario", "name", "method", "status", "expected_response", "error_code"],
  scenarios: {
    browse: { ...browseExecutor, exec: "browse", gracefulStop: "15s" },
    money: {
      executor: "constant-arrival-rate",
      exec: "money",
      startTime: seconds(ramp),
      timeUnit: "1m",
      rate: profile.moneyRate,
      duration: hold,
      preAllocatedVUs: profile.moneyVUs,
      maxVUs: profile.moneyMaxVUs,
      gracefulStop: "15s",
    },
  },
  thresholds: {
    "http_req_duration{kind:bff}": ["p(95)<300"],
    "http_req_duration{kind:money}": ["p(95)<800"],
    http_req_failed: ["rate<0.001"],
    dropped_iterations: ["count==0"],
    load_auth_ok: ["rate==1"],
    load_money_ok: ["rate>0.999"],
    ...Object.fromEntries(
      services.map((service) => ["load_money_ok{service:" + service + "}", ["rate>0.999"]]),
    ),
    load_browse_ok: ["rate>0.999"],
  },
};

function request(
  path,
  {
    method = "GET",
    body,
    kind = "core",
    name,
    json = true,
    responseCallback,
    key,
    service,
    cookie,
  } = {},
) {
  const reqHeaders = writeHeaders(portalOrigin);
  if (key) reqHeaders["Idempotency-Key"] = key;
  if (cookie) reqHeaders.Cookie = cookie;
  return http.request(method, api + path, body === undefined ? null : JSON.stringify(body), {
    headers: reqHeaders,
    tags: { name: name ?? path.split("?")[0], kind, ...(service && { service }) },
    responseType: json ? "text" : "none",
    timeout: "12s",
    ...(responseCallback && { responseCallback }),
  });
}

function expectStatus(response, status) {
  if (response.status !== status) throw new Error("Unexpected response status");
  return response;
}

export function setup() {
  const probe = request("/portal/dashboard/v1/dashboard/summary", {
    kind: "probe",
    responseCallback: summaryProbe,
  });
  const summary = probe.status === 401 && probe.json("code") === "SESSION_EXPIRED";
  if (!summary && (probe.status !== 404 || probe.json("code") !== "NOT_FOUND"))
    throw new Error("Dashboard summary probe did not return a BFF auth or route response");
  return { summary };
}

let agent;

function authenticatedAgent() {
  if (agent !== undefined) return agent;
  // Reuse the host-signed session for this VU so k6 never solves captchas inside
  // Docker and never evicts SSE holder sessions under AUTH-4 single-session mode.
  const entry = sessions.length ? sessions[(exec.vu.idInTest - 1) % sessions.length] : null;
  agent = entry?.mobile && entry?.cookie ? { mobile: entry.mobile, cookie: entry.cookie } : null;
  authOk.add(agent !== null);
  return agent;
}

export function browse({ summary }) {
  const account = authenticatedAgent();
  if (!account) {
    browseOk.add(false);
    sleep(10);
    return;
  }
  const now = Date.now();
  const todayIst = new Date(now + 330 * 60000).toISOString().slice(0, 10);
  const from = encodeURIComponent(new Date(now - 86400000).toISOString());
  const to = encodeURIComponent(new Date(now).toISOString());
  const service = services[exec.vu.iterationInScenario % services.length];
  const reads = [
    ["/portal/dashboard/v1/home", "bff"],
    ...(summary ? [["/portal/dashboard/v1/dashboard/summary", "bff"]] : []),
    ["/portal/wallet/v1/wallet", "core"],
    ["/portal/wallet/v1/wallet/statement?from=" + from + "&to=" + to + "&limit=10", "core"],
    [
      "/portal/reports/v1/reports?service=" + service + "&from=" + todayIst + "&to=" + todayIst,
      "bff",
    ],
    ["/portal/recharge/v1/operators?kind=prepaid", "catalogue"],
    ["/portal/bbps/v1/categories", "catalogue"],
    ["/portal/bbps/v1/billers?category=electricity", "catalogue"],
    ["/portal/aeps/v1/banks", "catalogue"],
  ];
  let ok = true;
  for (const [path, kind] of reads) {
    if (request(path, { kind, json: false, cookie: account.cookie }).status !== 200) ok = false;
  }
  browseOk.add(ok);
  sleep(8 + Math.random() * 4);
}

export function money() {
  const started = Date.now();
  const service = services[exec.scenario.iterationInTest % services.length];
  let ok = false;
  try {
    const account = authenticatedAgent();
    if (account) {
      const payment = preparePayment(
        service,
        account,
        (path, name) =>
          expectStatus(
            request(path, { name, kind: "prep", service, cookie: account.cookie }),
            200,
          ).json(),
        (path, body) =>
          expectStatus(
            request(path, { method: "POST", body, kind: "prep", service, cookie: account.cookie }),
            200,
          ).json(),
      );
      const idempotencyKey = crypto.randomUUID();
      const submission = buildMoneyRequest(service, payment, fixtures.tpin, idempotencyKey);
      const result = expectStatus(
        request("/portal/transactions/v1/transactions", {
          method: "POST",
          kind: "money",
          service,
          key: submission.key,
          body: submission.body,
          cookie: account.cookie,
        }),
        201,
      );
      ok = result.json("state") === "success";
    }
  } catch {
    // Count failed preparation and failed transaction outcomes in load_money_ok.
  }
  moneyOk.add(ok, { service });
  // Keep an individual agent below MONEY_AGENT_LIMIT while k6 schedules the aggregate rate.
  sleep(Math.max(0, 4 - (Date.now() - started) / 1000));
}

export function handleSummary(data) {
  const lines = Object.entries(data.metrics)
    .filter(([, metric]) => metric.thresholds)
    .map(([name, metric]) => `${name} ${JSON.stringify(metric.values)}`);
  return {
    "/results/k6-summary.json": JSON.stringify(data, null, 2),
    stdout: lines.join("\n") + "\n",
  };
}
