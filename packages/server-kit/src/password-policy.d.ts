export function passwordProblem(
  password: string,
  ctx: { mobile?: string; name?: string },
): null | "COMMON" | "PERSONAL" | "REPETITIVE";
