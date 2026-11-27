import type { IncomingMessage } from "node:http";

export const REQUEST_ID_PATTERN: RegExp;

export function requestId(request: Pick<IncomingMessage, "headers">): string;
