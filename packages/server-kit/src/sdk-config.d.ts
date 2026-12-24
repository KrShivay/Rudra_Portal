import type { z } from "zod";

export type TextRef = {
  key: string;
  en: string;
};

export type ConditionScalar = string | number | boolean;

export type ConditionLeaf =
  | { field: string; op: "empty" | "notEmpty" }
  | { field: string; op: "eq" | "ne" | "gt" | "lt"; value: ConditionScalar }
  | { field: string; op: "in" | "notIn"; value: ConditionScalar[] }
  | { field: string; op: "hasFlag"; value: string };

export type Condition = ConditionLeaf | { all: Condition[] } | { any: Condition[] };

export type ValidationRule =
  | { type: "required"; message: TextRef }
  | { type: "minLength"; min: number; message: TextRef }
  | { type: "maxLength"; max: number; message: TextRef }
  | { type: "pattern"; pattern: string; message: TextRef }
  | { type: "min"; min: number; message: TextRef }
  | { type: "max"; max: number; message: TextRef }
  | { type: "dateMin"; date: string; message: TextRef }
  | { type: "dateMax"; date: string; message: TextRef }
  | { type: "timeNotPastIfToday"; dateField: string; message: TextRef }
  | { type: "timeNotFutureIfToday"; dateField: string; message: TextRef }
  | { type: "mobileIN"; message: TextRef }
  | { type: "email"; message: TextRef }
  | { type: "pincode"; message: TextRef }
  | { type: "pan"; message: TextRef }
  | { type: "aadhaar"; message: TextRef }
  | { type: "ifsc"; message: TextRef }
  | { type: "latinOnly"; message: TextRef }
  | { type: "equalsField"; field: string; message: TextRef }
  | { type: "fileCount"; min?: number; max?: number; message: TextRef }
  | { type: "fileSize"; maxBytes: number; message: TextRef }
  | { type: "fileMime"; mimeTypes: string[]; message: TextRef }
  | { type: "faceRequired"; minFaces?: number; maxFaces?: number; message: TextRef }
  | { type: "livenessRequired"; message: TextRef };

export type FieldTransform =
  | { type: "wrapArray" }
  | { type: "join"; sep: string }
  | { type: "split"; sep: string }
  | { type: "toNumber" }
  | { type: "toString" }
  | { type: "trim" }
  | { type: "upper" }
  | { type: "lower" }
  | { type: "dateFormat"; pattern: string }
  | { type: "constant"; value: ConditionScalar };

export declare const FIELD_TYPES: readonly [
  "text",
  "multiline",
  "number",
  "amount",
  "mobile",
  "email",
  "pan",
  "aadhaar",
  "pincode",
  "ifsc",
  "select",
  "searchableSelect",
  "multiselect",
  "radio",
  "checkbox",
  "consent",
  "toggle",
  "date",
  "time",
  "addressBlock",
  "photo",
  "document",
  "barcode",
  "ocr",
  "locationStamp",
  "sectionHeader",
  "infoBanner",
  "divider",
];

export type FieldType = (typeof FIELD_TYPES)[number];

export type AddressPartConfig = {
  payloadKey: string;
  label: TextRef;
  required: boolean;
  requiredIf?: Condition;
  rules?: ValidationRule[];
};

export type FormField = {
  key: string;
  type: FieldType;
  label?: TextRef;
  placeholder?: TextRef;
  help?: TextRef;
  default?: ConditionScalar | string[];
  prefill?: string;
  required?: boolean;
  disabled?: boolean;
  visibleIf?: Condition;
  enabledIf?: Condition;
  requiredIf?: Condition;
  rules?: ValidationRule[];
  layout?: { row?: number; weight?: number };
  options?:
    | Array<{ value: string; label: TextRef; flags?: string[] }>
    | { source: string; parentField?: string; searchable?: boolean };
  payloadKey?: string;
  sensitive?: boolean;
  capture?: CaptureRequest;
  addressConfig?: {
    allowNearbyPlaces?: boolean;
    allowPincodeLookup?: boolean;
    allowManual?: boolean;
    nearbySource?: string;
    sourcePayloadKey?: string;
    parts?: {
      line?: AddressPartConfig;
      pincode?: AddressPartConfig;
      city?: AddressPartConfig;
      subDistrict?: AddressPartConfig;
      district?: AddressPartConfig;
      state?: AddressPartConfig;
    };
  };
  locationConfig?: {
    blockMock?: boolean;
    requirePrecise?: boolean;
    maxAgeMs?: number;
    timeoutMs?: number;
    disclosure?: TextRef;
  };
};

