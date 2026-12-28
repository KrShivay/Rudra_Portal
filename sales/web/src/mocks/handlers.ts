import { http, HttpResponse } from "msw";
import type { SalesMeApiResponse } from "../api/generated-api";

export const employee: SalesMeApiResponse = {
  employeeId: "00000000-0000-4000-8000-000000000001",
  name: "Demo",
  levelLabel: "L1",
  employeeCode: "DEMO",
  maskedMobile: "******0000",
  permissions: ["sales.team.read"],
};
export function createMocks(origin: string) {
  let signedIn = false,
    answer = "",
    left = 0;
  const auth = origin + "/sales/auth/v1";
  const fail = (code: string, status = 422) => HttpResponse.json({ code }, { status });
  return {
    handlers: [
      http.get(origin + "/sales/me/v1/", () =>
        signedIn
          ? HttpResponse.json(employee)
          : HttpResponse.json(
              { code: "SESSION_EXPIRED", reason: "SALES_COOKIE_MISSING" },
              { status: 401 },
            ),
      ),
      http.get(auth + "/captcha", () => {
        answer = String(Math.floor(1000 + Math.random() * 9000));
        const svg =
          '<svg xmlns="http://www.w3.org/2000/svg" width="132" height="52"><rect width="100%" height="100%" fill="white"/><text x="14" y="36" font-size="30" letter-spacing="8">' +
          answer +
          "</text></svg>";
        return HttpResponse.json({
          id: crypto.randomUUID(),
          image: "data:image/svg+xml," + encodeURIComponent(svg),
          length: 4,
          expiresIn: 120,
        });
      }),
      http.post(auth + "/login", async ({ request }) => {
        const body = (await request.json()) as { captcha: { answer: string } };
        if (body.captcha.answer !== answer) return fail("CAPTCHA_INVALID");
        left = 2;
        return HttpResponse.json({
          challengeId: crypto.randomUUID(),
          maskedMobile: employee.maskedMobile,
          expiresIn: 120,
          resendIn: 30,
          sendsLeft: left,
        });
      }),
      http.post(auth + "/challenge/:id/otp/resend", () => {
        if (!left) return fail("OTP_LIMIT_REACHED", 429);
        left--;
        return HttpResponse.json({ expiresIn: 120, resendIn: left ? 30 : null, sendsLeft: left });
      }),
      http.post(auth + "/challenge/:id/otp/verify", async ({ request }) => {
        const body = (await request.json()) as { code: string };
        if (body.code !== "123456") return fail("OTP_INVALID");
        signedIn = true;
        return HttpResponse.json({ status: "ok" });
      }),
      http.post(auth + "/logout", () => {
        signedIn = false;
        return HttpResponse.json({ status: "ok" });
      }),
    ],
  };
}
