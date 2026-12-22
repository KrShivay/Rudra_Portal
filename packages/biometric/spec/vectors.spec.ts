import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import {
  BIOMETRIC_DEVICES,
  inspectPidDataXml,
  parseDeviceInfoXml,
  parsePidDataXml,
  parseRdServiceXml,
  type BiometricDeviceId,
} from "../src/core";

type PidVectors = {
  rdServiceInfo: Array<{
    id: string;
    xml: string;
    expectedStatus: string | null;
    expectedDeviceId: BiometricDeviceId | null;
  }>;
  deviceInfo: Array<{
    id: string;
    xml: string;
    valid: boolean;
    expected?: {
      dpId: string;
      rdsId: string;
      rdsVer: string | null;
      mi: string;
      mc: string | null;
      dc: string;
    };
  }>;
  pidData: Array<{
    id: string;
    deviceId: BiometricDeviceId;
    minQuality: number;
    xml: string;
    outcome: "SUCCESS" | "POOR_QUALITY" | "CAPTURE_TIMEOUT" | "RD_NOT_READY" | "CAPTURE_FAILED";
    expectedQScore?: number;
    expectedErrCode?: string;
    expectedErrInfo?: string | null;
    expected?: {
      qScore: number | null;
      nmPoints: number | null;
      fCount: number | null;
      dpId: string;
      rdsId: string;
      mi: string;
      dc: string;
      hasSkey: boolean;
      hasHmac: boolean;
      hasData: boolean;
    };
  }>;
};

const vectors = JSON.parse(
  readFileSync(resolve(import.meta.dirname, "../vectors/pid-vectors.json"), "utf8"),
) as PidVectors;

describe("shared PID vectors", () => {
  it.each(vectors.rdServiceInfo)("parses RDService vector: $id", (vec) => {
    const parsed = parseRdServiceXml(vec.xml);
    if (vec.expectedStatus === null) {
      expect(parsed).toBeUndefined();
    } else {
      expect(parsed?.status).toBe(vec.expectedStatus);
      expect(parsed?.deviceId ?? null).toBe(vec.expectedDeviceId);
    }
  });

  it.each(vectors.deviceInfo)("parses DeviceInfo vector: $id", (vec) => {
    const parsed = parseDeviceInfoXml(vec.xml);
    if (!vec.valid) {
      expect(parsed).toBeUndefined();
    } else {
      expect(parsed).toEqual(vec.expected);
    }
  });

  it.each(vectors.pidData)("parses PidData vector: $id", (vec) => {
    const detected = {
      id: vec.deviceId,
      name: BIOMETRIC_DEVICES[vec.deviceId].name,
      port: 11100,
    };
    const result = parsePidDataXml(vec.xml, detected, vec.minQuality);
    if (vec.outcome === "SUCCESS") {
      expect(result.ok).toBe(true);
      if (result.ok && vec.expected) {
        expect(result.qScore).toBe(vec.expected.qScore);
        expect(result.device).toMatchObject({
          dpId: vec.expected.dpId,
          rdsId: vec.expected.rdsId,
          mi: vec.expected.mi,
          dc: vec.expected.dc,
        });
        const inspected = inspectPidDataXml(vec.xml);
        expect(inspected).toMatchObject({
          qScore: vec.expected.qScore,
          nmPoints: vec.expected.nmPoints,
          fCount: vec.expected.fCount,
          hasSkey: vec.expected.hasSkey,
          hasHmac: vec.expected.hasHmac,
          hasData: vec.expected.hasData,
        });
      }
    } else {
      expect(result.ok).toBe(false);
      if (!result.ok) {
        expect(result.code).toBe(vec.outcome);
        if (result.code === "POOR_QUALITY" && vec.expectedQScore !== undefined) {
          expect(result.qScore).toBe(vec.expectedQScore);
        }
        if (result.code === "CAPTURE_FAILED") {
          if (vec.expectedErrCode !== undefined) {
            expect(result.errCode).toBe(vec.expectedErrCode);
          }
          if (vec.expectedErrInfo !== undefined) {
            expect(result.errInfo ?? null).toBe(vec.expectedErrInfo);
          }
        }
      }
    }
  });
});
