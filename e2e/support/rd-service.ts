import type { Page } from "@playwright/test";
import { baseUrl } from "./helpers";

export type Capture = { qScore: number; dc: string };
export const goodCapture: Capture = { qScore: 80, dc: "fictional-device" };

const pid = ({ qScore, dc }: Capture) =>
  [
    "<PidData>",
    `<Resp errCode="0" qScore="${qScore}"/>`,
    `<DeviceInfo dpId="fictional-provider" rdsId="fictional-rd" mi="fictional-model" dc="${dc}"/>`,
    "<Data>fictional-pid-data</Data>",
    "</PidData>",
  ].join("");

// Fake local RD service on port 11100; `next.capture` is what the next CAPTURE call returns.
export async function mockRdService(page: Page) {
  const next = { capture: goodCapture };
  await page.route(/^http:\/\/127\.0\.0\.1:111\d{2}\//, async (route) => {
    const request = route.request();
    if (new URL(request.url()).port !== "11100") return route.abort();
    const headers = {
      "Access-Control-Allow-Origin": new URL(baseUrl()).origin,
      "Access-Control-Allow-Methods": "RDSERVICE, CAPTURE, OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type",
      "Access-Control-Allow-Private-Network": "true",
    };
    switch (request.method()) {
      case "OPTIONS":
        return route.fulfill({ status: 204, headers });
      case "RDSERVICE":
        return route.fulfill({
          contentType: "application/xml",
          headers,
          body: '<RDService status="READY" info="Fictional Morpho fingerprint scanner"/>',
        });
      case "CAPTURE":
        return route.fulfill({
          contentType: "application/xml",
          headers,
          body: pid(next.capture),
        });
      default:
        return route.abort();
    }
  });
  return next;
}
