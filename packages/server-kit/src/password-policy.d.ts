import type { z } from "zod";

export const PASSWORD_MIN_LENGTH: 8;
export const PASSWORD_MAX_LENGTH: 20;
export const newPasswordSchema: z.ZodType<string, string>;
export function passwordProblem(
  password: string,
  ctx: { mobile?: string; name?: string },
): null | "COMMON" | "PERSONAL" | "REPETITIVE";
