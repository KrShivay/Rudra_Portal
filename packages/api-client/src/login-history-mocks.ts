import { http, HttpResponse } from "msw";
import type {
  ListActiveSessionsApiResponse,
  ListLoginHistoryApiResponse,
  RevokeSessionsApiArg,
} from "./generated-api";

export function loginHistoryHandlers(
  url: (path: string) => string,
  authorize: () => Response | null,
  verifyTpin: (value?: string) => Response | null,
  invalid: () => Response,
  signOut: () => void,
) {
  const active: ListActiveSessionsApiResponse["items"] = [
    {
      device: "Chrome · Android",
      current: true,
      createdAt: "2026-11-21T05:00:00Z",
      lastSeen: "2026-11-21T05:20:00Z",
    },
    {
      device: "Safari · macOS",
      current: false,
      createdAt: "2026-11-21T04:50:00Z",
      lastSeen: "2026-11-21T05:19:00Z",
    },
  ];
  const activity: ListLoginHistoryApiResponse["items"] = [
    {
      id: "2e14a097-190a-40c0-8a06-1074cb37c391",
      at: active[0]!.createdAt,
      device: active[0]!.device,
      ipMasked: "192.0.×.×",
      result: "success",
      current: true,
    },
    {
      id: "3ad03c91-46c1-436c-83ab-820256eb65a1",
      at: "2026-11-21T04:59:00Z",
      device: active[0]!.device,
      ipMasked: "192.0.×.×",
      result: "two_factor_failed",
      current: false,
    },
    {
      id: "8316f55b-0fd5-4277-8468-72a76ea4351d",
      at: "2026-11-21T04:52:00Z",
      device: active[1]!.device,
      ipMasked: "2001:db8:…",
      result: "wrong_password",
      current: false,
    },
  ];
  return [
    http.get(
      url("/portal/auth/v1/me/login-history"),
      () => authorize() ?? HttpResponse.json({ items: activity }),
    ),
    http.get(
      url("/portal/auth/v1/me/sessions"),
      () => authorize() ?? HttpResponse.json({ items: active }),
    ),
    http.post(url("/portal/auth/v1/me/sessions/revoke"), async ({ request }) => {
      const denial = authorize();
      if (denial) return denial;
      const { scope, tpin } = (await request.json()) as RevokeSessionsApiArg["body"];
      if (scope !== "others" && scope !== "all") return invalid();
      const rejected = verifyTpin(tpin);
      if (rejected) return rejected;
      const revoked = active.splice(scope === "all" ? 0 : 1).length;
      activity.unshift({
        id: crypto.randomUUID(),
        at: new Date().toISOString(),
        device: "Chrome · Android",
        ipMasked: "192.0.×.×",
        result: scope === "all" ? "all_sessions_revoked" : "other_sessions_revoked",
        current: false,
      });
      if (scope === "all") signOut();
      return HttpResponse.json({ revoked });
    }),
  ];
}
