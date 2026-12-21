import { act, renderHook } from "@testing-library/react";
import { api, createApiStore, type TransactionView } from "@rd/api-client";
import type { PropsWithChildren } from "react";
import { Provider } from "react-redux";
import { MemoryRouter, useLocation } from "react-router";
import { afterEach, expect, it, vi } from "vitest";
import { useMoneyForm } from "../src/index";

const refresh = vi.fn(async () => {});
vi.mock("../src/session", () => ({ useSessionActions: () => ({ refresh }) }));

const body = { amount: 500, details: { plan: 1, mobile: "9000000001" } };
const timestamp = "2026-11-18T00:00:00.000Z";
const view: TransactionView = {
  id: "00000000-0000-4000-8000-000000000001",
  service: "recharge",
  amount: body.amount,
  state: "pending",
  reason: null,
  partnerRef: null,
  createdAt: timestamp,
  updatedAt: timestamp,
  completedAt: null,
  reversedAt: null,
};
const problem = (status: number, code: string, retryAfter?: string, attemptsLeft?: number) => ({
  status,
  data: { code, attemptsLeft },
  headers: { retryAfter },
});

function renderForm() {
  const store = createApiStore({ apiUrl: "https://api.example.test", onUnauthorized: vi.fn() });
  const dispatch = vi.spyOn(store, "dispatch");
  const submit = vi.fn<Parameters<typeof useMoneyForm<typeof body>>[0]>().mockResolvedValue(view);
  const hook = renderHook(() => ({ form: useMoneyForm(submit), path: useLocation().pathname }), {
    wrapper: ({ children }: PropsWithChildren) => (
      <Provider store={store}>
        <MemoryRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
          {children}
        </MemoryRouter>
      </Provider>
    ),
  });
  return {
    ...hook,
    submit,
    dispatch,
    start: (payload = body) => act(() => hook.result.current.form.start(payload)),
    confirm: (tpin = "135790") =>
      act(async () => hook.result.current.form.dialogProps.onSubmit(tpin)),
  };
}
afterEach(() => {
  vi.useRealTimers();
  refresh.mockClear();
});

it("asks for TPIN for every attempt and keeps the key across network retries of the same payload", async () => {
  const { result, start, confirm, submit } = renderForm();
  submit.mockRejectedValueOnce({ status: "FETCH_ERROR", error: "Network unavailable" });
  start();
  expect(result.current.form.dialogProps.open).toBe(true);
  expect(submit).not.toHaveBeenCalled();
  await confirm();
  const [first] = submit.mock.calls[0];
  expect(first.idempotencyKey).toMatch(/^[a-f0-9-]{36}$/);
  expect(result.current.form.error).toBe(
    "Can't reach the server. Check your connection and try again.",
  );
  expect(result.current.form.dialogProps.open).toBe(false);
  start({ ...body, amount: 600 });
  expect(result.current.form.dialogProps.open).toBe(false);
  start({ details: { mobile: "9000000001", plan: 1 }, amount: 500 });
  expect(result.current.form.dialogProps.open).toBe(true);
  expect(submit).toHaveBeenCalledTimes(1);
  await confirm("246810");
  expect(submit.mock.calls[1][0]).toEqual({
    body: { ...body, tpin: "246810" },
    idempotencyKey: first.idempotencyKey,
  });
  expect(result.current.form.result).toEqual(view);
});

it("changes the key after reset or a changed payload following a final result", async () => {
  const { result, start, confirm, submit } = renderForm();
  start();
  await confirm();
  start();
  await confirm();
  start({ ...body, amount: 600 });
  await confirm();
  act(() => result.current.form.reset());
  expect(result.current.form.result).toBeUndefined();
  start({ ...body, amount: 600 });
  await confirm();
  const [first, second, third, fourth] = submit.mock.calls.map(([args]) => args.idempotencyKey);
  expect(second).toBe(first);
  expect(third).not.toBe(second);
  expect(fourth).not.toBe(third);
});

it("waits for Retry-After on 503 and asks for a fresh TPIN with the same key", async () => {
  vi.useFakeTimers();
  const { result, start, confirm, submit } = renderForm();
  submit.mockRejectedValueOnce(problem(503, "SERVICE_UNAVAILABLE", "2"));
  start();
  await confirm();
  expect(result.current.form.pending).toBe(true);
  expect(result.current.form.dialogProps.open).toBe(false);
  act(() => vi.advanceTimersByTime(1999));
  expect(result.current.form.dialogProps.open).toBe(false);
  act(() => vi.advanceTimersByTime(1));
  expect(result.current.form.dialogProps.open).toBe(true);
  expect(submit).toHaveBeenCalledTimes(1);
  await confirm("246810");
  expect(submit.mock.calls[1][0]).toEqual({
    body: { ...body, tpin: "246810" },
    idempotencyKey: submit.mock.calls[0][0].idempotencyKey,
  });
  expect(result.current.form.result).toEqual(view);
});

