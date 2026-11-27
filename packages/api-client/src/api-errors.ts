import { isRejectedWithValue, type Middleware } from "@reduxjs/toolkit";

type ApiErrorContext = { endpointName?: string };
type ApiErrorListener = (error: unknown, context?: ApiErrorContext) => void;
const listeners = new Set<ApiErrorListener>();

export function subscribeApiErrors(listener: ApiErrorListener) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function reportApiError(error: unknown, context?: ApiErrorContext) {
  listeners.forEach((listener) => listener(error, context));
}

export const apiErrorMiddleware: Middleware = () => (next) => (action) => {
  const result = next(action);
  if (isRejectedWithValue(action)) {
    const { aborted, condition, arg } = action.meta as {
      aborted?: boolean;
      condition?: boolean;
      arg?: { endpointName?: string };
    };
    if (!aborted && !condition) reportApiError(action.payload, { endpointName: arg?.endpointName });
  }
  return result;
};
