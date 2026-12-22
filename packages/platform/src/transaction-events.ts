import { useEffect, useRef, useState } from "react";
import { useDispatch } from "react-redux";
import {
  api,
  formatGeoHeader,
  getGeoFix,
  type createApiStore,
  type TransactionView,
} from "@rd/api-client";
import { z } from "zod";
import { useAppConfig } from "./index";
import { useSession } from "./session";

const transactionEvent = z.object({
  id: z.uuid(),
  service: z.enum(["recharge", "bbps", "bc", "settlement", "aeps"]),
  amount: z.number().int().nonnegative(),
  state: z.enum(["pending", "success", "failed", "reversed"]),
  reason: z
    .object({
      code: z.enum([
        "INSUFFICIENT_BALANCE",
        "LIMIT_EXCEEDED",
        "PARTNER_DECLINED",
        "PARTNER_TIMEOUT",
        "PARTNER_REVERSED",
        "DEADLINE_EXCEEDED",
        "CORE_REJECTED",
        "CORE_UNAVAILABLE",
      ]),
    })
    .nullable(),
  partnerRef: z.string().nullable(),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
  completedAt: z.iso.datetime().nullable(),
  reversedAt: z.iso.datetime().nullable(),
}) satisfies z.ZodType<TransactionView>;

const backoff = [1000, 2000, 5000, 10_000, 30_000] as const;
const hiddenTimeout = 60_000;
type Status = "connecting" | "open" | "closed";

export function useTransactionEvents(onEvent?: (view: TransactionView) => void) {
  const { apiUrl } = useAppConfig();
  const session = useSession();
  const epoch = session.status === "active" ? session.epoch : undefined;
  const dispatch = useDispatch<ReturnType<typeof createApiStore>["dispatch"]>();
  const callback = useRef(onEvent);
  const [status, setStatus] = useState<Status>("closed");

  useEffect(() => {
    callback.current = onEvent;
  }, [onEvent]);

  useEffect(() => {
    setStatus("closed");
    if (epoch === undefined || typeof EventSource === "undefined") return;

    let source: EventSource | undefined;
    let retryTimer: ReturnType<typeof setTimeout> | undefined;
    let hiddenTimer: ReturnType<typeof setTimeout> | undefined;
    let hiddenAt: number | undefined;
    let paused = false;
    let failures = 0;

    function disconnect() {
      source?.close();
      source = undefined;
      clearTimeout(retryTimer);
    }

    function connect() {
      if (paused) return;
      setStatus("connecting");
      // EventSource cannot send headers, so the location travels as the same X-Geo value.
      const geo = getGeoFix();
      const query = geo ? `?geo=${encodeURIComponent(formatGeoHeader(geo))}` : "";
      const stream = new EventSource(
        apiUrl.replace(/\/$/, "") + "/v1/transactions/events" + query,
        { withCredentials: true },
      );
      source = stream;
      stream.onopen = () => {
        if (source !== stream) return;
        failures = 0;
        setStatus("open");
        // The first open also catches changes before mount, including after session refresh.
        dispatch(api.util.invalidateTags(["Transaction", "Credit"]));
      };
      stream.onerror = () => {
        if (source !== stream) return;
        disconnect();
        setStatus("connecting");
        const delay = backoff[failures];
        failures = Math.min(failures + 1, backoff.length - 1);
        const jittered = Math.min(backoff[backoff.length - 1], delay * (0.8 + Math.random() * 0.4));
        retryTimer = setTimeout(connect, jittered);
      };
      stream.addEventListener("credit", () => {
        if (source === stream)
          dispatch(api.util.invalidateTags(["Credit", { type: "Transaction", id: "LIST" }]));
      });
      stream.addEventListener("transaction", (event) => {
        if (source !== stream || !(event instanceof MessageEvent)) return;
        let data: unknown;
        try {
          data = JSON.parse(event.data);
        } catch {
          return;
        }
        const parsed = transactionEvent.safeParse(data);
        if (!parsed.success) return;
        const view = parsed.data;
        void dispatch(api.util.upsertQueryData("getTransaction", { id: view.id }, view));
        dispatch(api.util.invalidateTags([{ type: "Transaction", id: "LIST" }]));
        callback.current?.(view);
      });
    }

    function visibilityChanged() {
      if (document.visibilityState === "hidden") {
        if (hiddenAt !== undefined) return;
        hiddenAt = Date.now();
        hiddenTimer = setTimeout(() => {
          paused = true;
          disconnect();
          setStatus("closed");
        }, hiddenTimeout);
      } else {
        clearTimeout(hiddenTimer);
        const hiddenLongEnough = hiddenAt !== undefined && Date.now() - hiddenAt >= hiddenTimeout;
        hiddenAt = undefined;
        if (paused || hiddenLongEnough) {
          paused = false;
          disconnect();
          connect();
        }
      }
    }

    document.addEventListener("visibilitychange", visibilityChanged);
    visibilityChanged();
    connect();
    return () => {
      document.removeEventListener("visibilitychange", visibilityChanged);
      clearTimeout(hiddenTimer);
      disconnect();
    };
  }, [apiUrl, dispatch, epoch]);

  return { status: epoch === undefined ? "closed" : status };
}
