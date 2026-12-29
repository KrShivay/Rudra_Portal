const SAFE = /^[A-Za-z0-9_]{1,60}$/;

/**
 * Name the cause of an unhandled error for logs: the innermost error's type and code
 * (for example a Postgres SQLSTATE). Never the message, which may hold private data.
 *
 * @param {unknown} error
 * @returns {{ errorName?: string, errorCode?: string }}
 */
export function errorTag(error) {
  let inner = /** @type {any} */ (error);
  for (let depth = 0; depth < 5 && inner?.cause && typeof inner.cause === "object"; depth += 1)
    inner = inner.cause;
  const pick = (/** @type {unknown} */ value) =>
    typeof value === "string" && SAFE.test(value) ? value : undefined;
  return { errorName: pick(inner?.name), errorCode: pick(inner?.code) };
}
