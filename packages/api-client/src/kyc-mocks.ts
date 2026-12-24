import { http, HttpResponse } from "msw";
import type {
  GetAgentKycApiResponse,
  GetAgentKycRecordApiResponse,
  ListPartnerKycApiResponse,
  SubmitAgentKycBiometricApiArg,
  VerifyAgentKycOtpApiResponse,
} from "./generated-api";

type Status = GetAgentKycApiResponse["status"];
type Session = NonNullable<GetAgentKycApiResponse["session"]>;
export type KycMockStatus = Status;

const partner = { code: "fictional-bank", name: "Fictional Bank" };
const rejection = {
  code: "KYC_DOCUMENT_MISMATCH",
  message: "The name on the Aadhaar does not match",
};
const partners: ListPartnerKycApiResponse["items"] = [
  {
    id: "20000000-0000-4000-8000-000000000001",
    name: "Asha Fictional",
    mobileMasked: "XXXXXX1001",
    status: "not_started",
    reason: null,
    updatedAt: "2026-11-20T10:00:00Z",
  },
  {
    id: "20000000-0000-4000-8000-000000000002",
    name: "Chitra Demo",
    mobileMasked: "XXXXXX1003",
    status: "rejected",
    reason: { code: "KYC_REJECTED", message: "The Aadhaar photo is unclear" },
    updatedAt: "2026-11-19T10:00:00Z",
  },
];

const pdfBytes = new TextEncoder().encode("%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF\n");
// 1x1 PNG.
const pngBytes = Uint8Array.from(
  atob(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==",
  ),
  (char) => char.charCodeAt(0),
);
const documentFiles = new Map<string, [Uint8Array, string]>([
  ["dmockaadhaarfront000001", [pngBytes, "image/png"]],
  ["dmockpancard0000000002", [pdfBytes, "application/pdf"]],
  ["dmockshopnight00000003", [pngBytes, "image/png"]],
]);
const record: GetAgentKycRecordApiResponse = {
  captured: [
    {
      key: "personal",
      title: "Personal details",
      fields: [
        { key: "name", label: "Full name", value: "Asha Fictional", masked: false },
        { key: "mobile", label: "Mobile", value: "XXXXXX3210", masked: true },
      ],
    },
    {
      key: "aadhaar",
      title: "Aadhaar",
      fields: [{ key: "number", label: "Aadhaar number", value: "XXXXXXXX0124", masked: true }],
    },
  ],
  documents: [
    {
      documentId: "dmockaadhaarfront000001",
      type: "aadhaar_front",
      label: "Aadhaar card (front)",
      contentType: "image/png",
      sizeBytes: pngBytes.length,
      uploadedAt: "2026-01-10T09:30:00Z",
      status: "accepted",
      reason: null,
    },
    {
      documentId: "dmockpancard0000000002",
      type: "pan_card",
      label: "PAN card",
      contentType: "application/pdf",
      sizeBytes: pdfBytes.length,
      uploadedAt: "2026-01-10T09:31:00Z",
      status: "rejected",
      reason: "The PAN number is not readable",
    },
    // A type the portal has never seen: it must still render.
    {
      documentId: "dmockshopnight00000003",
      type: "shop_photo_night",
      label: "Shop photo (night)",
      contentType: "image/png",
      sizeBytes: pngBytes.length,
      uploadedAt: "2026-01-10T09:35:00Z",
      status: "pending",
      reason: null,
    },
  ],
};
const documentResponse = (documentId: unknown) => {
  const file = documentFiles.get(String(documentId));
  return file
    ? new HttpResponse(file[0], {
        headers: { "Content-Type": file[1], "Cache-Control": "no-store" },
      })
    : null;
};

