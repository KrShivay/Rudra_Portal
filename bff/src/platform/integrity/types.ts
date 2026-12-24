export type IntegrityMode = "google" | "simulated" | "off";
type IntegrityEnforcement = "off" | "log_only" | "enforce";
type IntegrityOnUnavailable = "allow" | "block";
type IntegrityResult = "pass" | "fail" | "skipped" | "unavailable" | "bypassed";

export interface IntegrityVerdict {
  requestHash: string;
  timestampMs: number;
  packageName: string;
  appRecognition: string;
  certDigests: string[];
  versionCode: string;
  deviceLabels: string[];
  licensing: string;
  deviceActivityLevel?: string;
  appAccessRisk?: string[];
  playProtect?: string;
  testing: boolean;
}

export interface IntegrityAuditRecord {
  result: IntegrityResult;
  mode: IntegrityMode;
  enforcement?: IntegrityEnforcement;
  reason?: string;
  by?: string;
  packageName?: string;
  appRecognition?: string;
  certDigest?: string;
  versionCode?: string;
  deviceLabels?: string[];
  licensing?: string;
  deviceActivityLevel?: string;
  appAccessRisk?: string[];
  playProtect?: string;
  tokenTimestampMs?: number;
  requestHashMatch?: boolean;
}

export interface LocationCheckSummary {
  result: "pass" | "fail";
  reasons: string[];
  accuracyM: number;
  ageMs: number;
  precision: "precise" | "approximate";
  mock: boolean;
  flagPresent: boolean;
  inIndia: boolean;
  travelKmh?: number;
  baselineAt?: string;
  baseline?: "none" | "session" | "submission";
}

export type SingleSessionMode = "off" | "web_and_app_each" | "one_total";

export interface SecuritySettings {
  integrityEnforcement: IntegrityEnforcement;
  integrityOnUnavailable: IntegrityOnUnavailable;
  integrityRequireLicensed: boolean;
  locationMoneyMaxAccuracyM: number;
  locationMoneyMaxAgeS: number;
  locationMoneyMaxSpeedKmh: number;
  locationMoneyMinTravelKm: number;
  locationMoneyBaselineResetH: number;
  locationMoneyAllowApproximate: boolean;
  locationMoneyIndiaBounds: boolean;
  singleSession: SingleSessionMode;
}

export const defaultSecuritySettings: SecuritySettings = {
  integrityEnforcement: "off",
  integrityOnUnavailable: "block",
  integrityRequireLicensed: true,
  locationMoneyMaxAccuracyM: 200,
  locationMoneyMaxAgeS: 120,
  locationMoneyMaxSpeedKmh: 250,
  locationMoneyMinTravelKm: 5,
  locationMoneyBaselineResetH: 24,
  locationMoneyAllowApproximate: false,
  locationMoneyIndiaBounds: true,
  singleSession: "off",
};
