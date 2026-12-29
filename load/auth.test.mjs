import assert from "node:assert/strict";
import test from "node:test";
import { buildMoneyRequest, geoHeader, loginBody, writeHeaders } from "./auth.mjs";

const captchaId = "00000000-0000-4000-8000-000000000001";

test("loginBody accepts a 5-digit image captcha answer and rejects invalid shapes", () => {
  assert.deepEqual(loginBody("9999100001", "Fictional-load-only!42", captchaId, "01234"), {
    mobile: "9999100001",
    password: "Fictional-load-only!42",
    captcha: { id: captchaId, answer: "01234" },
  });
  assert.throws(() => loginBody("9999100001", "pw", "", "01234"), /captcha challenge id/);
  assert.throws(() => loginBody("9999100001", "pw", captchaId, "1 + 2"), /5 digits/);
  assert.throws(() => loginBody("9999100001", "pw", captchaId, "1234"), /5 digits/);
  assert.throws(() => loginBody("9999100001", "pw", captchaId, undefined), /5 digits/);
});

test("geoHeader and writeHeaders attach a fresh precise non-mock X-Geo header", () => {
  const fixedNow = 1798500000123;
  assert.equal(geoHeader(fixedNow), "12.9716,77.5946,10,1798500000123,precise,real");
  assert.deepEqual(writeHeaders("https://portal.v2.localhost:8443", fixedNow), {
    Origin: "https://portal.v2.localhost:8443",
    "X-Requested-With": "portal",
    "Content-Type": "application/json",
    "X-Geo": "12.9716,77.5946,10,1798500000123,precise,real",
  });
});

test("buildMoneyRequest requires a fresh 6-digit TPIN and preserves idempotency key on retry", () => {
  const payment = { amount: 19900, details: { kind: "prepaid" } };
  const key = "11111111-1111-4111-8111-111111111111";
  const first = buildMoneyRequest("recharge", payment, "135790", key);
  const retry = buildMoneyRequest("recharge", payment, "135790", key);
  assert.deepEqual(first, {
    key,
    body: { service: "recharge", amount: 19900, details: { kind: "prepaid" }, tpin: "135790" },
  });
  assert.equal(retry.key, first.key);
  assert.equal(retry.body.tpin, "135790");
  assert.throws(() => buildMoneyRequest("recharge", payment, "135790", ""), /Idempotency key/);
  assert.throws(() => buildMoneyRequest("recharge", payment, "1234", key), /6 digits/);
});
