import { afterAll, afterEach, beforeAll, expect, it, vi } from "vitest";
import { http, HttpResponse } from "msw";
import { setupServer } from "msw/node";
import { createApiStore, setGeoFix, submitRegistrationStep } from "../src/index";
import { sanitizeForDevTools } from "../src/sanitize";

const apiUrl = "https://api.example.test";
const server = setupServer();
beforeAll(() => server.listen({ onUnhandledRequest: "error" }));
afterEach(() => {
  server.resetHandlers();
  setGeoFix(null);
});
afterAll(() => server.close());

it("sends registration bodies with the shared headers and keeps them out of Redux", async () => {
  let seen: { headers: Headers; body: unknown } | undefined;
  server.use(
    http.post(`${apiUrl}/portal/registration/v1/example_bank`, async ({ request }) => {
      seen = { headers: request.headers, body: await request.json() };
      return HttpResponse.json({ stepId: "s2", kind: "done", status: "active" });
    }),
  );
  setGeoFix({
    latitude: 1,
    longitude: 2,
    accuracyM: 5,
    fixAt: 1700000000000,
    precision: "precise",
  });
  const store = createApiStore({ apiUrl, onUnauthorized: vi.fn() });
  const actions: string[] = [];
  const dispatch = store.dispatch;
  const result = await dispatch(
    submitRegistrationStep({
      option: "example_bank",
      "idempotency-key": "key-1",
      body: { stepId: "s1", payload: { aadhaar: "123412341234", otp: "654321" } },
    }),
  );
  actions.push(JSON.stringify(store.getState()));
  expect(result).toMatchObject({ kind: "done" });
  expect(seen?.headers.get("idempotency-key")).toBe("key-1");
  expect(seen?.headers.get("x-geo")).toBe("1,2,5,1700000000000,precise");
  expect(seen?.headers.get("x-requested-with")).toBe("portal");
  expect(seen?.body).toEqual({
    stepId: "s1",
    payload: { aadhaar: "123412341234", otp: "654321" },
  });
  expect(actions.join("")).not.toContain("123412341234");
});

it("redacts sensitive keys for DevTools", () => {
  const out = sanitizeForDevTools({
    meta: {
      arg: {
        originalArgs: { body: { payload: { Aadhaar: "1", otp: "2", pidData: "3", ok: "4" } } },
      },
    },
    list: [{ tpin: "5", name: "x" }],
  });
  expect(JSON.stringify(out)).toBe(
    JSON.stringify({
      meta: {
        arg: {
          originalArgs: {
            body: {
              payload: { Aadhaar: "[redacted]", otp: "[redacted]", pidData: "[redacted]", ok: "4" },
            },
          },
        },
      },
      list: [{ tpin: "[redacted]", name: "x" }],
    }),
  );
});
