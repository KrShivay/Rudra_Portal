import { http, HttpResponse } from "msw";
import type { ListDownloadsApiResponse } from "./generated-api";

const pdf = "%PDF-1.4\n%%EOF\n";
const groups: ListDownloadsApiResponse["groups"] = [
  {
    category: "Forms",
    items: [
      {
        id: "10000000-0000-4000-8000-000000000001",
        title: "Bank deposit form",
        service: null,
        description: "Blank form for recording a bank deposit.",
        contentType: "application/pdf",
        size: pdf.length,
      },
    ],
  },
  {
    category: "Service guides",
    items: [
      {
        id: "10000000-0000-4000-8000-000000000002",
        title: "Recharge guide",
        service: "recharge",
        description: "How to complete a mobile recharge.",
        contentType: "application/pdf",
        size: pdf.length,
      },
    ],
  },
];

export function downloadHandlers(
  url: (path: string) => string,
  authorize: () => Response | null,
  notFound: () => Response,
  entitlements: readonly string[],
  empty: boolean,
) {
  const available = empty
    ? []
    : groups
        .map(({ category, items }) => ({
          category,
          items: items.filter(({ service }) => service === null || entitlements.includes(service)),
        }))
        .filter(({ items }) => items.length);
  return [
    http.get(
      url("/portal/downloads/v1"),
      () => authorize() ?? HttpResponse.json({ groups: available }),
    ),
    http.post(url("/portal/downloads/v1/:id/file"), ({ params }) => {
      const denied = authorize();
      if (denied) return denied;
      if (!available.some(({ items }) => items.some(({ id }) => id === params.id)))
        return notFound();
      return new HttpResponse(pdf, {
        headers: {
          "Content-Type": "application/pdf",
          "Content-Disposition": 'attachment; filename="download.pdf"',
          "X-Content-Type-Options": "nosniff",
          "Cache-Control": "no-store",
        },
      });
    }),
  ];
}
