export const CLIENT_HEADER_PATTERN: RegExp;
export const CLIENT_HEADER_MAX_LENGTH: number;

export function parseClientHeader(raw: string | string[] | undefined): string | undefined;
export function clientMetricLabel(raw: string | string[] | undefined): string;
