import { describe, expect, it } from "vitest";
import { clientMetricLabel, parseClientHeader } from "@rd/server-kit/client-header";

describe("client-header", () => {
  it.each([
    ["portal-web/dmt@2026.11.26-1", "portal-web/dmt"],
    ["admin-web@1.2.3+build4", "admin-web"],
    ["kyc-web@0.1.0_rc1", "kyc-web"],
    ["onboarding-sdk-android@1.4.0", "onboarding-sdk-android"],
  ])("accepts valid X-Client %s and extracts versionless metric label %s", (header, label) => {
    expect(parseClientHeader(header)).toBe(header);
    expect(clientMetricLabel(header)).toBe(label);
  });

  it.each([
    undefined,
    "",
    "portal-web",
    "portal-web@",
    "@1.0.0",
    "Portal-Web@1.0.0",
    "portal-web/dmt/extra@1.0.0",
    "portal-web@1.0.0 with-space",
    `${"a".repeat(32)}/${"b".repeat(32)}@${"1".repeat(40)}`,
    ["portal-web@1.0.0"],
  ])("treats missing or invalid X-Client (%j) as absent / unknown", (header) => {
    expect(parseClientHeader(header)).toBeUndefined();
    expect(clientMetricLabel(header)).toBe("unknown");
  });
});
