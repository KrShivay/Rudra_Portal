import { expect, it } from "vitest";
import { earlierPaymentsPath, isEarlierPaymentsView, serviceAccess } from "../src/service-access";
import { describeApiError } from "../src/errors";
import { platformMessages } from "../src/i18n";

const held = [{ serviceCode: "recharge", enabled: true }];
const recharge = { code: "recharge", entitlement: "recharge" };
const tile = (code: string, available = true) => ({ code, available });

it("offers a held service and drops one without entitlement or tile", () => {
  expect(serviceAccess(recharge, held, [tile("recharge")])).toBe("on");
  expect(serviceAccess(recharge, held)).toBe("on");
  expect(serviceAccess(recharge, held, [tile("bbps")])).toBe("off");
  expect(serviceAccess(recharge, held, [tile("recharge", false)])).toBe("off");
  expect(serviceAccess(recharge, [{ serviceCode: "recharge", enabled: false }])).toBe("off");
  expect(serviceAccess({ code: "credit" }, [])).toBe("on");
});

it("offers Registration only for DMT and AePS, and not when off for everyone", () => {
  for (const code of ["bc", "aeps"]) {
    const service = { code, entitlement: code };
    expect(serviceAccess(service, [], [tile(code, false)])).toBe("register");
    expect(serviceAccess(service, [], [tile("recharge")])).toBe("off");
  }
  expect(serviceAccess({ code: "devices", entitlement: "aeps" }, [])).toBe("off");
});

it("keeps only the views of earlier payments open", () => {
  const open = (path: string) => {
    const [pathname = "", search = ""] = path.split("?");
    return isEarlierPaymentsView(pathname, new URLSearchParams(search));
  };
  for (const path of ["/pg", "/cms", "/insurance", "/upi", "/bbps", "/network", "/devices"]) {
    expect(open(earlierPaymentsPath(path)!)).toBe(true);
    expect(open(path)).toBe(false);
  }
  expect(open("/pg/return?id=1")).toBe(true);
  expect(open("/pg?tab=reports")).toBe(true);
  expect(earlierPaymentsPath("/recharge")).toBeUndefined();
});

it.each([
  ["en", "This service is not available. Contact support."],
  ["hi", "यह सेवा उपलब्ध नहीं है। सहायता टीम से संपर्क करें।"],
] as const)("describes SERVICE_NOT_ENABLED with the shared %s message", async (language, text) => {
  await platformMessages.load();
  const error = { status: 403, data: { code: "SERVICE_NOT_ENABLED", detail: "server text" } };
  expect(describeApiError(error, language).message).toBe(text);
});