export type CaptureRequest = {
  mode: "PHOTO" | "SELFIE" | "LIVENESS" | "BARCODE" | "OCR" | "DOCUMENT";
  lens?: "BACK" | "FRONT";
  overlay?: "NONE" | "RECT" | "ID_CARD" | "A4" | "OVAL";
  instructions?: TextRef;
  sampleImageUrl?: string;
  allowGallery?: boolean;
  count?: { min: number; max: number };
  flash?: "AUTO" | "ON" | "OFF";
  compression?: { maxDimension: number; quality: number; maxBytes: number };
  stamp?: { dateTime?: boolean; latLong?: boolean; address?: boolean };
  face?: {
    minSizeRatio?: number;
    maxSizeRatio?: number;
    maxEulerY?: number;
    maxEulerZ?: number;
    minEyeOpenProb?: number;
    minBrightness?: number;
    maxBrightness?: number;
    minLaplacianVariance?: number;
    stableHoldMs?: number;
  };
  liveness?: {
    challenges?: Array<"BLINK" | "SMILE" | "TURN_LEFT" | "TURN_RIGHT">;
    challengeCount?: number;
    smileThreshold?: number;
    yawThreshold?: number;
    timeoutMs?: number;
    maxAttempts?: number;
  };
  scan?: {
    formats?: Array<
      | "QR"
      | "AZTEC"
      | "CODE_128"
      | "CODE_39"
      | "EAN_13"
      | "EAN_8"
      | "PDF_417"
      | "DATA_MATRIX"
      | "ALL"
    >;
    parser?: "raw" | "panQr" | "upiQr";
    continuous?: boolean;
  };
  ocr?: {
    extractor?: "pan" | "regex";
    pattern?: string;
    live?: boolean;
  };
  document?: {
    allowMlKitScanner?: boolean;
  };
};

export type NextTarget = string | Array<{ when?: Condition; goto: string }>;

export type JourneyStep =
  | {
      id: string;
      kind: "capture";
      title: TextRef;
      group?: TextRef;
      capture: CaptureRequest;
      outputKey?: string;
      required: boolean;
      requiredIf?: Condition;
      next: NextTarget;
    }
  | {
      id: string;
      kind: "choice";
      title: TextRef;
      subtitle?: TextRef;
      group?: TextRef;
      outputKey?: string;
      options: Array<{
        value: string;
        label: TextRef;
        description?: TextRef;
        icon?: string;
        goto?: string;
        hostAction?: string;
      }>;
    }
  | {
      id: string;
      kind: "form";
      title: TextRef;
      group?: TextRef;
      pages: Array<{ id: string; title?: TextRef; fields: FormField[] }>;
      next: NextTarget;
    }
  | {
      id: string;
      kind: "schedule";
      title: TextRef;
      group?: TextRef;
      minDate: string;
      maxDate?: string;
      notPastIfToday: boolean;
      durationMinutes: number;
      dateKey?: string;
      startTimeKey?: string;
      endTimeKey?: string;
      detailsRequired?: boolean;
      remarksRequired: boolean;
      remarksRequiredIf?: Condition;
      remarksRules?: ValidationRule[];
      next: NextTarget;
    }
  | {
      id: string;
      kind: "review";
      title: TextRef;
      group?: TextRef;
      editableSteps?: string[];
      next: NextTarget;
    }
  | {
      id: string;
      kind: "submit";
      title: TextRef;
      group?: TextRef;
      targetId: string;
      next: NextTarget;
    }
  | {
      id: string;
      kind: "result";
      title: TextRef;
      group?: TextRef;
      messageSource: "serverOrDefault" | "serverOnly" | "defaultOnly";
      defaultMessage: TextRef;
      actions: Array<{
        label: TextRef;
        kind: "done" | "hostAction" | "goto";
        hostAction?: string;
        goto?: string;
      }>;
    }
  | {
      id: string;
      kind: "hostAction";
      title?: TextRef;
      group?: TextRef;
      actionId: string;
      returnKeys: string[];
    };

export type ComputedField =
  | { payloadKey: string; kind: "distanceKm"; from: string; to: string; fallback?: string }
  | { payloadKey: string; kind: "address"; from: string; fallback?: string }
  | { payloadKey: string; kind: "joinFields"; fields: string[]; sep: string };

export type SubmitTarget = {
  endpoint: string;
  method: "POST" | "PUT";
  body: "json" | "multipart";
  files?: {
    mode: "uploadFirst" | "inline";
    uploadEndpoint?: string;
    fileField: string;
    resultPath?: string;
    fileNamePattern?: string;
  };
  staticFields?: Record<string, ConditionScalar>;
  transforms?: Record<string, FieldTransform[]>;
  computed?: ComputedField[];
  success: {
    httpStatus: "2xx" | number[];
    jsonPath?: string;
    equals?: ConditionScalar;
  };
  messagePath?: string;
  referencePath?: string;
  nextStepPath?: string;
  sessionExpired?: {
    httpStatus: number[];
    htmlBody: boolean;
  };
};

export type JourneyConfig = {
  kind: "journey";
  schemaVersion: 1;
  id: string;
  version: number;
  minSdkVersion: string;
  title: TextRef;
  entry: {
    title: TextRef;
    purpose: TextRef;
    estimate?: TextRef;
  };
  allowedOrigins: string[];
  offline: {
    drafts: boolean;
    queue: boolean;
    maxAgeHours: number;
  };
  prefill?: Record<string, string>;
  submitTargets: Record<string, SubmitTarget>;
  steps: JourneyStep[];
  startStep: string;
};

