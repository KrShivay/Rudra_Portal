export type SdkInvalidationEvent =
  | { kind: "brand" | "journey"; key: string; version?: number }
  | { kind: "i18n-pack"; locale: string; namespace?: string; version?: number }
  | { kind: "i18n-locale"; locale: string };

export function sdkInvalidationChannel(deployEnv?: string): string;
export function serializeSdkInvalidation(event: SdkInvalidationEvent): string;
export function parseSdkInvalidation(raw: string): SdkInvalidationEvent | null;
