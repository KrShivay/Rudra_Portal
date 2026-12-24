import { describe, expect, it, vi } from "vitest";
import { ApplicationError } from "../src/platform/errors.js";
import { maskEmail, maskMobile, queueTempPasswordOutbox } from "../src/platform/outbox.js";
import { createSealer } from "../src/platform/sealed.js";
import { testConfig } from "./helpers.js";

describe("admin outbox temporary password queueing", () => {
  it("masks email and mobile destinations without exposing full values", () => {
    expect(maskEmail("alice@example.com")).toBe("a***@example.com");
    expect(maskMobile("9876543210")).toBe("******3210");
  });

  it("refuses with 422 CONTACT_REQUIRED when both email and mobile are missing", async () => {
    const tx = { insert: vi.fn() };
    const sealer = createSealer(testConfig());
    await expect(
      queueTempPasswordOutbox(tx as never, sealer, {
        recipientType: "agent",
        recipientId: "58b0f132-2a16-4d1f-9a4c-cd8007cd2623",
        temporaryPassword: "Fictional-temp-password-123",
        expiresAt: new Date(Date.now() + 3600_000),
        email: null,
        mobile: "",
      }),
    ).rejects.toMatchObject({
      status: 422,
      code: "CONTACT_REQUIRED",
      reason: "STAFF_TEMP_PASSWORD_CONTACT_REQUIRED",
    } satisfies Partial<ApplicationError>);
    expect(tx.insert).not.toHaveBeenCalled();
  });
});
