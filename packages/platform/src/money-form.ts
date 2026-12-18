import { useEffect, useRef, useState } from "react";
import { useDispatch } from "react-redux";
import { useNavigate } from "react-router";
import { useLanguage } from "@rd/ui";
import { api, type createApiStore, type TransactionView } from "@rd/api-client";
import { describeApiError } from "./errors";
import { usePlatformMessages } from "./i18n";
import { useSessionActions } from "./session";

type State = {
  phase:
    | "idle"
    | "prompt"
    | "submitting"
    | "retryDelay"
    | "cooldown"
    | "retryable"
    | "processing"
    | "final";
  result?: TransactionView;
  error?: string;
  attemptsLeft?: number;
};
type Attempt = { payload: string; key: string; retries: number };
const idle: State = { phase: "idle" };
const maxRetries = 3;
export const MAX_TRANSACTION_PAISE = 100_000_000;

function serializeBody(body: object) {
  return JSON.stringify(body, (_key, value: unknown) =>
    value && typeof value === "object" && !Array.isArray(value)
      ? Object.fromEntries(Object.entries(value).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)))
      : value,
  );
}

export function useMoneyForm<TBody extends object>(
  submit: (args: {
    body: TBody & { tpin: string };
    idempotencyKey: string;
  }) => Promise<TransactionView>,
) {
  const { language } = useLanguage();
  const msg = usePlatformMessages();
  const navigate = useNavigate();
  const { refresh } = useSessionActions();
  const dispatch = useDispatch<ReturnType<typeof createApiStore>["dispatch"]>();
  const [state, setState] = useState(idle);
  const current = useRef<State>(idle);
  const attempt = useRef<Attempt>();
  const timer = useRef<ReturnType<typeof setTimeout>>();

  useEffect(
    () => () => {
      clearTimeout(timer.current);
      attempt.current = undefined;
    },
    [],
  );

  function update(next: State) {
    current.current = next;
    setState(next);
  }

  function reset() {
    clearTimeout(timer.current);
    attempt.current = undefined;
    update(idle);
  }

  function start(body: TBody) {
    const { phase } = current.current;
    if (phase !== "idle" && phase !== "retryable" && phase !== "final") return;

    const payload = serializeBody({ ...body, tpin: undefined });
    let key = attempt.current?.key;
    if (attempt.current && attempt.current.payload !== payload) {
      if (phase !== "final") return;
      key = undefined;
    }
    attempt.current = { payload, key: key ?? crypto.randomUUID(), retries: 0 };
    update({ phase: "prompt" });
  }

  async function onSubmit(tpin: string) {
    const operation = attempt.current;
    if (!operation || current.current.phase !== "prompt" || !/^\d{6}$/.test(tpin)) return;
    update({ phase: "submitting" });

    try {
      const body = JSON.parse(operation.payload) as TBody;
      const request = submit({ body: { ...body, tpin }, idempotencyKey: operation.key });
      tpin = "";
      const result = await request;
      if (attempt.current !== operation) return;
      update({ phase: "final", result });
      dispatch(api.util.invalidateTags([{ type: "Transaction", id: "LIST" }]));
    } catch (value) {
      tpin = "";
      if (attempt.current !== operation) return;
      const problem = value as
        | {
            status?: number | string;
            originalStatus?: number;
            data?: { code?: string; attemptsLeft?: number };
          }
        | null
        | undefined;
      const status = problem?.originalStatus ?? problem?.status;
      const { code, attemptsLeft } = problem?.data ?? {};
      const { message, retryAfter } = describeApiError(value, language);

      if (code === "TPIN_INVALID") {
        update({ phase: "prompt", attemptsLeft, error: msg.incorrectTpin });
      } else if (code === "TPIN_LOCKED") {
        update({ phase: "final", error: msg.lockedTpin });
      } else if (code === "TPIN_SETUP_REQUIRED") {
        update({ phase: "final" });
        void refresh();
        void navigate("/setup", { replace: true });
      } else if (code === "MONEY_COOLDOWN") {
        const delay = (retryAfter ?? 0) * 1000;
        if (delay > 0) {
          const until = new Date(Date.now() + delay).toLocaleString();
          update({ phase: "cooldown", error: msg.moneyBlockedUntil(until) });
          timer.current = setTimeout(() => update({ phase: "retryable" }), delay);
        } else {
          update({ phase: "retryable", error: message });
        }
      } else if (status === 503 || code === "REQUEST_IN_PROGRESS") {
        if (operation.retries >= maxRetries) {
          update({ phase: "processing", error: msg.transactionProcessing });
          dispatch(api.util.invalidateTags(["Transaction"]));
          return;
        }
        operation.retries++;
        update({ phase: "retryDelay" });
        timer.current = setTimeout(() => update({ phase: "prompt" }), (retryAfter ?? 1) * 1000);
      } else {
        const retryable = typeof status !== "number" || status >= 500 || status === 429;
        update({ phase: retryable ? "retryable" : "final", error: message });
      }
    }
  }

  return {
    start,
    dialogProps: {
      open: state.phase === "prompt" || state.phase === "submitting",
      onSubmit,
      onCancel: () => {
        if (current.current.phase === "prompt") update({ phase: "retryable" });
      },
      busy: state.phase === "submitting",
      attemptsLeft: state.attemptsLeft,
      error: state.phase === "prompt" ? state.error : undefined,
    },
    pending: state.phase === "submitting" || state.phase === "retryDelay",
    result: state.result,
    error: state.error,
    reset,
  };
}
