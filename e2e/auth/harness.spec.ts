import { test, expect } from "../support/fixtures";
import { geoHeaders } from "../support/geo";
import { apiUrl, baseUrl, fixtures, readCaptcha } from "../support/helpers";

test("real BFF is ready and the ready fixture passes the password step", async ({ request }) => {
  if (process.env.E2E_TARGET !== "test-server")
    expect(process.env.E2E_FIXTURES_PROVISIONED).toBe("true");
  expect((await request.get(`${apiUrl()}/readyz`)).ok()).toBeTruthy();
  const challenge = await request.get(`${apiUrl()}/portal/auth/v1/captcha`);
  expect(challenge.ok()).toBeTruthy();
  const captcha = await challenge.json();
  const response = await request.post(`${apiUrl()}/portal/auth/v1/login`, {
    headers: geoHeaders({
      Origin: baseUrl(),
      "X-Requested-With": "portal",
    }),
    data: {
      mobile: fixtures.ready,
      password: process.env.TEST_FIXTURE_PASSWORD,
      captcha: { id: captcha.id, answer: await readCaptcha(captcha.id) },
    },
  });
  // Every agent still owes a second factor after the password.
  expect(response.status()).toBe(403);
  expect((await response.json()).code).toBe("TWO_FACTOR_REQUIRED");
  expect(response.headers()["set-cookie"]).toMatch(/(?:__Host-sid|sid)=/);
});
