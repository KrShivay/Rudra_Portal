import { useEffect } from "react";
import { subscribeApiErrors } from "@rd/api-client";
import { useToast } from "@rd/ui";
import { describeApiError, isInlineApiError } from "./errors";

/** Subscribes to API errors and surfaces non-inline errors as toast notifications. */
export function ApiErrorToasts() {
  const { notify } = useToast();
  useEffect(
    () =>
      subscribeApiErrors((error) => {
        if (isInlineApiError(error)) return;
        const { message, retryAfter, requestId } = describeApiError(error);
        notify({
          message: retryAfter === undefined ? message : `${message} Try again in ${retryAfter} s`,
          ...(requestId ? { reference: requestId } : {}),
        });
      }),
    [notify],
  );
  return null;
}