export declare const PALETTE_IDS: readonly ["graphite-emerald", "emerald-green", "petrol-teal"];

export type PaletteId = (typeof PALETTE_IDS)[number];

export type BrandColorRoles = {
  primary: string;
  primaryHover: string;
  primaryPressed: string;
  onPrimary: string;
  primarySubtle: string;
  secondary: string;
  onSecondary: string;
  accent: string;
  background: string;
  surface: string;
  surfaceElevated: string;
  surfaceSubtle: string;
  navigation: string;
  navigationText: string;
  navigationActive: string;
  navigationActiveText: string;
  textPrimary: string;
  textSecondary: string;
  textMuted: string;
  border: string;
  borderStrong: string;
  focusRing: string;
  success: string;
  successBg: string;
  warning: string;
  warningBg: string;
  error: string;
  errorBg: string;
  info: string;
  infoBg: string;
  disabledText: string;
  disabledBg: string;
  overlay: string;
};

export type FontConfig =
  | { preset: "inter" | "ibm-plex-sans" | "noto-sans" | "system" }
  | {
      custom: {
        family: string;
        files: Array<{
          weight: 400 | 500 | 600 | 700;
          style: "normal" | "italic";
          url: string;
          sha256: string;
        }>;
      };
    };

export type BrandConfig = {
  kind: "brand";
  schemaVersion: 1;
  key: string;
  palette: PaletteId | "custom";
  colors?: {
    light: BrandColorRoles;
    dark: BrandColorRoles;
  };
  overrides?: {
    light?: Partial<BrandColorRoles>;
    dark?: Partial<BrandColorRoles>;
  };
  appName: TextRef;
  logoUrl: string;
  radii: {
    xs: number;
    sm: number;
    md: number;
    lg: number;
    xl: number;
    pill: number;
  };
  typography: {
    font: FontConfig;
    pageTitle: number;
    sectionTitle: number;
    body: number;
    small: number;
    caption: number;
  };
  locales: {
    default: string;
    enabled: string[];
  };
  /** Where a preset's brand colour may fill large areas; default neutral/neutral. Ignored for custom palettes. */
  chrome?: {
    surfaces: "neutral" | "tinted";
    navigation: "neutral" | "brand";
  };
};

export type SdkConfig = BrandConfig | JourneyConfig;

export type ContrastIssue = {
  mode: "light" | "dark";
  backgroundRole: string;
  foregroundRole: string;
  ratio: number;
  required: number;
  severity: "error" | "warning";
};

export function portableRegexProblem(pattern: string): string | null;
export const textRefSchema: z.ZodType<TextRef>;
export const conditionSchema: z.ZodType<Condition>;
export const ruleSchema: z.ZodType<ValidationRule>;
export const captureRequestSchema: z.ZodType<CaptureRequest>;
export const fieldSchema: z.ZodType<FormField>;
export const transformSchema: z.ZodType<FieldTransform>;
export const submitTargetSchema: z.ZodType<SubmitTarget>;
export const nextSchema: z.ZodType<NextTarget>;
export const formStepSchema: z.ZodType<Extract<JourneyStep, { kind: "form" }>>;
export const stepSchema: z.ZodType<JourneyStep>;
export const journeySchema: z.ZodType<JourneyConfig>;
export const brandColorRolesSchema: z.ZodType<BrandColorRoles>;
export const brandSchema: z.ZodType<BrandConfig>;
export const sdkConfigSchema: z.ZodType<SdkConfig>;

export function parseSdkConfig(input: unknown): SdkConfig;
export function sdkConfigJsonSchema(): Record<string, unknown>;
export function entryGroups(journey: JourneyConfig): TextRef[];
export function resolveBrandColors(brand: BrandConfig, mode: "light" | "dark"): BrandColorRoles;
export function contrastIssues(brand: BrandConfig): ContrastIssue[];

export type PortalBrandFontConfig =
  | { preset: "inter" | "ibm-plex-sans" | "noto-sans" | "system" }
  | {
      family: string;
      files: Array<{
        weight: 400 | 500 | 600 | 700;
        style: "normal" | "italic";
        url: string;
        sha256: string;
      }>;
    };

export interface PortalBrandConfig {
  palette: BrandConfig["palette"];
  overrides?: {
    light?: Record<string, string>;
    dark?: Record<string, string>;
  };
  colors?: {
    light: Record<string, string>;
    dark: Record<string, string>;
  };
  chrome: NonNullable<BrandConfig["chrome"]>;
  typography: {
    font: PortalBrandFontConfig;
  };
}

export function toPortalBrandConfig(brand: BrandConfig): PortalBrandConfig;
export function matchesIfNoneMatch(header: string | undefined, etag: string): boolean;
