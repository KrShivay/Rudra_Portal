import type {
  Condition,
  FieldTransform,
  FormField,
  JourneyConfig,
  JourneyStep,
  SubmitTarget,
} from "./sdk-config.js";

export type EvalContext = {
  now: string;
  timeZone?: string;
  values?: Record<string, unknown>;
};

export type SuccessEvaluation = {
  ok: boolean;
  sessionExpired: boolean;
  message: string | null;
  reference: string | null;
  nextStep: string | null;
};

export function evaluateCondition(cond: Condition, values: Record<string, unknown>): boolean;

export function resolveDateBound(bound: string, ctx: { now: string; timeZone?: string }): string;

export function validateField(field: FormField, value: unknown, ctx: EvalContext): string[];

export function validateStep(
  step: JourneyStep,
  values: Record<string, unknown>,
  ctx: { now: string; timeZone?: string },
): Record<string, string[]>;

export function resolveNext(step: JourneyStep, values: Record<string, unknown>): string | null;

export function applyTransforms(
  value: unknown,
  transforms: FieldTransform[],
  ctx?: { now?: string; timeZone?: string },
): unknown;

export function buildPayload(
  journey: JourneyConfig,
  targetId: string,
  values: Record<string, unknown>,
  ctx?: { now?: string; timeZone?: string },
): Record<string, unknown>;

export function readPath(obj: unknown, path: string): unknown;

export function evaluateSuccess(
  target: SubmitTarget,
  httpStatus: number,
  body: unknown,
): SuccessEvaluation;
