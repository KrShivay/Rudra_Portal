import { randomUUID } from "node:crypto";

export const REQUEST_ID_PATTERN = /^[A-Za-z0-9-]{8,64}$/;

/**
 * Accept a client-sent X-Request-ID only when it matches [A-Za-z0-9-]{8,64};
 * otherwise generate a fresh UUID.
 *
 * @param {{ headers: Record<string, string | string[] | undefined> }} request
 * @returns {string}
 */
export function requestId(request) {
  const id = request.headers["x-request-id"];
  return typeof id === "string" && REQUEST_ID_PATTERN.test(id) ? id : randomUUID();
}
