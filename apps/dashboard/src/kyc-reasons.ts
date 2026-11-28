const REASON_CATALOGUE: Record<string, string> = {
  DOCUMENT_UNREADABLE: "Document is unreadable. Capture a clear, well-lit photo of the document.",
  KYC_DOCUMENT_MISMATCH:
    "Document details do not match your profile. Check the details and upload the matching document.",
  DOCUMENT_EXPIRED: "Document has expired. Upload a valid, current document.",
  INFORMATION_MISMATCH:
    "Submitted information does not match. Review and update the highlighted details.",
};

const UNKNOWN_REASON_FALLBACK = "Action needed on this item. Contact support for help.";
const OTHER_REASON_FALLBACK = "Correction requested. Review the details and resubmit.";

export function describeKycReason(code?: string | null, remark?: string | null): string {
  if (!code) return remark?.trim() || UNKNOWN_REASON_FALLBACK;
  if (code in REASON_CATALOGUE) return REASON_CATALOGUE[code]!;
  if (code === "OTHER") return remark?.trim() || OTHER_REASON_FALLBACK;
  return UNKNOWN_REASON_FALLBACK;
}

export function formatKycSupport(
  support?: { phone?: string; email?: string } | null,
): string | null {
  if (!support) return null;
  const parts = [support.phone?.trim(), support.email?.trim()].filter(Boolean);
  return parts.length ? `Support: ${parts.join(" · ")}` : null;
}
