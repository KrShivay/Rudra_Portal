import { useRef, useState } from "react";
import { describeApiError, extractFieldErrors, isUnresolvedMoneyError } from "@rd/platform";

export function useQrSubmit(
  create: (tpin: string, key: string) => Promise<void>,
  onError: (error: unknown) => void,
) {
  const key = useRef<string>();
  const inFlight = useRef(false);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [uncertain, setUncertain] = useState(false);
  const [error, setError] = useState<string>();

  async function confirm(tpin: string) {
    if (inFlight.current) return;
    inFlight.current = true;
    setBusy(true);
    setError(undefined);
    key.current ??= crypto.randomUUID();
    try {
      await create(tpin, key.current);
      setOpen(false);
    } catch (failure) {
      const problem = failure as {
        status?: unknown;
        originalStatus?: number;
        data?: { code?: string };
      };
      const field = extractFieldErrors(failure)?.tpin;
      if (field || problem.data?.code === "TPIN_INVALID") {
        setError(field ?? describeApiError(failure).message);
        return;
      }
      setOpen(false);
      const status = problem.originalStatus ?? problem.status;
      if (
        uncertain ||
        isUnresolvedMoneyError(failure) ||
        status === 503 ||
        problem.data?.code === "REQUEST_IN_PROGRESS"
      ) {
        setUncertain(true);
      } else {
        if (problem.data?.code !== "SERVICE_NOT_ENABLED") key.current = undefined;
        onError(failure);
      }
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  }

  return {
    uncertain,
    open() {
      setError(undefined);
      setOpen(true);
    },
    reset() {
      key.current = undefined;
      setUncertain(false);
    },
    dialog: { open, error, busy, onCancel: () => setOpen(false), onSubmit: confirm },
  };
}
