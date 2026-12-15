import { useCallback, useEffect, useRef, useState } from "react";

export type FieldErrors<K extends string = string> = Partial<Record<K, string>>;

function resolveFocusable(element: Element): HTMLElement | null {
  if (
    element instanceof HTMLInputElement &&
    (element.type === "hidden" || element.getAttribute("aria-hidden") === "true")
  ) {
    const control = element.closest(".MuiInputBase-root, .MuiFormControl-root");
    const target = control?.querySelector<HTMLElement>(
      '[role="combobox"], [tabindex]:not([tabindex="-1"]), input:not([type="hidden"]), button, select, textarea',
    );
    if (target) return target;
  }
  if (element instanceof HTMLElement) {
    if (
      element.matches(
        'input:not([type="hidden"]), textarea, select, button, [role="combobox"], [tabindex]:not([tabindex="-1"])',
      )
    ) {
      return element;
    }
    const child = element.querySelector<HTMLElement>(
      'input:not([type="hidden"]), textarea, select, button, [role="combobox"], [tabindex]:not([tabindex="-1"])',
    );
    if (child) return child;
    return element;
  }
  return null;
}

/** Scrolls the first invalid field into view and moves focus to it. */
export function focusFirstError(
  root?: ParentNode | null,
  fieldNames?: readonly string[],
): HTMLElement | null {
  const scope = root ?? (typeof document !== "undefined" ? document : null);
  if (!scope) return null;

  let candidate: Element | null = scope.querySelector('[aria-invalid="true"]');
  if (!candidate && fieldNames?.length) {
    for (const name of fieldNames) {
      const escaped = typeof CSS !== "undefined" && CSS.escape ? CSS.escape(name) : name;
      candidate =
        scope.querySelector(`[name="${escaped}"]`) ??
        scope.querySelector(`[data-field="${escaped}"]`);
      if (candidate) break;
    }
  }
  if (!candidate) return null;

  const scrollTarget = candidate.closest(".MuiFormControl-root, .MuiStack-root") ?? candidate;
  if (typeof scrollTarget.scrollIntoView === "function") {
    scrollTarget.scrollIntoView({ block: "center" });
  }
  const focusTarget = resolveFocusable(candidate);
  focusTarget?.focus({ preventScroll: true });
  return focusTarget;
}

export function useFieldErrors<K extends string = string>() {
  const [errors, setErrors] = useState<FieldErrors<K>>({});
  const [focusTick, setFocusTick] = useState(0);
  const formRef = useRef<HTMLFormElement & HTMLDivElement>(null);
  const pendingNames = useRef<string[]>([]);

  useEffect(() => {
    if (focusTick === 0) return;
    focusFirstError(formRef.current, pendingNames.current);
  }, [focusTick]);

  const showErrors = useCallback((next: FieldErrors<K>) => {
    const entries = Object.entries(next).filter(([, msg]) => Boolean(msg)) as [K, string][];
    if (entries.length === 0) {
      setErrors({});
      return true;
    }
    const cleaned = Object.fromEntries(entries) as FieldErrors<K>;
    pendingNames.current = entries.map(([k]) => k);
    setErrors(cleaned);
    setFocusTick((t) => t + 1);
    return false;
  }, []);

  const validate = useCallback((fn: () => FieldErrors<K>) => showErrors(fn()), [showErrors]);

  const setFieldError = useCallback((name: K, message: string) => {
    if (!message) return;
    pendingNames.current = [name];
    setErrors((current) => ({ ...current, [name]: message }));
    setFocusTick((t) => t + 1);
  }, []);

  const clearError = useCallback((name: K) => {
    setErrors((current) => {
      if (!(name in current)) return current;
      const next = { ...current };
      delete next[name];
      return next;
    });
  }, []);

  const clearAll = useCallback(() => setErrors({}), []);
  const errorFor = useCallback((name: K) => Boolean(errors[name]), [errors]);
  const helperFor = useCallback((name: K, fallback?: string) => errors[name] ?? fallback, [errors]);

  return {
    errors,
    formRef,
    hasErrors: Object.keys(errors).length > 0,
    errorFor,
    helperFor,
    validate,
    showErrors,
    setFieldError,
    clearError,
    clearAll,
  };
}