it.each([
  "Payments are blocked until 23 Dec 2026, 10:00 am IST after your password reset.",
  "पासवर्ड रीसेट के बाद 23 दिस॰ 2026, 10:00 am IST तक पैसों का लेन-देन बंद है।",
])("shows the server's password reset cooling-off message on a blocked payment", async (detail) => {
  const { result, start, confirm, submit } = renderForm();
  submit.mockRejectedValueOnce({
    status: 403,
    data: { code: "PASSWORD_RESET_COOL_OFF", moneyBlockedUntil: timestamp, detail },
  });
  start();
  await confirm();
  expect(result.current.form.error).toBe(detail);
  expect(result.current.form.dialogProps.open).toBe(false);
  expect(result.current.form.pending).toBe(false);
});

it("limits REQUEST_IN_PROGRESS to three retries and refetches after exhaustion", async () => {
  vi.useFakeTimers();
  const { result, start, confirm, submit, dispatch } = renderForm();
  submit.mockRejectedValue(problem(409, "REQUEST_IN_PROGRESS", "1"));
  start();
  for (let count = 0; count < 3; count++) {
    await confirm();
    act(() => vi.advanceTimersByTime(1000));
    expect(result.current.form.dialogProps.open).toBe(true);
  }
  await confirm();
  act(() => vi.advanceTimersByTime(60_000));
  start();
  expect(result.current.form.dialogProps.open).toBe(false);
  expect(result.current.form.error).toBe("Your transaction is still processing.");
  expect(submit).toHaveBeenCalledTimes(4);
  expect(new Set(submit.mock.calls.map(([args]) => args.idempotencyKey)).size).toBe(1);
  expect(dispatch).toHaveBeenCalledWith(api.util.invalidateTags(["Transaction"]));
});

it("keeps an invalid TPIN prompt open with attempts remaining and rejects incomplete input", async () => {
  const { result, start, confirm, submit } = renderForm();
  submit.mockRejectedValueOnce(problem(422, "TPIN_INVALID", undefined, 2));
  start();
  await confirm("123");
  expect(submit).not.toHaveBeenCalled();
  await confirm("000000");
  expect(result.current.form.dialogProps).toMatchObject({
    open: true,
    attemptsLeft: 2,
    error: "Incorrect TPIN.",
    busy: false,
  });
  expect(submit).toHaveBeenCalledTimes(1);
  await confirm();
  expect(submit.mock.calls[1][0].idempotencyKey).toBe(submit.mock.calls[0][0].idempotencyKey);
});

it("closes the dialog for a locked TPIN", async () => {
  const { result, start, confirm, submit } = renderForm();
  submit.mockRejectedValueOnce(problem(423, "TPIN_LOCKED"));
  start();
  await confirm();
  expect(result.current.form.dialogProps.open).toBe(false);
  expect(result.current.form.error).toBe("TPIN locked — contact support");
});

it("refreshes the session and goes to setup when the BFF requires a TPIN", async () => {
  const { result, start, confirm, submit } = renderForm();
  submit.mockRejectedValueOnce(problem(403, "TPIN_SETUP_REQUIRED"));
  start();
  await confirm();
  expect(result.current.form.dialogProps.open).toBe(false);
  expect(result.current.path).toBe("/setup");
  expect(refresh).toHaveBeenCalledOnce();
});

it("blocks starts and shows cooldown feedback until Retry-After expires", async () => {
  vi.useFakeTimers();
  const { result, start, confirm, submit } = renderForm();
  submit.mockRejectedValueOnce(problem(403, "MONEY_COOLDOWN", "60"));
  start();
  await confirm();
  act(() => vi.advanceTimersByTime(59_999));
  start();
  expect(result.current.form.dialogProps.open).toBe(false);
  expect(result.current.form.error).toMatch(/blocked until/);
  act(() => vi.advanceTimersByTime(1));
  expect(result.current.form.error).toBeUndefined();
  start();
  expect(result.current.form.dialogProps.open).toBe(true);
  await confirm();
  expect(submit.mock.calls[1][0].idempotencyKey).toBe(submit.mock.calls[0][0].idempotencyKey);
});
