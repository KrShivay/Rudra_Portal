import { useEffect, useRef, useState } from "react";
import { Alert, Button, Typography } from "@rd/ui";
import { ApiError } from "./api";
import { messages as m } from "./messages";

export function useSubmission() {
  const inFlight = useRef(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>();
  async function run(action: () => Promise<void>) {
    if (inFlight.current) return;
    inFlight.current = true;
    setError(undefined);
    setBusy(true);
    try {
      await action();
    } catch (failure) {
      setError(failure);
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  }
  return { busy, error, run, clear: () => setError(undefined) };
}

export function useQuery<T>(load: (signal: AbortSignal) => Promise<T>) {
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState<{
    load: typeof load;
    attempt: number;
    data?: T;
    error?: unknown;
  }>();
  useEffect(() => {
    const controller = new AbortController();
    void load(controller.signal).then(
      (data) => {
        if (!controller.signal.aborted) setResult({ load, attempt, data });
      },
      (error: unknown) => {
        if (!controller.signal.aborted) setResult({ load, attempt, error });
      },
    );
    return () => controller.abort();
  }, [load, attempt]);
  return {
    ...(result?.load === load && result.attempt === attempt ? result : {}),
    reload: () => setAttempt((current) => current + 1),
  };
}

export function RequestError({
  error,
  retry,
  message,
}: {
  error: unknown;
  retry?: () => void;
  message?: string;
}) {
  return (
    <Alert
      severity="error"
      action={retry && <Button onClick={retry}>{m.retry}</Button>}
      sx={{ overflowWrap: "anywhere" }}
    >
      {message ?? (error instanceof ApiError ? error.message : m.unavailable)}
    </Alert>
  );
}

export function Loading() {
  return <Typography role="status">{m.loading}</Typography>;
}
