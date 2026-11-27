import { useEffect } from "react";
import { subscribeApiErrors } from "@rd/api-client";
import { describeApiError, isInlineApiError } from "@rd/platform";
import { useToast } from "@rd/ui";

export function ApiErrorToasts() {
  const { notify } = useToast();
  useEffect(
    () =>
      subscribeApiErrors((error) => {
        if (isInlineApiError(error)) return;
        const { message, retryAfter } = describeApiError(error);
        notify({
          message: retryAfter === undefined ? message : `${message} Try again in ${retryAfter} s`,
        });
      }),
    [notify],
  );
  return null;
}
