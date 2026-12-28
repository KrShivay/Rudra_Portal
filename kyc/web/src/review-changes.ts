import type { CaseDetail } from "./api";

export type DocumentMark = "added" | "replaced" | "unchanged" | "rejectedUnchanged";

export type ReviewChangeMarks = {
  documents: Map<string, DocumentMark>;
  changedFields: Set<string>;
  /** Fields rejected last time and sent back as they were. */
  rejectedFields: Set<string>;
  /** Unchanged documents the last review approved; only these may be prefilled. */
  approvedBefore: Set<string>;
  removedFields: string[];
  removedDocumentTypes: string[];
  changed: number;
  total: number;
};

export const fieldPath = (section: string, key: string) => `${section}.${key}`;

// The applicant's form has its own names for these two captured numbers.
const formFields: Record<string, string> = {
  "pan.number": "pan.pan",
  "aadhaar.number": "aadhaar.aadhaar",
};

/** The applicant's form name for a captured path, whose key is snake_case. */
export const correctionPath = (path: string) =>
  formFields[path] ?? path.replace(/_([a-z0-9])/g, (_, letter: string) => letter.toUpperCase());

// Same shape as the server's correction field; other captured keys are never compared.
const isFieldPath = (path: string) =>
  path.length <= 64 && /^[a-z][a-zA-Z0-9_]*\.[a-z][a-zA-Z0-9_]*$/.test(path);

// Decisions name fields in camelCase; captured keys are snake_case.
const loose = (path: string) => path.replaceAll("_", "").toLowerCase();

const correctionSections = new Set([
  "personal",
  "address",
  "declarations",
  "business",
  "pan",
  "aadhaar",
  "bank",
]);

// Filled in by the server or a verification check, so the applicant cannot correct them.
const derivedFields = new Set([
  "personal.mobile",
  "address.entry_mode",
  "business.agent_type",
  "business.gstin_status",
  "business.legal_name",
  "pan.name_match",
  "pan.declared_name",
  "bank.name_match",
  "bank.returned_name",
  "bank.mismatch_accepted_at",
]);

/** Captured sections and fields a case rejection can send back to the applicant. */
export function correctableSections(captured: CaseDetail["captured"]) {
  return captured.flatMap((section) => {
    if (!correctionSections.has(section.key)) return [];
    const fields = section.fields.filter((field) => {
      const path = fieldPath(section.key, field.key);
      return isFieldPath(path) && !derivedFields.has(path);
    });
    return fields.length ? [{ ...section, fields }] : [];
  });
}

/** Reviews saved before the server sent each earlier decision need the source review itself. */
export const needsSourceReview = ({ changes }: CaseDetail) =>
  !!changes?.documents.some(
    ({ change, previousDecision }) => change === "unchanged" && !previousDecision,
  );

export function reviewChangeMarks(
  detail: CaseDetail,
  source?: CaseDetail,
): ReviewChangeMarks | undefined {
  const { changes } = detail;
  if (!changes) return undefined;
  const documents = new Map<string, DocumentMark>();
  const approvedBefore = new Set<string>();
  for (const { documentId, type, change, previousDecision } of changes.documents) {
    const file = detail.documents.find((item) => item.documentId === documentId);
    if (!file) continue;
    documents.set(documentId, change);
    if (change !== "unchanged" || file.type !== type) continue;
    const sameType = (source?.documents ?? []).filter((item) => item.type === type);
    const previous =
      previousDecision?.outcome ??
      (
        sameType.find((item) => item.documentId === documentId) ??
        (sameType.length === 1 ? sameType[0] : undefined)
      )?.status;
    if (previous === "approved") approvedBefore.add(documentId);
    if (previous === "rejected") documents.set(documentId, "rejectedUnchanged");
  }

  const changedFields = new Set<string>(changes.fields);
  const current = new Set(
    detail.captured.flatMap((section) =>
      section.fields.map((field) => fieldPath(section.key, field.key)).filter(isFieldPath),
    ),
  );
  const rejectedBefore = new Set(
    [
      changes.previousField,
      ...changes.documents.map(({ previousDecision }) =>
        previousDecision?.outcome === "rejected" ? previousDecision.field : undefined,
      ),
      source?.decisionHistory.at(-1)?.field,
      ...(source?.documents ?? []).map((file) =>
        file.status === "rejected" ? file.field : undefined,
      ),
    ].flatMap((path) => (path ? [loose(path)] : [])),
  );
  const rejectedFields = new Set(
    [...current].filter(
      (path) => !changedFields.has(path) && rejectedBefore.has(loose(correctionPath(path))),
    ),
  );
  const changedDocuments = [...documents.values()].filter(
    (mark) => mark === "added" || mark === "replaced",
  ).length;
  const removed = changes.removedDocumentTypes.length;

  return {
    documents,
    changedFields,
    rejectedFields,
    approvedBefore,
    removedFields: [...changedFields].filter((path) => !current.has(path)),
    removedDocumentTypes: changes.removedDocumentTypes,
    changed: changedDocuments + changedFields.size + removed,
    total: documents.size + new Set([...current, ...changedFields]).size + removed,
  };
}
