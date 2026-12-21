import { useEffect, useRef, useState } from "react";
import { Alert, Button, Typography } from "@rd/ui";
import { ApiError } from "./api";
import { messages as m } from "./messages";
import { isInlineApiError } from "./outcome";

export function useSubmission(endpointName?: string) {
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
      if (
        !(failure instanceof ApiError) ||
        isInlineApiError({ status: failure.status, data: { code: failure.code } }, endpointName)
      ) {
        setError(failure);
      }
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
      action={
        retry && (
          <Button data-testid="kyc-request-retry" onClick={retry}>
            {m.retry}
          </Button>
        )
      }
      sx={{ overflowWrap: "anywhere" }}
    >
      {message ?? (error instanceof ApiError ? error.message : m.unavailable)}
    </Alert>
  );
}

export function Loading() {
  return <Typography role="status">{m.loading}</Typography>;
}

export function focusFirstError(container: HTMLElement | null | undefined) {
  if (!container) return;
  const target = container.querySelector<HTMLElement>(
    '[aria-invalid="true"], input:invalid, select:invalid, textarea:invalid',
  );
  if (!target) return;
  target.scrollIntoView?.({ block: "center" });
  target.focus?.();
}

const documentSignatures = {
  "application/pdf": [37, 80, 68, 70, 45],
  "image/jpeg": [255, 216],
  "image/png": [137, 80, 78, 71, 13, 10, 26, 10],
  "image/webp": [82, 73, 70, 70],
} as const;

export type AllowedDocumentType = keyof typeof documentSignatures;

export async function encodeDocumentFile<T extends AllowedDocumentType>(
  file: File,
  allowedTypes: readonly T[],
  maxBytes: number,
  sizeError: string,
) {
  const contentType = file.type as T;
  const signature = allowedTypes.includes(contentType)
    ? documentSignatures[contentType]
    : undefined;
  if (!signature || file.size < 1 || file.size > maxBytes) {
    throw new Error(sizeError);
  }
  const bytes = new Uint8Array(await file.arrayBuffer());
  if (
    !signature.every((byte, index) => bytes[index] === byte) ||
    (contentType === "image/webp" && String.fromCharCode(...bytes.subarray(8, 12)) !== "WEBP")
  ) {
    throw new Error("The file content does not match its reported format.");
  }
  let data = "";
  for (let index = 0; index < bytes.length; index += 8192) {
    data += String.fromCharCode(...bytes.subarray(index, index + 8192));
  }
  return {
    filename: file.name.slice(0, 100) || "document",
    contentType,
    sizeBytes: file.size,
    contentBase64: btoa(data),
  };
}
