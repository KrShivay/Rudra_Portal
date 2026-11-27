import { describeApiError } from "@rd/platform";

function record(value: unknown): Record<string, unknown> | undefined {
  return value !== null && typeof value === "object"
    ? (value as Record<string, unknown>)
    : undefined;
}

export function problemCode(error: unknown) {
  const code = record(record(error)?.data)?.code;
  return typeof code === "string" ? code : undefined;
}

function attemptsLeft(error: unknown) {
  const count = record(record(error)?.data)?.attemptsLeft;
  return typeof count === "number" ? count : undefined;
}

export function fieldMessage(error: unknown, field: string) {
  const problem = record(record(error)?.data);
  const fieldError = record(problem?.fieldErrors)?.[field];
  if (typeof fieldError === "string") return fieldError;
  const errors = problem?.errors;
  if (Array.isArray(errors)) {
    for (const item of errors) {
      const issue = record(item);
      const path = issue?.pointer ?? issue?.field ?? issue?.path;
      const name = Array.isArray(path)
        ? path.at(-1)
        : typeof path === "string"
          ? path.split(/[/.]/).at(-1)
          : undefined;
      const message = issue?.detail ?? issue?.message;
      if (name === field && typeof message === "string") return message;
    }
    return undefined;
  }
  const value = record(errors)?.[field];
  if (typeof value === "string") return value;
  return Array.isArray(value)
    ? value.find((item): item is string => typeof item === "string")
    : undefined;
}

export function authFeedback(error: unknown) {
  const description = describeApiError(error);
  return {
    ...description,
    code: problemCode(error),
    attemptsLeft: attemptsLeft(error),
    retryUntil: description.retryAfter ? Date.now() + description.retryAfter * 1000 : 0,
  };
}

export type AuthFeedback = ReturnType<typeof authFeedback>;

export function messageWithAttempts({ message, attemptsLeft }: AuthFeedback) {
  if (attemptsLeft === undefined) return message;
  return `${message} ${attemptsLeft} ${attemptsLeft === 1 ? "attempt" : "attempts"} left.`;
}

export function retryLabel(label: string, remaining: number) {
  return remaining > 0 ? `Try again in ${remaining} s` : label;
}

export function isPinPolicyError(code: unknown) {
  return code === "PIN_TOO_WEAK" || code === "TPIN_SAME_AS_PIN";
}
