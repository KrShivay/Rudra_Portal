import { afterAll, beforeAll, expect, it, vi } from "vitest";
import { createAsyncThunk } from "@reduxjs/toolkit";
import { http, HttpResponse } from "msw";
import { setupServer } from "msw/node";
import { api, createApiStore, reportApiError, subscribeApiErrors } from "../src/index";

const apiUrl = "https://api.example.test";
const server = setupServer(
  http.get(apiUrl + "/healthz", () =>
    HttpResponse.json(
      { detail: "Unreachable" },
      { status: 503, headers: { "Retry-After": "120", "X-Request-ID": "fixture-id" } },
    ),
  ),
);
beforeAll(() => server.listen({ onUnhandledRequest: "error" }));
afterAll(() => server.close());

it("emits a rejected endpoint's payload with response headers and the endpoint name", async () => {
  const listener = vi.fn();
  const unsubscribe = subscribeApiErrors(listener);
  const store = createApiStore({ apiUrl, onUnauthorized: vi.fn() });
  const query = store.dispatch(api.endpoints.getHealthz.initiate());
  try {
    await query;
    expect(listener).toHaveBeenCalledExactlyOnceWith(
      {
        status: 503,
        data: { detail: "Unreachable" },
        headers: { retryAfter: "120", requestId: "fixture-id" },
      },
      { endpointName: "getHealthz" },
    );
  } finally {
    unsubscribe();
    query.unsubscribe();
    store.dispatch(api.util.resetApiState());
  }
  reportApiError({ status: "FETCH_ERROR" });
  expect(listener).toHaveBeenCalledOnce();
});

it("ignores aborted and condition-skipped rejections", async () => {
  const listener = vi.fn();
  const unsubscribe = subscribeApiErrors(listener);
  const store = createApiStore({ apiUrl, onUnauthorized: vi.fn() });
  const skipped = createAsyncThunk("test/skipped", async () => 1, {
    condition: () => false,
    dispatchConditionRejection: true,
  });
  try {
    const query = store.dispatch(api.endpoints.getHealthz.initiate());
    query.abort();
    await query;
    query.unsubscribe();
    await store.dispatch(skipped());
    expect(listener).not.toHaveBeenCalled();
  } finally {
    unsubscribe();
    store.dispatch(api.util.resetApiState());
  }
});
