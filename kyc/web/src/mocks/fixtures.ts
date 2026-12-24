import type { CaseDetail, Staff } from "../api";
import type {
  GetKycCasesV1OfficersApiResponse,
  GetKycCasesV1ReasonsApiResponse,
} from "../api/generated-api";
import { mockImage, mockPdf } from "./media";

export const officer: Staff = {
  id: "00000000-0000-4000-8000-000000000001",
  role: "kyc_officer",
  email: "officer@example.test",
  name: "Demo Officer",
  mustChange: false,
  grants: ["kyc_crm_agent", "kyc_document_verification"],
};

export const manager: Staff = {
  id: "00000000-0000-4000-8000-000000000002",
  role: "kyc_manager",
  email: "manager@example.test",
  name: "Demo Manager",
  mustChange: false,
  grants: ["kyc_crm_agent", "kyc_profile_edit", "kyc_document_verification"],
};

export const officers: GetKycCasesV1OfficersApiResponse = [
  { id: officer.id, name: officer.name },
  { id: "00000000-0000-4000-8000-000000000003", name: "Second Officer" },
];

export const reasons: GetKycCasesV1ReasonsApiResponse = {
  items: [
    { code: "DOCUMENT_UNREADABLE", label: "Document is unreadable" },
    { code: "KYC_DOCUMENT_MISMATCH", label: "Document details do not match the agent record" },
    { code: "DOCUMENT_EXPIRED", label: "Document has expired" },
    { code: "INFORMATION_MISMATCH", label: "Submitted information does not match" },
    { code: "OTHER", label: "Other (see remark)" },
  ],
};

export function fixtureCases(): CaseDetail[] {
  const submittedAt = new Date().toISOString();
  return (
    [
      ["case-k9q3m", "ASSIGNED", "9000000001"],
      ["case-f2d7n", "PENDING", "9000000002"],
      ["case-z4t8n", "APPROVED", "9000000003"],
      ["case-r6m4x", "REJECTED", "9000000004"],
    ] as const
  ).map(([reviewId, status, agentMobile], index) => {
    const outcome = status === "APPROVED" ? "approved" : status === "REJECTED" ? "rejected" : null;
    const version = outcome ? 2 : 1;
    const documents: CaseDetail["documents"] = [
      {
        documentId: "doc-j7r5c",
        label: "Business photo",
        type: "business_photo",
        contentType: "image/png",
        sizeBytes: mockImage().byteLength,
        status: outcome ?? "pending",
        reasonCode: outcome === "rejected" ? "DOCUMENT_UNREADABLE" : null,
        uploadedAt: submittedAt,
      },
      {
        documentId: "doc-p8s2z",
        label: "Bank proof",
        type: "bank_proof",
        contentType: "application/pdf",
        sizeBytes: mockPdf().length,
        status: outcome ? "approved" : "pending",
        reasonCode: null,
        uploadedAt: submittedAt,
      },
    ];
    return {
      reviewId,
      agentId: `20000000-0000-4000-8000-00000000000${index + 1}`,
      agentName: "Demo Applicant",
      agentMobile,
      agentPanMasked: `XXXXXX23${index + 1}F`,
      status,
      version,
      submittedAt,
      decidedAt: outcome ? submittedAt : null,
      officer: status === "PENDING" ? null : officers[0],
      captured: [
        {
          key: "applicant",
          title: "Applicant",
          fields: [
            { key: "name", label: "Name", value: "Demo Applicant", masked: false },
            { key: "dob", label: "Dob", value: "01-01-1990", masked: false },
            { key: "pan", label: "pan", value: "ABCDE1234F", masked: false },
          ],
        },
        {
          key: "business",
          title: "Business",
          fields: [
            { key: "shop", label: "Shop name", value: "Example Store", masked: false },
            { key: "category", label: "category", value: "retail", masked: false },
            { key: "gstin_status", label: "Gstin status", value: "active", masked: false },
          ],
        },
        {
          key: "declarations",
          title: "Declarations",
          fields: [
            {
              key: "politically_exposed",
              label: "politicallyExposed",
              value: "false",
              masked: false,
            },
          ],
        },
        {
          key: "address",
          title: "Address",
          fields: [
            { key: "line1", label: "line1", value: "18 Sample Lane", masked: false },
            { key: "pincode", label: "pincode", value: "560001", masked: false },
            { key: "state", label: "state", value: "Karnataka", masked: false },
            { key: "district", label: "district", value: "Bengaluru", masked: false },
            { key: "tehsil", label: "tehsil", value: "North", masked: false },
          ],
        },
      ],
      documents,
      documentCount: documents.length,
      decisionHistory: outcome
        ? [
            {
              outcome,
              actorRef: officer.id,
              version,
              decidedAt: submittedAt,
              reasonCode: outcome === "rejected" ? "INFORMATION_MISMATCH" : null,
              remark:
                outcome === "approved"
                  ? "All submitted documents verified."
                  : "The submitted details did not match.",
              documents: documents.map((doc) =>
                doc.status === "rejected"
                  ? {
                      documentId: doc.documentId,
                      outcome: "rejected",
                      reasonCode: "DOCUMENT_UNREADABLE",
                    }
                  : { documentId: doc.documentId, outcome: "approved" },
              ),
            },
          ]
        : [],
      assignments: [],
    };
  });
}
