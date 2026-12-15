import { describe, expect, it, vi } from "vitest";
import {
  defaultHostedProviders,
  resolveHostedProviders,
} from "../src/platform/hosted-providers.js";

describe("hosted-providers registry", () => {
  it("applies fixture origin outside production and empty HTTPS-only in production", () => {
    expect(defaultHostedProviders("local")).toEqual({
      aadhaarWallet: {
        allowedOrigins: ["https://onboarding.example"],
        openInBrowser: false,
        returnPath: "/onboarding/return/wallet",
      },
      esign: {
        allowedOrigins: ["https://onboarding.example"],
        openInBrowser: false,
        returnPath: "/onboarding/return/esign",
      },
      pg: {
        allowedOrigins: [],
        openInBrowser: false,
        returnPath: "/pg/return",
      },
    });
    expect(defaultHostedProviders("test")).toEqual(defaultHostedProviders("local"));
    expect(defaultHostedProviders("production")).toEqual({
      aadhaarWallet: {
        allowedOrigins: [],
        openInBrowser: false,
        returnPath: "/onboarding/return/wallet",
      },
      esign: {
        allowedOrigins: [],
        openInBrowser: false,
        returnPath: "/onboarding/return/esign",
      },
      pg: {
        allowedOrigins: [],
        openInBrowser: false,
        returnPath: "/pg/return",
      },
    });
  });

  it("parses HOSTED_PROVIDERS JSON overrides and preserves defaults for omitted fields", () => {
    const { providers, warnings } = resolveHostedProviders({
      DEPLOY_ENV: "local",
      HOSTED_PROVIDERS: JSON.stringify({
        aadhaarWallet: {
          allowedOrigins: [
            "https://wallet.partner.example",
            "https://wallet2.partner.example:8443",
          ],
          openInBrowser: true,
        },
        esign: {
          returnPath: "/custom/esign/return",
        },
        pg: {
          allowedOrigins: ["https://pg.partner.example"],
          returnPath: "/custom/pg/return",
        },
      }),
    });
    expect(warnings).toEqual([]);
    expect(providers).toEqual({
      aadhaarWallet: {
        allowedOrigins: ["https://wallet.partner.example", "https://wallet2.partner.example:8443"],
        openInBrowser: true,
        returnPath: "/onboarding/return/wallet",
      },
      esign: {
        allowedOrigins: ["https://onboarding.example"],
        openInBrowser: false,
        returnPath: "/custom/esign/return",
      },
      pg: {
        allowedOrigins: ["https://pg.partner.example"],
        openInBrowser: false,
        returnPath: "/custom/pg/return",
      },
    });
  });

  it("requires non-empty allowedOrigins for all providers in production", () => {
    expect(() => resolveHostedProviders({ DEPLOY_ENV: "production" })).toThrow("HOSTED_PROVIDERS");
    for (const empty of ["aadhaarWallet", "esign", "pg"] as const) {
      const config = {
        aadhaarWallet: { allowedOrigins: ["https://wallet.partner.example"] },
        esign: { allowedOrigins: ["https://esign.partner.example"] },
        pg: { allowedOrigins: ["https://pg.partner.example"] },
      };
      config[empty].allowedOrigins = [];
      expect(() =>
        resolveHostedProviders({
          DEPLOY_ENV: "production",
          HOSTED_PROVIDERS: JSON.stringify(config),
        }),
      ).toThrow("HOSTED_PROVIDERS");
    }
  });

  it("rejects malformed HOSTED_PROVIDERS JSON, unknown keys, non-HTTPS origins and invalid return paths", () => {
    for (const raw of [
      "{not-json",
      JSON.stringify({ unknownProvider: {} }),
      JSON.stringify({ esign: { extraField: true } }),
      JSON.stringify({ aadhaarWallet: { allowedOrigins: ["http://wallet.example"] } }),
      JSON.stringify({ esign: { allowedOrigins: ["https://sign.example/path"] } }),
      JSON.stringify({ pg: { allowedOrigins: ["https://user:pass@pg.example"] } }),
      JSON.stringify({ aadhaarWallet: { returnPath: "relative/path" } }),
      JSON.stringify({ aadhaarWallet: { returnPath: "//evil.example/return" } }),
      JSON.stringify({ esign: { returnPath: "/return?a=1" } }),
      JSON.stringify({ pg: { returnPath: "/return#frag" } }),
    ]) {
      expect(() => resolveHostedProviders({ DEPLOY_ENV: "local", HOSTED_PROVIDERS: raw })).toThrow(
        "HOSTED_PROVIDERS",
      );
    }
  });

  it("falls back to deprecated ONBOARDING_REDIRECT_ORIGINS and PG_REDIRECT_ORIGINS with warnings", () => {
    const warn = vi.fn();
    const { providers, warnings } = resolveHostedProviders(
      {
        DEPLOY_ENV: "local",
        ONBOARDING_REDIRECT_ORIGINS: "https://wallet.legacy.example, https://sign.legacy.example",
        PG_REDIRECT_ORIGINS: "http://127.0.0.1:3201, https://pg.legacy.example",
      },
      warn,
    );
    expect(warnings).toHaveLength(2);
    expect(warn).toHaveBeenCalledTimes(2);
    expect(warn).toHaveBeenCalledWith(expect.stringContaining("ONBOARDING_REDIRECT_ORIGINS"));
    expect(warn).toHaveBeenCalledWith(expect.stringContaining("PG_REDIRECT_ORIGINS"));
    expect(providers.aadhaarWallet.allowedOrigins).toEqual([
      "https://wallet.legacy.example",
      "https://sign.legacy.example",
    ]);
    expect(providers.esign.allowedOrigins).toEqual([
      "https://wallet.legacy.example",
      "https://sign.legacy.example",
    ]);
    expect(providers.pg.allowedOrigins).toEqual([
      "http://127.0.0.1:3201",
      "https://pg.legacy.example",
    ]);
  });

  it("gives HOSTED_PROVIDERS precedence over deprecated vars and enforces HTTPS for PG in production", () => {
    const warn = vi.fn();
    const { providers } = resolveHostedProviders(
      {
        DEPLOY_ENV: "production",
        HOSTED_PROVIDERS: JSON.stringify({
          aadhaarWallet: { allowedOrigins: ["https://new-wallet.example"] },
          pg: { allowedOrigins: ["https://new-pg.example"] },
        }),
        ONBOARDING_REDIRECT_ORIGINS: "https://old-wallet.example",
        PG_REDIRECT_ORIGINS: "https://old-pg.example",
      },
      warn,
    );
    expect(warn).toHaveBeenCalledTimes(2);
    expect(providers.aadhaarWallet.allowedOrigins).toEqual(["https://new-wallet.example"]);
    expect(providers.esign.allowedOrigins).toEqual(["https://old-wallet.example"]);
    expect(providers.pg.allowedOrigins).toEqual(["https://new-pg.example"]);

    expect(() =>
      resolveHostedProviders(
        {
          DEPLOY_ENV: "production",
          PG_REDIRECT_ORIGINS: "http://pg.insecure.example",
        },
        vi.fn(),
      ),
    ).toThrow("PG_REDIRECT_ORIGINS");
  });
});
