export type PidOptions = {
  fType: number;
  fCount: number;
  env: "P" | "PP";
  wadh?: string;
  timeoutMs: number;
};

export type RdScheme = "http" | "https";
export type SecurityLevel = "L0" | "L1";

function escapeAttribute(value: string | number): string {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&apos;")
    .replaceAll("\t", "&#9;")
    .replaceAll("\n", "&#10;")
    .replaceAll("\r", "&#13;");
}

function pidOptionsBuilder(vendorAttributes: Record<string, string>, vendorElements = "") {
  return ({ fType, fCount, env, wadh = "", timeoutMs }: PidOptions): string => {
    const attributes = {
      fType,
      fCount,
      env,
      wadh,
      timeout: timeoutMs,
      format: "0",
      pidVer: "2.0",
      ...vendorAttributes,
    };
    const opts = Object.entries(attributes)
      .map(([name, value]) => `${name}="${escapeAttribute(value)}"`)
      .join(" ");
    return `<PidOptions ver="1.0"><Opts ${opts}/>${vendorElements}</PidOptions>`;
  };
}

const defaultPaths = { infoPath: "/rd/info", capturePath: "/rd/capture" } as const;
const defaultSchemes: readonly RdScheme[] = ["http", "https"];
const inactiveBiometrics = { iCount: "0", pCount: "0", posh: "UNKNOWN" };
const l1Attributes = { iCount: "", iType: "", pCount: "", pType: "", otp: "", posh: "" };
const demoAndCustomOptions = "<Demo/><CustOpts/>";
const demoCustomAndBios = `${demoAndCustomOptions}<Bios/>`;

const mantraFingerprint = {
  ...defaultPaths,
  schemes: defaultSchemes,
  buildPidOptions: pidOptionsBuilder(
    inactiveBiometrics,
    '<CustOpts><Param name="mantrakey" value="undefined"/></CustOpts>',
  ),
};
const startekFingerprint = {
  ...defaultPaths,
  schemes: defaultSchemes,
  buildPidOptions: pidOptionsBuilder(
    { ...inactiveBiometrics, otp: "" },
    '<Demo/><CustOpts><Param name="ValidationKey" value=""/></CustOpts>',
  ),
};

export const BIOMETRIC_DEVICES = {
  "mantra-l0": { name: "Mantra L0", level: "L0" as SecurityLevel, ...mantraFingerprint },
  "mantra-l1": { name: "Mantra L1", level: "L1" as SecurityLevel, ...mantraFingerprint },
  "morpho-l0": {
    name: "Morpho L0",
    level: "L0" as SecurityLevel,
    infoPath: "/getDeviceInfo",
    capturePath: "/capture",
    schemes: defaultSchemes,
    buildPidOptions: pidOptionsBuilder(
      { ...inactiveBiometrics, iType: "0", pType: "0", indicatorforUID: "0", otp: "" },
      '<Demo/><CustOpts><Param name="" value=""/></CustOpts>',
    ),
  },
  "morpho-l1": {
    name: "Morpho L1",
    level: "L1" as SecurityLevel,
    ...defaultPaths,
    schemes: defaultSchemes,
    buildPidOptions: pidOptionsBuilder(l1Attributes),
  },
  "startek-l0": { name: "Startek L0", level: "L0" as SecurityLevel, ...startekFingerprint },
  "startek-l1": { name: "Startek L1", level: "L1" as SecurityLevel, ...startekFingerprint },
  tatvik: {
    name: "Tatvik",
    level: "L0" as SecurityLevel,
    ...defaultPaths,
    schemes: defaultSchemes,
    buildPidOptions: pidOptionsBuilder(inactiveBiometrics, demoAndCustomOptions),
  },
  secugen: {
    name: "SecuGen",
    level: "L0" as SecurityLevel,
    ...defaultPaths,
    schemes: defaultSchemes,
    buildPidOptions: pidOptionsBuilder(inactiveBiometrics, demoAndCustomOptions),
  },
  aratek: {
    name: "Aratek",
    level: "L0" as SecurityLevel,
    ...defaultPaths,
    schemes: defaultSchemes,
    buildPidOptions: pidOptionsBuilder({}, demoCustomAndBios),
  },
  precision: {
    name: "Precision",
    level: "L1" as SecurityLevel,
    ...defaultPaths,
    schemes: defaultSchemes,
    buildPidOptions: pidOptionsBuilder(l1Attributes, demoAndCustomOptions),
  },
  next: {
    name: "Next",
    level: "L1" as SecurityLevel,
    ...defaultPaths,
    schemes: defaultSchemes,
    buildPidOptions: pidOptionsBuilder(l1Attributes, demoAndCustomOptions),
  },
  visiontech: {
    name: "Visiontech",
    level: "L1" as SecurityLevel,
    ...defaultPaths,
    schemes: defaultSchemes,
    buildPidOptions: pidOptionsBuilder({ format: "1", posh: "" }, demoCustomAndBios),
  },
  "mantra-iris": {
    name: "Mantra iris",
    level: "L0" as SecurityLevel,
    ...defaultPaths,
    schemes: defaultSchemes,
    buildPidOptions: pidOptionsBuilder(
      { ...inactiveBiometrics, fCount: "0", iCount: "1", pgCount: "2", pTimeout: "20000" },
      '<CustOpts><Param name="mantrakey" value=""/></CustOpts>',
    ),
  },
} as const;

export type BiometricDeviceId = keyof typeof BIOMETRIC_DEVICES;

const serviceNames: ReadonlyArray<readonly [BiometricDeviceId, RegExp]> = [
  ["mantra-iris", /mantra.*iris/],
  ["mantra-l1", /\bmfs110\b|mantra[\s._-]*l1\b/],
  ["mantra-l0", /mantra authentication vendor device manager|mantra[\s_-]+l0\b/],
  ["morpho-l1", /idemia_l1_rdservice|(?:morpho|idemia)[\s_-]+l1\b/],
  ["morpho-l0", /morpho/],
  ["startek-l1", /startek[\s._-]*l1\b/],
  ["startek-l0", /startek/],
  ["tatvik", /tatvik|tmf20/],
  ["secugen", /secugen/],
  ["aratek", /aratek|integra/],
  ["precision", /precision/],
  ["next", /\bnext\b/],
  // Legacy Startek L1 advertises this banner without a model name.
  ["startek-l1", /rd service for l1 provided by access computech/],
  ["visiontech", /visionte(?:ch|k)|vtk\.l1/],
];

export function matchBiometricDevice(info: string): BiometricDeviceId | undefined {
  const service = info.toLowerCase();
  return serviceNames.find(([, pattern]) => pattern.test(service))?.[0];
}