// Mirrors the Core simulator: OTP 123456, test Aadhaar numbers, three sends, three wrong OTPs.
export function kycHandlers(
  url: (path: string) => string,
  authorize: () => Response | null,
  problem: (status: number, error: string) => Response,
  initial: Status = "verified",
) {
  let status: Status = initial;
  let session: Session | null = null;
  let wrong = 0;
  const snapshot = (): GetAgentKycApiResponse => {
    const done = status === "verified" || status === "rekyc_due";
    const due = status === "rekyc_due" ? "2026-11-20T09:00:00Z" : "2027-11-21T09:00:00Z";
    const reason = status === "rejected" ? rejection : null;
    return {
      status: session && !done ? "in_progress" : status,
      verifiedAt: done ? "2026-11-21T09:00:00Z" : null,
      rekycDueAt: done ? due : null,
      reason,
      partners:
        status === "not_started"
          ? []
          : [{ ...partner, status, rekycDueAt: done ? due : null, reason }],
      session,
    };
  };
  const open = (sendsLeft: number): Session => ({
    sessionRef: "30000000-0000-4000-8000-000000000001",
    step: "otp",
    mode: status === "rekyc_due" ? "rekyc" : "initial",
    aadhaarMasked: session?.aadhaarMasked ?? "XXXXXXXX0124",
    expiresAt: new Date(Date.now() + 10 * 60_000).toISOString(),
    resendAvailableAt: null,
    sendsLeft,
  });
  const find = (ref: unknown) => (session && ref === session.sessionRef ? session : null);

  return [
    http.get(url("/portal/kyc/v1"), () => authorize() ?? HttpResponse.json(snapshot())),
    http.post(url("/portal/kyc/v1/otp"), async ({ request }) => {
      const denied = authorize();
      if (denied) return denied;
      const { aadhaar } = (await request.json()) as { aadhaar: string };
      if (status === "verified") return problem(409, "KYC_ALREADY_VERIFIED");
      if (aadhaar === "234567890009") return problem(422, "KYC_AADHAAR_INVALID");
      if (aadhaar === "234567890013") return problem(503, "SERVICE_UNAVAILABLE");
      wrong = 0;
      session = { ...open(2), aadhaarMasked: `XXXXXXXX${aadhaar.slice(-4)}` };
      return HttpResponse.json(session);
    }),
    http.post(url("/portal/kyc/v1/otp/resend"), async ({ request }) => {
      const denied = authorize();
      if (denied) return denied;
      const body = (await request.json()) as { sessionRef: string };
      const current = find(body.sessionRef);
      if (!current) return problem(404, "KYC_SESSION_NOT_FOUND");
      if (current.sendsLeft === 0) return problem(429, "KYC_OTP_LIMIT");
      wrong = 0;
      session = { ...open(current.sendsLeft - 1), aadhaarMasked: current.aadhaarMasked };
      return HttpResponse.json(session);
    }),
    http.post(url("/portal/kyc/v1/otp/verify"), async ({ request }) => {
      const denied = authorize();
      if (denied) return denied;
      const body = (await request.json()) as { sessionRef: string; otp: string };
      const current = find(body.sessionRef);
      if (!current) return problem(404, "KYC_SESSION_NOT_FOUND");
      if (wrong >= 3) return problem(429, "KYC_OTP_LIMIT");
      if (body.otp !== "123456") {
        wrong += 1;
        return problem(422, "KYC_OTP_INVALID");
      }
      session = { ...current, step: "biometric", resendAvailableAt: null };
      return HttpResponse.json(session satisfies VerifyAgentKycOtpApiResponse);
    }),
    http.post(url("/portal/kyc/v1/biometric"), async ({ request }) => {
      const denied = authorize();
      if (denied) return denied;
      const body = (await request.json()) as SubmitAgentKycBiometricApiArg["body"];
      if (!find(body.sessionRef)) return problem(404, "KYC_SESSION_NOT_FOUND");
      if (session?.step !== "biometric") return problem(409, "KYC_SESSION_STATE");
      if (body.deviceInfo.dc.startsWith("UNREG")) return problem(422, "KYC_DEVICE_NOT_REGISTERED");
      const score = /qScore=["']?(\d+)/.exec(body.pidData)?.[1];
      if (Number(score) < 40) return problem(422, "KYC_BIOMETRIC_MISMATCH");
      status = "verified";
      session = null;
      return HttpResponse.json(snapshot());
    }),
    http.get(url("/portal/kyc/v1/record"), () => authorize() ?? HttpResponse.json(record)),
    http.get(
      url("/portal/kyc/v1/documents/:documentId"),
      ({ params }) =>
        authorize() ??
        documentResponse(params.documentId) ??
        problem(404, "KYC_DOCUMENT_NOT_FOUND"),
    ),
    http.get(
      url("/portal/kyc/v1/partners/:id/record"),
      ({ params }) =>
        authorize() ??
        (partners.some((item) => item.id === params.id)
          ? HttpResponse.json(record)
          : problem(403, "KYC_PARTNER_NOT_ALLOWED")),
    ),
    http.get(
      url("/portal/kyc/v1/partners/:id/documents/:documentId"),
      ({ params }) =>
        authorize() ??
        (partners.some((item) => item.id === params.id)
          ? (documentResponse(params.documentId) ?? problem(404, "KYC_DOCUMENT_NOT_FOUND"))
          : problem(403, "KYC_PARTNER_NOT_ALLOWED")),
    ),
    http.get(
      url("/portal/kyc/v1/partners"),
      () => authorize() ?? HttpResponse.json({ items: partners, nextCursor: null }),
    ),
  ];
}
