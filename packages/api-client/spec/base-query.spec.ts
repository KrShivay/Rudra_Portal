import { afterAll, afterEach, beforeAll, expect, it, vi } from "vitest";
import { http, HttpResponse } from "msw";
import { setupServer } from "msw/node";
import { api, createApiStore, portalBaseQuery } from "../src/index";
import { createHandlers } from "../src/generated-handlers";
const apiUrl = "https://api.example.test";
const server = setupServer(...createHandlers(apiUrl));
beforeAll(() => server.listen({ onUnhandledRequest: "error" }));
afterEach(() => server.resetHandlers());
afterAll(() => server.close());
it("uses generated endpoints with credentials, request IDs and the CSRF preflight header", async () => {
  let request: Request | undefined;
  server.use(
    http.get(apiUrl + "/healthz", ({ request: incoming }) => {
      request = incoming;
      return HttpResponse.json({ status: "ok" });
    }),
  );
  const store = createApiStore({ apiUrl, onUnauthorized: vi.fn() });
  const query = store.dispatch(api.endpoints.getHealthz.initiate());
  expect((await query).data).toEqual({ status: "ok" });
  expect(request?.credentials).toBe("include");
  expect(request?.headers.get("X-Request-ID")).toMatch(/^[a-f0-9-]{36}$/);
  expect(request?.headers.get("X-Requested-With")).toBe("portal");
  expect(request?.headers.get("X-Client")).toBe("portal@0.0.0");
  expect(request?.headers.get("Accept-Language")).toBe("en");
  query.unsubscribe();
  store.dispatch(api.util.resetApiState());
});
it("reads the active document language for each request and only sends supported codes", async () => {
  const languages: (string | null)[] = [];
  server.use(
    http.get(apiUrl + "/healthz", ({ request }) => {
      languages.push(request.headers.get("Accept-Language"));
      return HttpResponse.json({ status: "ok" });
    }),
  );
  const store = createApiStore({ apiUrl, onUnauthorized: vi.fn() });
  const documentElement = { lang: "fr" };
  vi.stubGlobal("document", { documentElement });
  try {
    await store.dispatch(api.endpoints.getHealthz.initiate(undefined, { subscribe: false }));
    documentElement.lang = "hi";
    await store.dispatch(
      api.endpoints.getHealthz.initiate(undefined, {
        subscribe: false,
        forceRefetch: true,
      }),
    );
    expect(languages).toEqual(["en", "hi"]);
  } finally {
    vi.unstubAllGlobals();
    store.dispatch(api.util.resetApiState());
  }
});

it("clears cached API data and redirects to login after a 401", async () => {
  const onUnauthorized = vi.fn();
  const store = createApiStore({ apiUrl, onUnauthorized });
  const first = store.dispatch(api.endpoints.getHealthz.initiate());
  await first;
  expect(Object.keys(store.getState().bffApi.queries)).toHaveLength(1);
  server.use(http.get(apiUrl + "/readyz", () => new HttpResponse(null, { status: 401 })));
  const second = store.dispatch(api.endpoints.getReadyz.initiate());
  await second;
  expect(onUnauthorized).toHaveBeenCalledOnce();
  expect(Object.keys(store.getState().bffApi.queries)).toHaveLength(0);
  first.unsubscribe();
  second.unsubscribe();
});
it.each([429, 503])("waits for Retry-After before one safe retry on %s", async (status) => {
  const times: number[] = [];
  server.use(
    http.get(apiUrl + "/healthz", () => {
      times.push(Date.now());
      return times.length === 1
        ? new HttpResponse(null, { status, headers: { "Retry-After": "0.05" } })
        : HttpResponse.json({ status: "ok" });
    }),
  );
  const store = createApiStore({ apiUrl, onUnauthorized: vi.fn() });
  const query = store.dispatch(api.endpoints.getHealthz.initiate());
  expect((await query).data).toEqual({ status: "ok" });
  expect(times).toHaveLength(2);
  expect(times[1]! - times[0]!).toBeGreaterThanOrEqual(45);
  query.unsubscribe();
  store.dispatch(api.util.resetApiState());
});
it("honors Retry-After on the read-only recharge POST and repeats the same JSON body", async () => {
  const bodies: unknown[] = [];
  const result = { operatorCode: "EXAMPLE", circleCode: "KA" };
  server.use(
    http.post(apiUrl + "/v1/recharge/lookup", async ({ request }) => {
      bodies.push(await request.json());
      return bodies.length === 1
        ? new HttpResponse(null, { status: 503, headers: { "Retry-After": "0" } })
        : HttpResponse.json(result);
    }),
  );
  const store = createApiStore({ apiUrl, onUnauthorized: vi.fn() });
  const body = { number: "9876543210" };
  const query = store.dispatch(api.endpoints.lookupRechargeNumber.initiate({ body }));
  expect((await query).data).toEqual(result);
  expect(bodies).toEqual([body, body]);
  query.unsubscribe();
  store.dispatch(api.util.resetApiState());
});
it("does not automatically retry writes", async () => {
  let calls = 0;
  server.use(
    http.post(apiUrl + "/write", () => {
      calls++;
      return new HttpResponse(null, { status: 503, headers: { "Retry-After": "0" } });
    }),
  );
  const controller = new AbortController();
  const result = await portalBaseQuery(
    { url: "/write", method: "POST" },
    {
      signal: controller.signal,
      abort: () => controller.abort(),
      dispatch: vi.fn(),
      getState: () => ({}),
      extra: { apiUrl, onUnauthorized: vi.fn() },
      endpoint: "write",
      type: "mutation",
      forced: false,
    },
    {},
  );
  expect(result.error?.status).toBe(503);
  expect(calls).toBe(1);
});
