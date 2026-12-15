export type MessagePackMap = Record<string, Record<string, string>> | Record<string, string>;

export interface IcuValidationResult {
  valid: boolean;
  errors: string[];
  placeholders: string[];
}

export function validateIcuMessage(message: string): IcuValidationResult;

export function formatMessage(
  pack: MessagePackMap | undefined,
  key: string,
  values?: Record<string, unknown>,
  locale?: string,
  fallbackChain?: readonly string[],
  englishDefault?: string,
): string;
