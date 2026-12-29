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
    ["DOCUMENT_UNREADABLE", "Document is unreadable", "दस्तावेज़ पढ़ा नहीं जा सकता"],
    [
      "KYC_DOCUMENT_MISMATCH",
      "Document details do not match the agent record",
      "दस्तावेज़ का विवरण एजेंट रिकॉर्ड से मेल नहीं खाता",
    ],
    ["DOCUMENT_EXPIRED", "Document has expired", "दस्तावेज़ की अवधि समाप्त हो गई है"],
    [
      "INFORMATION_MISMATCH",
      "Submitted information does not match",
      "दिया गया विवरण मेल नहीं खाता",
    ],
    ["OTHER", "Other (see remark)", "अन्य (टिप्पणी देखें)"],
  ].map(([code, labelEn, labelHi]) => ({
    code: code!,
    label: labelEn!,
    labelEn: labelEn!,
    labelHi: labelHi!,
    status: "active",
    scope: "both",
    version: 1,
  })),
};

export function fixtureCases(): CaseDetail[] {
  const assisted: Extract<CaseDetail["assistedBy"], { status: "resolved" }> = {
    status: "resolved",
    employeeCode: "EMP101",
    employeeName: "Asha Rao",
    employeeStatus: "active",
    managerName: "Dev Shah",
    leadId: "c276077a-0985-4ef6-a744-21f9c961b842",
    leadCreatedAt: "2026-01-01T20:00:00Z",
    earlierHelpers: [],
  };
  const assistance: CaseDetail["assistedBy"][] = [
    assisted,
    {
      ...assisted,
      leadId: "217219c3-e7d7-4fd7-a556-963529528b90",
      employeeStatus: "inactive",
      managerName: null,
      earlierHelpers: [
        {
          employeeName: "Ravi Das",
          employeeCode: "EMP102",
          employeeStatus: "active",
          managerName: null,
        },
      ],
    },
    { status: "unknown" },
  ];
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
        ...(outcome === "rejected"
          ? { reasonLabel: { en: "Document is unreadable", hi: "दस्तावेज़ पढ़ा नहीं जा सकता" } }
          : {}),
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
      ...(assistance[index] && { assistedBy: assistance[index] }),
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
          key: "personal",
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
              ...(outcome === "rejected"
                ? {
                    reasonLabel: {
                      en: "Submitted information does not match",
                      hi: "दिया गया विवरण मेल नहीं खाता",
                    },
                  }
                : {}),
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
