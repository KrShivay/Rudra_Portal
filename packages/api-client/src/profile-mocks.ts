import { http, HttpResponse } from "msw";
import type {
  GetIibfCertificateApiResponse,
  GetProfileDetailsApiResponse,
  GetProfileReferralsApiResponse,
  GetProfileTermsApiResponse,
} from "./generated-api";

type Problem = (status: number, error: string) => Response;
const offices = [
  { postOffice: "Connaught Place", district: "New Delhi", state: "Delhi" },
  { postOffice: "Parliament Street", district: "New Delhi", state: "Delhi" },
];
const fileTypes = ["image/png", "image/jpeg", "application/pdf"] as const;
const currentVersion = "2026-11";

export function profileHandlers(
  url: (path: string) => string,
  denied: () => Response | null,
  problem: Problem,
  termsAccepted = true,
) {
  let details: GetProfileDetailsApiResponse = {
    ownerName: "Fictional Agent",
    mobileLast4: "0001",
    businessName: null,
    email: null,
    address: null,
    updatedAt: null,
  };
  let certificate: GetIibfCertificateApiResponse = {
    status: "not_uploaded",
    contentType: null,
    size: null,
    uploadedAt: null,
    reviewReason: null,
  };
  let certificateBytes: ArrayBuffer | undefined;
  const accepted = new Map<string, string>(termsAccepted ? [["terms", currentVersion]] : []);
  const referrals: GetProfileReferralsApiResponse = {
    code: "K7M2Q9XD",
    total: 2,
    hasMore: false,
    items: [
      {
        name: "Fictional Referral One",
        mobileLast4: "1111",
        status: "active",
        joinedAt: "2026-10-05T04:30:00Z",
      },
      {
        name: "Fictional Referral Two",
        mobileLast4: "2222",
        status: "applied",
        joinedAt: "2026-11-02T04:30:00Z",
      },
    ],
  };
  const terms = (): GetProfileTermsApiResponse => ({
    documents: (["terms", "referral_terms"] as const).map((document) => ({
      document,
      currentVersion,
      acceptedVersion: accepted.get(document) ?? null,
      acceptedAt: accepted.has(document) ? "2026-11-21T05:00:00Z" : null,
    })),
  });

  return [
    http.get(
      url("/portal/profile/v1/me/profile/details"),
      () => denied() ?? HttpResponse.json(details),
    ),
    http.put(url("/portal/profile/v1/me/profile/details"), async ({ request }) => {
      const blocked = denied();
      if (blocked) return blocked;
      const body = (await request.json()) as {
        businessName: string;
        email?: string | null;
        line1: string;
        line2?: string | null;
        pinCode: string;
        postOffice: string;
      };
      const office =
        body.pinCode === "110001" && offices.find((o) => o.postOffice === body.postOffice);
      if (!office) return problem(422, "INVALID_POSTAL");
      details = {
        ...details,
        businessName: body.businessName,
        email: body.email ?? null,
        address: {
          line1: body.line1,
          line2: body.line2 ?? null,
          pinCode: body.pinCode,
          postOffice: office.postOffice,
          district: office.district,
          state: office.state,
        },
        updatedAt: "2026-11-21T05:00:00Z",
      };
      return HttpResponse.json(details);
    }),
    http.get(
      url("/portal/profile/v1/me/profile/postal/:pinCode"),
      ({ params }) =>
        denied() ??
        (params.pinCode === "110001"
          ? HttpResponse.json({ pinCode: "110001", offices })
          : problem(404, "NOT_FOUND")),
    ),
    http.get(
      url("/portal/profile/v1/me/profile/iibf"),
      () => denied() ?? HttpResponse.json(certificate),
    ),
    http.get(url("/portal/profile/v1/me/profile/iibf/file"), () => {
      const blocked = denied();
      if (blocked) return blocked;
      if (!certificateBytes || !certificate.contentType) return problem(404, "NOT_FOUND");
      return new HttpResponse(certificateBytes, {
        headers: {
          "Content-Type": certificate.contentType,
          "Content-Disposition": 'attachment; filename="iibf-certificate"',
          "X-Content-Type-Options": "nosniff",
          "Cache-Control": "no-store",
        },
      });
    }),
    http.post(url("/portal/profile/v1/me/profile/iibf"), async ({ request }) => {
      const blocked = denied();
      if (blocked) return blocked;
      const type = request.headers.get("Content-Type")?.split(";")[0] ?? "";
      const contentType = fileTypes.find((value) => value === type);
      if (!contentType) return problem(415, "UNSUPPORTED_FILE");
      const bytes = await request.arrayBuffer();
      if (bytes.byteLength > 1_048_576) return problem(413, "FILE_TOO_LARGE");
      if (!bytes.byteLength) return problem(422, "UNSUPPORTED_FILE");
      if (certificate.status === "approved") return problem(409, "IIBF_APPROVED");
      certificateBytes = bytes;
      certificate = {
        status: "pending_review",
        contentType,
        size: bytes.byteLength,
        uploadedAt: "2026-11-21T05:00:00Z",
        reviewReason: null,
      };
      return HttpResponse.json(certificate, { status: 201 });
    }),
    http.get(
      url("/portal/profile/v1/me/profile/referrals"),
      () => denied() ?? HttpResponse.json(referrals),
    ),
    http.get(
      url("/portal/profile/v1/me/profile/terms"),
      () => denied() ?? HttpResponse.json(terms()),
    ),
    http.post(url("/portal/profile/v1/me/profile/terms"), async ({ request }) => {
      const blocked = denied();
      if (blocked) return blocked;
      const body = (await request.json()) as { document: string; version: string };
      if (body.version !== currentVersion) return problem(409, "TERMS_VERSION_CHANGED");
      accepted.set(body.document, body.version);
      return HttpResponse.json(terms());
    }),
  ];
}
