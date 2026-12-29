import {
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
  type FormEvent,
  type KeyboardEvent,
} from "react";
import {
  Accordion,
  AccordionDetails,
  AccordionSummary,
  Checkbox,
  DialogActions,
  DialogContent,
  DialogContentText,
  DialogTitle,
  FormControlLabel,
  MenuItem,
  TextField,
  useMediaQuery,
  useTheme,
} from "@mui/material";
import ArrowBackOutlined from "@mui/icons-material/ArrowBackOutlined";
import CancelOutlined from "@mui/icons-material/CancelOutlined";
import CheckCircleOutlined from "@mui/icons-material/CheckCircleOutlined";
import ExpandMoreOutlined from "@mui/icons-material/ExpandMoreOutlined";
import ImageOutlined from "@mui/icons-material/ImageOutlined";
import PictureAsPdfOutlined from "@mui/icons-material/PictureAsPdfOutlined";
import PrintOutlined from "@mui/icons-material/PrintOutlined";
import VisibilityOutlined from "@mui/icons-material/VisibilityOutlined";
import {
  Dialog,
  formatDate,
  statusLabel,
  Alert,
  Box,
  Button,
  KeyValueList,
  PageHeader,
  Paper,
  Stack,
  StatusBadge,
  Typography,
  useFieldErrors,
  useLanguage,
  usePackMessages,
} from "@rd/ui";
import { Link, useLocation, useParams } from "react-router-dom";
import {
  ApiError,
  isOpen,
  type CaseDetail,
  type CaseDocument,
  type DocumentDecision,
  type KycApi,
  type Outcome,
  type Reason,
  type Staff,
} from "./api";
import { DocumentViewer } from "./DocumentViewer";
import { Loading, RequestError, useQuery, useSubmission } from "./forms";
import { messages as m, statuses } from "./messages";
import {
  correctableSections,
  correctionPath,
  fieldPath,
  needsSourceReview,
  reviewChangeMarks,
  type DocumentMark,
  type ReviewChangeMarks,
} from "./review-changes";
import { showOutcome } from "./outcome";
import { CaseBadge, dateTime } from "./tables";

const panel = { p: { xs: 2, sm: 2.5 }, minWidth: 0, overflowWrap: "anywhere" } as const;
const offered = (reasons: Reason[], target: "document" | "case") =>
  reasons.filter(
    (reason) => reason.status === "active" && (reason.scope === target || reason.scope === "both"),
  );

const sectionLabels: Record<string, string> = {
  personal: "Personal details",
  address: "Address",
  declarations: "Declarations",
  business: "Business details",
  pan: "PAN",
  aadhaar: "Aadhaar",
  bank: "Bank account",
};

const sectionFields: Record<string, readonly { key: string; label: string }[]> = {
  personal: [
    { key: "personal.name", label: "Full name" },
    { key: "personal.dob", label: "Date of birth" },
    { key: "personal.email", label: "Email" },
    { key: "personal.gender", label: "Gender" },
    { key: "personal.education", label: "Education" },
    { key: "personal.maritalStatus", label: "Marital status" },
    { key: "personal.religion", label: "Religion" },
    { key: "personal.referralCode", label: "Referral code" },
    { key: "personal.employeeCode", label: "Employee code" },
  ],
  address: [
    { key: "address.line1", label: "Line 1" },
    { key: "address.line2", label: "Line 2" },
    { key: "address.tehsil", label: "Tehsil" },
    { key: "address.district", label: "District" },
    { key: "address.state", label: "State" },
    { key: "address.pincode", label: "Pincode" },
  ],
  declarations: [
    { key: "declarations.politicallyExposed", label: "Politically exposed" },
    { key: "declarations.selfDeclared", label: "Self declaration" },
  ],
  business: [
    { key: "business.legalName", label: "Legal name" },
    { key: "business.category", label: "Business category" },
    { key: "business.gstin", label: "GSTIN" },
    { key: "business.gstinStatus", label: "GSTIN status" },
  ],
  pan: [
    { key: "pan.name", label: "Name on PAN" },
    { key: "pan.pan", label: "PAN number" },
  ],
  aadhaar: [
    { key: "aadhaar.aadhaar", label: "Aadhaar number" },
    { key: "aadhaar.dob", label: "Date of birth" },
  ],
  bank: [
    { key: "bank.accountNumber", label: "Account number" },
    { key: "bank.ifsc", label: "IFSC code" },
    { key: "bank.holderName", label: "Account holder name" },
  ],
};

const documentTypeLabels: Record<string, string> = {
  pan_card: "PAN card",
  aadhaar_front: "Aadhaar front",
  aadhaar_back: "Aadhaar back",
  aadhaar_photo: "Aadhaar photo",
  bank_proof: "Bank proof",
  business_proof: "Business proof",
  business_goods_photo: "Business goods photo",
  shop_photo: "Shop photo",
  selfie_with_store: "Selfie with store",
  employee_photo_with_owner: "Employee photo with business owner",
};

function sentenceCase(value: string) {
  return value
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .replace(/[_-]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/^\w/, (letter) => letter.toUpperCase());
}

const fieldLabels: Record<string, string> = {
  dob: "Date of birth",
  pan: "PAN number",
  gstin: "GSTIN",
  ifsc: "IFSC code",
  aadhaar: "Aadhaar number",
  pincode: "Pincode",
};

// Unknown captured keys may be dotted ("kyc.dob"); label the last segment.
function fieldLabel(key: string, label?: string) {
  const last = key.split(".").at(-1)!;
  return fieldLabels[last.replace(/[_-]/g, "").toLowerCase()] ?? (label || sentenceCase(last));
}

// Only enum-like codes (pending_review, selfDeclared) are prettified; data such as
// PAN, GSTIN, emails or addresses is shown exactly as captured.
const codeValue = /^[a-z]+(?:[_-][a-z]+|[A-Z][a-z]+)*$/;

function formatValue(value: string | boolean) {
  if (typeof value === "boolean") return value ? "Yes" : "No";
  if (value.toLowerCase() === "true") return "Yes";
  if (value.toLowerCase() === "false") return "No";
  const isoDate = /^(\d{4}-\d{2}-\d{2})(?:T[\d:.]+(?:Z|[+-]\d{2}:?\d{2})?)?$/.exec(value)?.[1];
  const dmyDate = /^(\d{2})[-/](\d{2})[-/](\d{4})$/.exec(value);
  const date = isoDate ?? (dmyDate && `${dmyDate[3]}-${dmyDate[2]}-${dmyDate[1]}`);
  if (date && Number.isFinite(Date.parse(date))) return formatDate(date);
  const known: Record<string, string> = {
    match: "Matches",
    mismatch: "Does not match",
    partial: "Partial match",
    retail: "Retail",
    agent: "Agent",
    active: statusLabel("active"),
  };
  return known[value.toLowerCase()] ?? (codeValue.test(value) ? sentenceCase(value) : value);
}

function capturedRows(section: CaseDetail["captured"][number]) {
  const knownFields = sectionFields[section.key];
  if (!knownFields) {
    return section.fields.map((field) => ({
      path: fieldPath(section.key, field.key),
      label: fieldLabel(field.key, field.label),
      value: formatValue(field.value),
    }));
  }
  const normalizeKey = (key: string) => key.split(".").at(-1)!.replace(/[_-]/g, "").toLowerCase();
  const values = new Map(section.fields.map((field) => [normalizeKey(field.key), field]));
  const rows = knownFields.flatMap(({ key, label }) => {
    const field = values.get(normalizeKey(key));
    return field
      ? [{ path: fieldPath(section.key, field.key), label, value: formatValue(field.value) }]
      : [];
  });
  const knownKeys = new Set(knownFields.map(({ key }) => normalizeKey(key)));
  return rows.concat(
    section.fields
      .filter((field) => !knownKeys.has(normalizeKey(field.key)))
      .map((field) => ({
        path: fieldPath(section.key, field.key),
        label: fieldLabel(field.key),
        value: formatValue(field.value),
      })),
  );
}

function pathLabel(path: string) {
  const [section = "", key = ""] = path.split(".");
  const loose = (value: string) => value.replaceAll("_", "").toLowerCase();
  const known = sectionFields[section]?.find((item) => loose(item.key) === loose(path));
  return `${sectionLabels[section] ?? sentenceCase(section)}: ${known?.label ?? fieldLabel(key)}`;
}

/** Read-only captured values; on a resubmission changed ones are marked and the rest stay quiet. */
function markedRows(
  section: CaseDetail["captured"][number],
  marks: ReviewChangeMarks | undefined,
  text: { markChanged: string; markUnchanged: string; markRejectedUnchanged: string },
) {
  return capturedRows(section).map(({ path, label, value }) => {
    if (!marks) return { label, value };
    const changed = marks.changedFields.has(path);
    const rejected = marks.rejectedFields.has(path);
    return {
      label,
      value: (
        <Box
          component="span"
          data-testid={`kyc-case-field-${testIdSuffix(path)}`}
          sx={{
            display: "inline-flex",
            flexWrap: "wrap",
            alignItems: "center",
            gap: 1,
            color: changed || rejected ? undefined : "text.secondary",
          }}
        >
          <span>{value}</span>
          {changed ? (
            <StatusBadge status="pending" label={text.markChanged} />
          ) : rejected ? (
            <StatusBadge status="failed" label={text.markRejectedUnchanged} />
          ) : (
            <Typography component="span" variant="caption">
              {text.markUnchanged}
            </Typography>
          )}
        </Box>
      ),
    };
  });
}

const documentSection: Record<string, string> = {
  pan_card: "pan",
  aadhaar_front: "aadhaar",
  aadhaar_back: "aadhaar",
  aadhaar_photo: "aadhaar",
  bank_proof: "bank",
  business_proof: "business",
  business_photo: "business",
  business_goods_photo: "business",
  shop_photo: "address",
  selfie_with_store: "address",
  employee_photo_with_owner: "personal",
};

function CaptureContextSection({
  captureContext,
  expanded,
  onToggle,
}: {
  captureContext: CaseDetail["captureContext"];
  expanded: boolean;
  onToggle: (next: boolean) => void;
}) {
  if (!captureContext) {
    return (
      <Accordion
        variant="outlined"
        disableGutters
        expanded={expanded}
        onChange={(_, next) => onToggle(next)}
        sx={{
          bgcolor: "var(--rd-p-surface)",
          borderColor: "var(--rd-p-border)",
          borderRadius: 1,
          "&:before": { display: "none" },
        }}
      >
        <AccordionSummary expandIcon={<ExpandMoreOutlined />}>
          <Typography component="h2" variant="h3">
            Captured at
          </Typography>
        </AccordionSummary>
        <AccordionDetails sx={{ pt: 0 }}>
          <Typography color="text.secondary">No capture context</Typography>
        </AccordionDetails>
      </Accordion>
    );
  }
  const { device, geo, geocode, serverIp } = captureContext;
  const deviceLabel = [device.manufacturer, device.model].filter(Boolean).join(" ") || "Unknown";
  const rows: { label: string; value: string }[] = [];
  if (geocode?.line) {
    rows.push({ label: "Address", value: geocode.line });
  }
  if (geo) {
    rows.push({
      label: "Coordinates",
      value: `${geo.latitude.toFixed(6)}, ${geo.longitude.toFixed(6)} (±${geo.accuracyM} m)`,
    });
    rows.push({ label: "Fix time", value: dateTime(geo.fixAt) });
  } else {
    rows.push({ label: "Location", value: "Unavailable" });
  }
  rows.push({ label: "Device", value: deviceLabel });
  rows.push({ label: "OS", value: device.os ?? "Unknown" });
  rows.push({ label: "App version", value: device.appVersion ?? "Unknown" });
  rows.push({
    label: "Install ID",
    value: device.installId ? device.installId.slice(0, 8) : "Unknown",
  });
  rows.push({ label: "Server IP", value: serverIp });

  return (
    <Accordion
      variant="outlined"
      disableGutters
      expanded={expanded}
      onChange={(_, next) => onToggle(next)}
      sx={{
        bgcolor: "var(--rd-p-surface)",
        borderColor: "var(--rd-p-border)",
        borderRadius: 1,
        "&:before": { display: "none" },
      }}
    >
      <AccordionSummary expandIcon={<ExpandMoreOutlined />}>
        <Stack
          direction="row"
          alignItems="center"
          justifyContent="space-between"
          gap={1}
          flexWrap="wrap"
          sx={{ width: "100%", pr: 1 }}
        >
          <Typography component="h2" variant="h3">
            Captured at
          </Typography>
          {geo?.mock && <StatusBadge status="failed" label="Mock location" />}
        </Stack>
      </AccordionSummary>
      <AccordionDetails sx={{ pt: 0 }}>
        <Stack gap={1}>
          {geo?.precision === "approximate" && (
            <Alert severity="info">
              Approximate location — coarse location access was granted.
            </Alert>
          )}
          <KeyValueList layout="grid" rows={rows} />
        </Stack>
      </AccordionDetails>
    </Accordion>
  );
}

function isManualAddress(detail: CaseDetail, section: CaseDetail["captured"][number]) {
  return (
    section.key === "address" &&
    (detail.addressEntryMode === "manual" ||
      section.fields.some((field) => field.key === "entry_mode" && field.value === "manual"))
  );
}

function DocumentThumbnail({
  api,
  caseId,
  file,
  onOpen,
}: {
  api: KycApi;
  caseId: string;
  file: CaseDocument;
  onOpen: () => void;
}) {
  const isPdf = file.contentType === "application/pdf";
  const [thumbUrl, setThumbUrl] = useState<string>();

  useEffect(() => {
    if (isPdf) return;
    const controller = new AbortController();
    let objectUrl: string | undefined;
    void api
      .document(caseId, file, controller.signal)
      .then((blob) => {
        if (controller.signal.aborted) return;
        objectUrl = URL.createObjectURL(blob);
        setThumbUrl(objectUrl);
      })
      .catch(() => undefined);
    return () => {
      controller.abort();
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [api, caseId, file, isPdf]);

  return (
    <Box
      component="button"
      type="button"
      onClick={onOpen}
      aria-label={`Open ${file.label} ${isPdf ? "PDF " : ""}preview`}
      sx={{
        p: 0,
        border: "1px solid var(--rd-p-border)",
        borderRadius: 1,
        overflow: "hidden",
        width: 112,
        height: 76,
        flexShrink: 0,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        bgcolor: "var(--rd-fx-surface-raised)",
        cursor: "pointer",
        color: "text.secondary",
        "&:focus-visible": { outline: "2px solid var(--rd-p-primary)", outlineOffset: 2 },
      }}
    >
      {isPdf ? (
        <Stack alignItems="center" gap={0.25}>
          <PictureAsPdfOutlined fontSize="small" />
          <Typography variant="caption">PDF</Typography>
        </Stack>
      ) : thumbUrl ? (
        <Box
          component="img"
          src={thumbUrl}
          alt={`${file.label} thumbnail`}
          sx={{ width: "100%", height: "100%", objectFit: "cover", display: "block" }}
        />
      ) : (
        <ImageOutlined fontSize="small" />
      )}
    </Box>
  );
}

function readViewed(key: string) {
  try {
    const value: unknown = JSON.parse(sessionStorage.getItem(key) ?? "[]");
    return Array.isArray(value) ? value.filter((id) => typeof id === "string") : [];
  } catch {
    return [];
  }
}

function testIdSuffix(value: string) {
  return value.replace(/[._]/g, "-").replace(/[A-Z]/g, (letter) => "-" + letter.toLowerCase());
}

function DocumentChangeMark({
  mark,
  text,
}: {
  mark: DocumentMark;
  text: {
    markAdded: string;
    markReplaced: string;
    markUnchanged: string;
    markRejectedUnchanged: string;
  };
}) {
  return (
    <Box data-testid="kyc-doc-change" sx={{ display: "flex" }}>
      {mark === "unchanged" ? (
        <Typography variant="caption" color="text.secondary">
          {text.markUnchanged}
        </Typography>
      ) : mark === "rejectedUnchanged" ? (
        <StatusBadge status="failed" label={text.markRejectedUnchanged} />
      ) : (
        <StatusBadge
          status="pending"
          label={mark === "added" ? text.markAdded : text.markReplaced}
        />
      )}
    </Box>
  );
}

function ReasonSelect({
  label,
  reasons,
  value,
  change,
  testId,
}: {
  label: string;
  reasons: Reason[];
  value: string;
  change: (code: string) => void;
  testId: string;
}) {
  const { language } = useLanguage();
  return (
    <TextField
      data-testid={`${testId}-field`}
      select
      size="small"
      label={label}
      value={value}
      required
      SelectProps={{
        SelectDisplayProps: {
          "data-testid": testId,
        } as React.HTMLAttributes<HTMLDivElement>,
      }}
      onChange={(event) => change(event.target.value)}
    >
      <MenuItem data-testid={`${testId}-placeholder`} value="" disabled>
        Select a reason
      </MenuItem>
      {reasons.map(({ code, labelEn, labelHi }) => (
        <MenuItem
          data-testid={`${testId}-option-${code.replaceAll("_", "-")}`}
          key={code}
          value={code}
        >
          {language === "hi" ? labelHi : labelEn}
        </MenuItem>
      ))}
    </TextField>
  );
}

export function CaseReview({
  api,
  staff,
  mode,
}: {
  api: KycApi;
  staff: Staff;
  mode: "manager" | "queue" | "history";
}) {
  const { caseId = "" } = useParams();
  const load = useCallback(
    async (signal: AbortSignal) => {
      const detail = await api.detail(caseId, signal);
      const { items: reasons } = await api.reasons(signal);
      // Without the source decision the page only marks what changed and prefills nothing.
      const source = needsSourceReview(detail)
        ? await api.sourceDetail(detail.changes!.sourceReviewId, signal).catch(() => undefined)
        : undefined;
      return { detail, reasons, source };
    },
    [api, caseId],
  );
  const query = useQuery(load);
  const { state } = useLocation();
  // Return to the queue or open-cases worklist with the filters and page the reviewer left.
  const queueSearch =
    typeof state?.queue === "string" && /^\?[\w=,&%-]*$/.test(state.queue) ? state.queue : "";
  const openSearch =
    mode === "manager" && typeof state?.open === "string" && /^\?[\w=,&%-]*$/.test(state.open)
      ? state.open
      : undefined;
  return (
    <Stack gap={2}>
      <Button
        data-testid="kyc-case-back"
        component={Link}
        to={
          openSearch !== undefined
            ? "/manager/open" + openSearch
            : mode === "manager"
              ? "/manager/report"
              : mode === "queue"
                ? "/officer/queue" + queueSearch
                : "/officer/report"
        }
        startIcon={<ArrowBackOutlined />}
        sx={{ alignSelf: "start" }}
      >
        {openSearch !== undefined
          ? "Back to open cases"
          : mode === "queue"
            ? "Back to my queue"
            : "Back to report"}
      </Button>
      {query.error ? (
        <RequestError error={query.error} retry={query.reload} />
      ) : query.data ? (
        <Review
          key={`${query.data.detail.reviewId}:${query.data.detail.version}`}
          current={query.data.detail}
          reasons={query.data.reasons}
          source={query.data.source}
          staff={staff}
          api={api}
          mode={mode}
          reload={query.reload}
        />
      ) : (
        <Loading />
      )}
    </Stack>
  );
}

function Review({
  current,
  reasons: loadedReasons,
  source,
  staff,
  api,
  mode,
  reload,
}: {
  current: CaseDetail;
  source?: CaseDetail;
  reasons: Reason[];
  staff: Staff;
  api: KycApi;
  mode: "manager" | "queue" | "history";
  reload: () => void;
}) {
  const theme = useTheme();
  const t = usePackMessages("kyc.messages", m);
  const { language } = useLanguage();
  const [reasons, setReasons] = useState(loadedReasons);
  const [reasonRetired, setReasonRetired] = useState(false);
  const [remarkErrors, setRemarkErrors] = useState<string[]>([]);
  const [reviewAgain, setReviewAgain] = useState<string[]>([]);
  const marks = reviewChangeMarks(current, source);
  const desktop = useMediaQuery(theme.breakpoints.up("md"));
  const isSplit = useMediaQuery(theme.breakpoints.up("lg"));
  const expandFacts = useMediaQuery("(min-width: 600px)");
  const [draft, setDraft] = useState<
    Partial<
      Record<
        string,
        { outcome: Outcome; reasonCode?: Reason["code"]; field?: string; remark?: string }
      >
    >
  >({});
  const [remark, setRemark] = useState("");
  const [reasonCode, setReason] = useState<Reason["code"] | "">("");
  const [caseSection, setCaseSection] = useState("");
  const [caseField, setCaseField] = useState("");
  const [acceptedTerms, setAcceptedTerms] = useState(true);
  const [confirmation, setConfirmation] = useState<{ outcome: Outcome; clientRef: string }>();
  const [reassign, setReassign] = useState(false);
  const [viewer, setViewer] = useState<CaseDocument | undefined>(() =>
    isSplit ? current.documents[0] : undefined,
  );
  const [closedPreview, setClosedPreview] = useState(false);
  const [classification, setClassification] = useState<CaseDocument>();
  const viewedKey = `rd-kyc-viewed:${staff.id}:${current.reviewId}`;
  const [viewed, setViewed] = useState<string[]>(() => readViewed(viewedKey));
  const [expandedSections, setExpandedSections] = useState<Record<string, boolean>>(() => {
    if (!isSplit) {
      return {
        captureContext: true,
        ...Object.fromEntries(current.captured.map((s) => [s.key, true])),
      };
    }
    const firstType = current.documents[0]?.type;
    const matched = firstType ? documentSection[firstType] : undefined;
    const initialKey =
      matched && current.captured.some((s) => s.key === matched)
        ? matched
        : current.captured[0]?.key;
    return initialKey ? { [initialKey]: true } : {};
  });
  const tabRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const decision = current.decisionHistory.at(-1);
  const confirmationTitle = useId();
  const submission = useSubmission();

  useEffect(() => {
    if (isSplit && !viewer && !closedPreview && current.documents[0]) {
      setViewer(current.documents[0]);
    }
  }, [isSplit, viewer, closedPreview, current.documents]);

  const selectDocument = (file: CaseDocument) => {
    setClosedPreview(false);
    setViewer(file);
    const matched = documentSection[file.type];
    if (matched && current.captured.some((s) => s.key === matched)) {
      setExpandedSections((prev) => (isSplit ? { [matched]: true } : { ...prev, [matched]: true }));
    }
  };

  const handleTabKeyDown = (index: number, event: KeyboardEvent<HTMLDivElement>) => {
    const count = current.documents.length;
    if (count === 0) return;
    let nextIndex: number | undefined;
    if (event.key === "ArrowRight" || event.key === "ArrowDown") {
      nextIndex = (index + 1) % count;
    } else if (event.key === "ArrowLeft" || event.key === "ArrowUp") {
      nextIndex = (index - 1 + count) % count;
    } else if (event.key === "Home") {
      nextIndex = 0;
    } else if (event.key === "End") {
      nextIndex = count - 1;
    }
    if (nextIndex === undefined) return;
    event.preventDefault();
    const target = current.documents[nextIndex];
    if (target) {
      selectDocument(target);
      tabRefs.current[nextIndex]?.focus();
    }
  };

  const editable =
    mode === "queue" && current.status === "ASSIGNED" && current.officer?.id === staff.id;
  const keptApproved = (documentId: string) =>
    editable && !!marks?.approvedBefore.has(documentId) && !reviewAgain.includes(documentId);
  const decisionFor = (documentId: string) =>
    keptApproved(documentId) ? { outcome: "approved" as const } : draft[documentId];
  const documents = current.documents.flatMap<DocumentDecision>(({ documentId }) => {
    const selected = keptApproved(documentId)
      ? { outcome: "approved" as const, reasonCode: undefined }
      : draft[documentId];
    if (selected?.outcome === "approved") return [{ documentId, outcome: "approved" }];
    if (selected?.reasonCode) {
      const note = selected.remark?.trim();
      return [
        {
          documentId,
          outcome: "rejected",
          reasonCode: selected.reasonCode,
          ...(selected.field ? { field: selected.field } : {}),
          ...(note ? { remark: note } : {}),
        },
      ];
    }
    return [];
  });
  const reviewed = documents.length === current.documents.length;
  const unviewed = current.documents.filter(
    (file) => !viewed.includes(file.documentId) && !keptApproved(file.documentId),
  );
  const carriedOver = current.documents.filter((file) => keptApproved(file.documentId));
  const reviewedCount = editable
    ? documents.length
    : current.documents.filter((file) => file.status !== "pending").length;
  const canClassify =
    isOpen(current.status) &&
    (editable || mode === "manager") &&
    staff.grants?.includes("kyc_document_verification");
  const allApproved = reviewed && documents.every((item) => item.outcome === "approved");
  const canApprove = editable && allApproved && acceptedTerms && !!remark.trim();
  // A rejection naming no document and no field leaves the applicant nothing to correct.
  const namesTarget = !!caseField || documents.some((item) => item.outcome === "rejected");
  const canReject =
    editable && reviewed && acceptedTerms && !!reasonCode && !!remark.trim() && namesTarget;
  const correctable = correctableSections(current.captured);

  function jumpToSection(key: string) {
    if (key !== "documents" && key !== "decision") {
      setExpandedSections((prev) => ({ ...prev, [key]: true }));
    }
    requestAnimationFrame(() => {
      document.getElementById(`section-${key}`)?.scrollIntoView?.({
        behavior: "smooth",
        block: "start",
      });
    });
  }

  function markViewed(documentId: string) {
    setViewed((previous) => {
      if (previous.includes(documentId)) return previous;
      const next = [...previous, documentId];
      try {
        sessionStorage.setItem(viewedKey, JSON.stringify(next));
      } catch {
        // Viewed state is a convenience; keep it in memory when storage is unavailable.
      }
      return next;
    });
  }

  function mark(file: CaseDocument, outcome: Outcome, code?: Reason["code"], field?: string) {
    setReasonRetired(false);
    setDraft((previous) => ({
      ...previous,
      [file.documentId]: {
        outcome,
        reasonCode: code,
        field,
        remark: previous[file.documentId]?.remark,
      },
    }));
  }

  function note(documentId: string, value: string) {
    setRemarkErrors((previous) => previous.filter((id) => id !== documentId));
    setDraft((previous) => ({
      ...previous,
      [documentId]: { ...previous[documentId], outcome: "rejected", remark: value },
    }));
  }

  /** Puts a refused decision back on the form. Returns false when the dialog should report it. */
  async function refused(failure: ApiError) {
    const invalid = Object.keys(failure.fieldErrors ?? {});
    const bad = invalid.flatMap((path) => {
      const index = /^documents\[(\d+)\]\.remark$/.exec(path)?.[1];
      const documentId = index ? documents[Number(index)]?.documentId : undefined;
      return documentId ? [documentId] : [];
    });
    if (invalid.includes("remark")) bad.push("");
    if (bad.length) {
      setRemarkErrors(bad);
      return true;
    }
    // The server does not say which reason it refused, so compare with a fresh catalogue.
    const fresh = await api
      .reasons(new AbortController().signal)
      .then((result) => result.items)
      .catch(() => undefined);
    if (!fresh) return false;
    setReasons(fresh);
    const stillOffered = (code: string, target: "document" | "case") =>
      offered(fresh, target).some((reason) => reason.code === code);
    const retiredDocuments = documents.filter(
      (item) => item.outcome === "rejected" && !stillOffered(item.reasonCode, "document"),
    );
    const retiredCase = !!reasonCode && !stillOffered(reasonCode, "case");
    if (!retiredDocuments.length && !retiredCase) return false;
    if (retiredCase) setReason("");
    setDraft((previous) => {
      const next = { ...previous };
      for (const { documentId } of retiredDocuments)
        next[documentId] = { ...next[documentId]!, reasonCode: undefined };
      return next;
    });
    setReasonRetired(true);
    return true;
  }

  function decide() {
    if (!confirmation || !(confirmation.outcome === "approved" ? canApprove : canReject)) return;
    void submission.run(async () => {
      try {
        await api.decide(current.reviewId, {
          expectedVersion: current.version,
          clientRef: confirmation.clientRef,
          outcome: confirmation.outcome,
          reasonCode: confirmation.outcome === "rejected" && reasonCode ? reasonCode : undefined,
          field: confirmation.outcome === "rejected" && caseField ? caseField : undefined,
          remark: remark.trim(),
          documents,
        });
      } catch (failure) {
        if (failure instanceof ApiError && failure.status === 422 && (await refused(failure))) {
          setConfirmation(undefined);
          return;
        }
        throw failure;
      }
      showOutcome({
        severity: "success",
        title: confirmation.outcome === "approved" ? "Case approved" : "Case rejected",
        message:
          confirmation.outcome === "approved"
            ? "The KYC case was approved."
            : "The KYC case was rejected.",
      });
      reload();
    });
  }

  return (
    <Stack gap={{ xs: 1.5, sm: 2 }}>
      <PageHeader
        title={editable ? "Case review" : "Case details"}
        status={<CaseBadge status={current.status} />}
        actions={
          <Stack direction="row" gap={1} alignItems="center" flexWrap="wrap">
            <Button
              data-testid="kyc-case-print"
              variant="outlined"
              size="small"
              startIcon={<PrintOutlined fontSize="small" />}
              onClick={() => window.print()}
            >
              Print
            </Button>
            {mode === "manager" && isOpen(current.status) && (
              <Button
                variant="outlined"
                testId="kyc-case-reassign"
                onClick={() => setReassign(true)}
              >
                Reassign
              </Button>
            )}
          </Stack>
        }
      />

      <Paper variant="outlined" sx={{ px: { xs: 1.5, sm: 2 }, py: 1.25 }}>
        <KeyValueList
          layout="grid"
          rows={[
            { label: "Agent mobile", value: current.agentMobile },
            { label: "Submitted", value: dateTime(current.submittedAt) },
            { label: "Officer", value: current.officer?.name ?? "Unassigned" },
            ...(current.correction
              ? [
                  { label: "Source review", value: current.correction.sourceReviewId },
                  { label: "Correction reason", value: current.correction.reason },
                ]
              : []),
          ]}
        />
      </Paper>

      {marks && (
        <Alert severity="info" data-testid="kyc-case-changes">
          <Typography variant="body2" fontWeight={600}>
            {t.changesSummary
              .replace("{changed}", String(marks.changed))
              .replace("{total}", String(marks.total))}
          </Typography>
          {!!marks.removedDocumentTypes.length && (
            <Typography variant="body2" data-testid="kyc-case-changes-removed-documents">
              {t.removedDocuments}:{" "}
              {marks.removedDocumentTypes
                .map((type) => documentTypeLabels[type] ?? sentenceCase(type))
                .join(", ")}
            </Typography>
          )}
          {!!marks.removedFields.length && (
            <Typography variant="body2" data-testid="kyc-case-changes-removed-fields">
              {t.removedFields}: {marks.removedFields.map(pathLabel).join(", ")}
            </Typography>
          )}
          {!source && editable && needsSourceReview(current) && (
            <Typography variant="body2" data-testid="kyc-case-changes-no-source">
              {t.changesNoSource}
            </Typography>
          )}
        </Alert>
      )}

      <Paper
        component="nav"
        aria-label="Case sections"
        variant="outlined"
        sx={{
          px: 1.5,
          py: 0.75,
          display: "flex",
          gap: 0.75,
          flexWrap: "wrap",
          position: "sticky",
          top: { xs: 56, lg: 64 },
          zIndex: 3,
          bgcolor: "var(--rd-p-surface)",
        }}
      >
        {current.captured.map((section) => (
          <Button
            data-testid={`kyc-case-section-${testIdSuffix(section.key)}`}
            key={section.key}
            size="small"
            onClick={() => jumpToSection(section.key)}
            sx={{ textTransform: "none" }}
          >
            {section.title}
          </Button>
        ))}
        {current.captureContext && (
          <Button
            data-testid="kyc-case-capture-context"
            size="small"
            onClick={() => jumpToSection("captureContext")}
            sx={{ textTransform: "none" }}
          >
            Capture context
          </Button>
        )}
        <Button
          data-testid="kyc-case-documents"
          size="small"
          onClick={() => jumpToSection("documents")}
          sx={{ textTransform: "none" }}
        >
          Documents
        </Button>
        {editable && (
          <Button
            data-testid="kyc-case-decision"
            size="small"
            onClick={() => jumpToSection("decision")}
            sx={{ textTransform: "none" }}
          >
            Final decision
          </Button>
        )}
      </Paper>

      <Box
        data-testid="case-review-split"
        sx={{
          display: "grid",
          gridTemplateColumns: {
            xs: "minmax(0, 1fr)",
            lg: "minmax(0, 1fr) minmax(0, 1fr)",
          },
          gap: { xs: 2, lg: 2.5 },
          alignItems: "start",
        }}
      >
        {(isSplit || (desktop && viewer)) && (
          <Paper
            variant="outlined"
            data-testid="case-viewer-pane"
            sx={{
              ...panel,
              p: { xs: 1.5, sm: 2 },
              position: { lg: "sticky" },
              top: { lg: 68 },
              alignSelf: { lg: "start" },
              display: "flex",
              flexDirection: "column",
              gap: 1.5,
            }}
          >
            {!!current.documents.length && (
              <Box
                role="tablist"
                aria-label="Case documents"
                aria-orientation="horizontal"
                sx={{
                  display: "flex",
                  gap: 0.75,
                  flexWrap: "wrap",
                  pb: 0.5,
                  borderBottom: "1px solid var(--rd-p-border)",
                }}
              >
                {current.documents.map((file, index) => {
                  const selectedTab = viewer?.documentId === file.documentId;
                  const docDraft = decisionFor(file.documentId);
                  const isPdf = file.contentType === "application/pdf";
                  const isViewed = viewed.includes(file.documentId);
                  return (
                    <Button
                      data-testid="kyc-case-document"
                      key={file.documentId}
                      ref={(el) => {
                        tabRefs.current[index] = el;
                      }}
                      role="tab"
                      size="small"
                      aria-selected={selectedTab}
                      tabIndex={selectedTab || (!viewer && index === 0) ? 0 : -1}
                      variant={selectedTab ? "contained" : "outlined"}
                      onClick={() => selectDocument(file)}
                      onKeyDown={(event) =>
                        handleTabKeyDown(index, event as unknown as KeyboardEvent<HTMLDivElement>)
                      }
                      startIcon={
                        isPdf ? (
                          <PictureAsPdfOutlined fontSize="small" />
                        ) : (
                          <ImageOutlined fontSize="small" />
                        )
                      }
                      endIcon={
                        docDraft?.outcome === "approved" ? (
                          <CheckCircleOutlined fontSize="small" />
                        ) : docDraft?.outcome === "rejected" ? (
                          <CancelOutlined fontSize="small" />
                        ) : isViewed ? (
                          <VisibilityOutlined fontSize="small" />
                        ) : undefined
                      }
                      sx={{
                        textTransform: "none",
                        borderColor: selectedTab ? "var(--rd-p-primary)" : "var(--rd-p-border)",
                      }}
                    >
                      {file.label}
                    </Button>
                  );
                })}
              </Box>
            )}
            {viewer ? (
              <DocumentViewer
                key={viewer.documentId}
                inline
                api={api}
                caseId={current.reviewId}
                file={viewer}
                close={
                  isSplit
                    ? undefined
                    : () => {
                        setClosedPreview(true);
                        setViewer(undefined);
                      }
                }
                onLoaded={() => markViewed(viewer.documentId)}
              />
            ) : (
              <Typography color="text.secondary">
                {current.documents.length
                  ? "Select a document above to preview."
                  : "No documents are available."}
              </Typography>
            )}
            {!!current.documents.length && (
              <Stack
                direction="row"
                justifyContent="space-between"
                alignItems="center"
                gap={1}
                flexWrap="wrap"
              >
                <Typography variant="body2" color="text.secondary">
                  {viewer
                    ? viewed.includes(viewer.documentId)
                      ? "Opened by you"
                      : editable
                        ? "Open the document before approving"
                        : "Not opened by you yet"
                    : ""}
                </Typography>
                <Typography variant="body2" color="text.secondary">
                  {reviewedCount} of {current.documents.length} documents reviewed
                </Typography>
              </Stack>
            )}
          </Paper>
        )}

        <Stack gap={1.5} sx={{ minWidth: 0 }}>
          <Box component={expandFacts ? "div" : "details"}>
            {!expandFacts && (
              <Typography component="summary" fontWeight={600} sx={{ cursor: "pointer", py: 1 }}>
                Case facts
              </Typography>
            )}
            <Stack gap={1}>
              {current.captured.map((section) => {
                const manualAddress = isManualAddress(current, section);
                return (
                  <Accordion
                    key={section.key}
                    id={`section-${section.key}`}
                    variant="outlined"
                    disableGutters
                    expanded={!!expandedSections[section.key]}
                    onChange={(_, expanded) =>
                      setExpandedSections((prev) => ({ ...prev, [section.key]: expanded }))
                    }
                    sx={{
                      bgcolor: "var(--rd-p-surface)",
                      borderColor: "var(--rd-p-border)",
                      borderRadius: 1,
                      "&:before": { display: "none" },
                    }}
                  >
                    <AccordionSummary expandIcon={<ExpandMoreOutlined />}>
                      <Stack
                        direction="row"
                        alignItems="center"
                        justifyContent="space-between"
                        gap={1}
                        flexWrap="wrap"
                        sx={{ width: "100%", pr: 1 }}
                      >
                        <Typography component="h2" variant="h3">
                          {section.title}
                        </Typography>
                        {manualAddress && <StatusBadge status="pending" label="Entered manually" />}
                        {section.fields.some((field) =>
                          marks?.rejectedFields.has(fieldPath(section.key, field.key)),
                        ) ? (
                          <StatusBadge status="failed" label={t.markRejectedUnchanged} />
                        ) : (
                          section.fields.some((field) =>
                            marks?.changedFields.has(fieldPath(section.key, field.key)),
                          ) && <StatusBadge status="pending" label={t.markChanged} />
                        )}
                      </Stack>
                    </AccordionSummary>
                    <AccordionDetails sx={{ pt: 0 }}>
                      <Stack gap={1}>
                        {manualAddress && (
                          <Alert severity="info">
                            Check the entered state, district and tehsil against the address proof.
                          </Alert>
                        )}
                        <KeyValueList layout="grid" rows={markedRows(section, marks, t)} />
                      </Stack>
                    </AccordionDetails>
                  </Accordion>
                );
              })}
              <Box id="section-captureContext">
                <CaptureContextSection
                  captureContext={current.captureContext}
                  expanded={!!expandedSections.captureContext}
                  onToggle={(next) =>
                    setExpandedSections((prev) => ({ ...prev, captureContext: next }))
                  }
                />
              </Box>
            </Stack>
          </Box>

          <Stack gap={1} id="section-documents">
            <Stack
              direction="row"
              alignItems="center"
              justifyContent="space-between"
              gap={1}
              flexWrap="wrap"
            >
              <Typography component="h2" variant="h3">
                Documents
              </Typography>
              {!!current.documents.length && (
                <Typography color="text.secondary" role="status" variant="body2">
                  {reviewedCount} of {current.documents.length} documents reviewed
                </Typography>
              )}
            </Stack>
            {!current.documents.length && (
              <Typography color="text.secondary">No documents are available.</Typography>
            )}
            <Stack gap={1}>
              {current.documents.map((file) => {
                const selected = decisionFor(file.documentId);
                const draftDecision = draft[file.documentId];
                const isActiveDoc = viewer?.documentId === file.documentId;
                const change = marks?.documents.get(file.documentId);
                const locked = keptApproved(file.documentId);
                const remarkError = remarkErrors.includes(file.documentId);
                return (
                  <Paper
                    key={file.documentId}
                    variant="outlined"
                    data-testid={`kyc-doc-${file.documentId}`}
                    sx={{
                      ...panel,
                      p: { xs: 1.5, sm: 2 },
                      borderColor: isActiveDoc ? "var(--rd-p-primary)" : "var(--rd-p-border)",
                      ...(change === "unchanged" && { bgcolor: "var(--rd-fx-surface-raised)" }),
                      ...(change === "rejectedUnchanged" && { borderWidth: 2 }),
                    }}
                  >
                    <Stack gap={1}>
                      <Stack direction="row" gap={1.5} alignItems="flex-start">
                        <DocumentThumbnail
                          api={api}
                          caseId={current.reviewId}
                          file={file}
                          onOpen={() => selectDocument(file)}
                        />
                        <Stack gap={0.75} sx={{ minWidth: 0, flex: 1 }}>
                          <Stack
                            direction="row"
                            alignItems="center"
                            justifyContent="space-between"
                            gap={1}
                            flexWrap="wrap"
                          >
                            <Typography component="h3" variant="subtitle1">
                              {file.label}
                            </Typography>
                            <Typography variant="body2" color="text.secondary">
                              {locked
                                ? t.approvedBefore
                                : viewed.includes(file.documentId)
                                  ? "Opened by you"
                                  : editable
                                    ? "Open the document before approving"
                                    : "Not opened by you yet"}
                            </Typography>
                          </Stack>
                          {change && <DocumentChangeMark mark={change} text={t} />}
                          <Stack
                            direction="row"
                            role="group"
                            aria-label={file.label + (editable ? " decision" : " actions")}
                            gap={0.5}
                            flexWrap="wrap"
                          >
                            <Button
                              aria-label={`View document: ${file.label}`}
                              testId="kyc-doc-view"
                              size="small"
                              onClick={() => selectDocument(file)}
                            >
                              View document
                            </Button>
                            {locked && (
                              <>
                                <CaseBadge status="APPROVED" />
                                <Button
                                  size="small"
                                  testId="kyc-doc-review-again"
                                  aria-label={`${t.reviewAgain}: ${file.label}`}
                                  onClick={() =>
                                    setReviewAgain((previous) => [...previous, file.documentId])
                                  }
                                >
                                  {t.reviewAgain}
                                </Button>
                              </>
                            )}
                            {editable && !locked && (
                              <>
                                <Button
                                  size="small"
                                  testId="kyc-doc-approve"
                                  aria-pressed={selected?.outcome === "approved"}
                                  aria-label={`Approve ${file.label}`}
                                  variant={selected?.outcome === "approved" ? "outlined" : "text"}
                                  onClick={() => mark(file, "approved")}
                                  disabled={!viewed.includes(file.documentId)}
                                >
                                  Approve
                                </Button>
                                <Button
                                  size="small"
                                  testId="kyc-doc-reject"
                                  aria-pressed={selected?.outcome === "rejected"}
                                  aria-label={`Reject ${file.label}`}
                                  variant={selected?.outcome === "rejected" ? "outlined" : "text"}
                                  onClick={() => mark(file, "rejected")}
                                >
                                  Reject
                                </Button>
                              </>
                            )}
                            {canClassify && (
                              <Button
                                data-testid="kyc-case-doc-classify"
                                size="small"
                                onClick={() => setClassification(file)}
                              >
                                Change document type
                              </Button>
                            )}
                          </Stack>
                        </Stack>
                      </Stack>
                      {editable && selected?.outcome === "rejected" && (
                        <>
                          <ReasonSelect
                            label={`${file.label} rejection reason`}
                            testId="kyc-doc-reason"
                            reasons={offered(reasons, "document")}
                            value={draftDecision?.reasonCode ?? ""}
                            change={(code) =>
                              mark(file, "rejected", code as Reason["code"], draftDecision?.field)
                            }
                          />
                          <TextField
                            data-testid="kyc-doc-remark-field"
                            size="small"
                            label={`${file.label}: ${t.documentRemark}`}
                            value={draftDecision?.remark ?? ""}
                            onChange={(event) => note(file.documentId, event.target.value)}
                            error={remarkError}
                            helperText={remarkError ? t.remarkRejected : t.documentRemarkHint}
                            multiline
                            maxRows={3}
                            inputProps={{ maxLength: 300, "data-testid": "kyc-doc-remark" }}
                          />
                          {draftDecision?.reasonCode && documentSection[file.type] && (
                            <TextField
                              data-testid="kyc-case-doc-field"
                              select
                              size="small"
                              label={`${file.label} field to correct`}
                              value={draftDecision.field ?? ""}
                              onChange={(event) =>
                                mark(
                                  file,
                                  "rejected",
                                  draftDecision.reasonCode,
                                  event.target.value || undefined,
                                )
                              }
                            >
                              <MenuItem data-testid="kyc-case-doc-field-all" value="">
                                Whole document / no specific field
                              </MenuItem>
                              {(sectionFields[documentSection[file.type]] ?? []).map(
                                ({ key, label }) => (
                                  <MenuItem
                                    data-testid={`kyc-case-doc-field-option-${testIdSuffix(key)}`}
                                    key={key}
                                    value={key}
                                  >
                                    {label}
                                  </MenuItem>
                                ),
                              )}
                            </TextField>
                          )}
                        </>
                      )}
                      {file.status !== "pending" && (
                        <Stack direction="row" gap={1} alignItems="center" flexWrap="wrap">
                          <CaseBadge
                            status={file.status === "approved" ? "APPROVED" : "REJECTED"}
                          />
                          {file.reasonCode && (
                            <Typography variant="body2">
                              {file.reasonLabel?.[language] ?? file.reasonCode}
                            </Typography>
                          )}
                          {file.field && (
                            <Typography variant="body2" color="text.secondary">
                              Field: {file.field}
                            </Typography>
                          )}
                          {file.remark && (
                            <Typography variant="body2" data-testid="kyc-doc-saved-remark">
                              {t.remarkLabel}: {file.remark}
                            </Typography>
                          )}
                        </Stack>
                      )}
                    </Stack>
                  </Paper>
                );
              })}
            </Stack>
          </Stack>

          {editable && (
            <Paper
              id="section-decision"
              variant="outlined"
              data-testid="case-decision-bar"
              sx={{
                ...panel,
                p: { xs: 1.5, sm: 2 },
                position: { lg: "sticky" },
                bottom: { lg: 0 },
                zIndex: 2,
                bgcolor: "var(--rd-p-surface)",
                borderColor: "var(--rd-p-border)",
                boxShadow: "var(--rd-elevation-2)",
              }}
            >
              <Stack gap={1.25}>
                <Stack
                  direction="row"
                  alignItems="baseline"
                  justifyContent="space-between"
                  gap={1}
                  flexWrap="wrap"
                >
                  <Typography component="h2" variant="h3">
                    Final decision
                  </Typography>
                  <Typography variant="body2" color="text.secondary">
                    Review each document and enter a remark.
                  </Typography>
                </Stack>
                <TextField
                  data-testid="kyc-case-remark-field"
                  label="Final remark"
                  size="small"
                  value={remark}
                  onChange={(event) => {
                    setRemark(event.target.value);
                    setRemarkErrors((previous) => previous.filter((id) => id));
                  }}
                  error={remarkErrors.includes("")}
                  helperText={remarkErrors.includes("") ? t.remarkRejected : undefined}
                  required
                  multiline
                  minRows={1}
                  maxRows={3}
                  inputProps={{ maxLength: 500, "data-testid": "kyc-case-remark" }}
                />
                <TextField
                  data-testid="kyc-case-reject-reason-field"
                  select
                  label="Case rejection reason"
                  size="small"
                  SelectProps={{
                    SelectDisplayProps: {
                      "data-testid": "kyc-case-reject-reason",
                    } as React.HTMLAttributes<HTMLDivElement>,
                  }}
                  value={reasonCode}
                  onChange={(event) => {
                    const next = event.target.value as Reason["code"] | "";
                    setReason(next);
                    setReasonRetired(false);
                    if (!next) {
                      setCaseSection("");
                      setCaseField("");
                    }
                  }}
                >
                  <MenuItem data-testid="kyc-case-reject-reason-all" value="">
                    Select a reason
                  </MenuItem>
                  {offered(reasons, "case").map((reason) => (
                    <MenuItem
                      data-testid={`kyc-case-reject-reason-option-${reason.code.replaceAll("_", "-")}`}
                      key={reason.code}
                      value={reason.code}
                    >
                      {language === "hi" ? reason.labelHi : reason.labelEn}
                    </MenuItem>
                  ))}
                </TextField>
                {reasonCode && (
                  <TextField
                    data-testid="kyc-case-reject-section"
                    select
                    label={t.sectionToCorrect}
                    size="small"
                    value={caseSection}
                    onChange={(event) => {
                      setCaseSection(event.target.value);
                      setCaseField("");
                    }}
                  >
                    <MenuItem data-testid="kyc-case-reject-section-all" value="">
                      No specific section
                    </MenuItem>
                    {correctable.map(({ key, title }) => (
                      <MenuItem
                        data-testid={`kyc-case-reject-section-option-${key}`}
                        key={key}
                        value={key}
                      >
                        {sectionLabels[key] ?? title}
                      </MenuItem>
                    ))}
                  </TextField>
                )}
                {reasonCode && caseSection && (
                  <TextField
                    data-testid="kyc-case-reject-field"
                    select
                    label={t.fieldToCorrect}
                    size="small"
                    value={caseField}
                    onChange={(event) => setCaseField(event.target.value)}
                  >
                    <MenuItem data-testid="kyc-case-reject-field-all" value="">
                      Whole section / no specific field
                    </MenuItem>
                    {correctable
                      .find(({ key }) => key === caseSection)
                      ?.fields.map((field) => {
                        const path = correctionPath(fieldPath(caseSection, field.key));
                        return (
                          <MenuItem
                            data-testid={`kyc-case-reject-field-option-${testIdSuffix(path)}`}
                            key={path}
                            value={path}
                          >
                            {fieldLabel(field.key, field.label)}
                          </MenuItem>
                        );
                      })}
                  </TextField>
                )}
                <FormControlLabel
                  control={
                    <Checkbox
                      data-testid="kyc-case-terms"
                      size="small"
                      checked={acceptedTerms}
                      onChange={(event) => setAcceptedTerms(event.target.checked)}
                    />
                  }
                  label="I have read and I accept terms & conditions"
                />
                {!acceptedTerms && (
                  <Typography variant="caption" color="error" role="alert">
                    {m.termsRequired}
                  </Typography>
                )}
                <Typography
                  variant="caption"
                  color={reasonCode && !namesTarget ? "error" : "text.secondary"}
                  data-testid="kyc-case-reject-target-hint"
                >
                  {t.rejectNeedsTarget}
                </Typography>
                {reasonRetired && (
                  <Alert severity="warning" data-testid="kyc-case-reason-retired">
                    {t.reasonRetired}
                  </Alert>
                )}
                <Stack direction="row" gap={1} flexWrap="wrap">
                  <Button
                    variant="contained"
                    testId="kyc-case-approve"
                    disabled={!canApprove || submission.busy}
                    onClick={() => {
                      submission.clear();
                      setConfirmation({ outcome: "approved", clientRef: crypto.randomUUID() });
                    }}
                  >
                    Approve case
                  </Button>
                  <Button
                    variant="outlined"
                    testId="kyc-case-reject"
                    disabled={!canReject || submission.busy}
                    onClick={() => {
                      submission.clear();
                      setConfirmation({ outcome: "rejected", clientRef: crypto.randomUUID() });
                    }}
                  >
                    Reject case
                  </Button>
                </Stack>
              </Stack>
            </Paper>
          )}
          {decision && (
            <Paper variant="outlined" sx={panel}>
              <Stack gap={1}>
                <Typography component="h2" variant="h3">
                  Final decision
                </Typography>
                <KeyValueList
                  layout="grid"
                  rows={[
                    {
                      label: "Outcome",
                      value: statuses[decision.outcome === "approved" ? "APPROVED" : "REJECTED"],
                    },
                    { label: "Decided", value: dateTime(decision.decidedAt) },
                    ...(decision.reasonCode
                      ? [
                          {
                            label: "Reason",
                            value: decision.reasonLabel?.[language] ?? decision.reasonCode,
                          },
                        ]
                      : []),
                    ...(decision.field ? [{ label: "Field", value: decision.field }] : []),
                    { label: "Final remark", value: decision.remark },
                  ]}
                />
              </Stack>
            </Paper>
          )}
          {current.assistedBy && (
            <Paper variant="outlined" data-testid="kyc-case-assisted-by" sx={panel}>
              {current.assistedBy.status === "unknown" ? (
                <Typography variant="body2">{t.assistanceUnknown}</Typography>
              ) : (
                <Stack gap={0.5}>
                  <Typography component="h2" variant="h3">
                    {t.assistedTitle}
                  </Typography>
                  <Typography variant="body2">
                    {current.assistedBy.employeeName} ({current.assistedBy.employeeCode}) ·{" "}
                    {t.employeeStatus}: {sentenceCase(current.assistedBy.employeeStatus)} ·{" "}
                    {t.employeeManager}: {current.assistedBy.managerName ?? "—"}
                  </Typography>
                  <Typography variant="body2">
                    {t.leadCreated}: {dateTime(current.assistedBy.leadCreatedAt)}
                  </Typography>
                  {!!current.assistedBy.earlierHelpers.length && (
                    <Typography variant="body2">
                      {t.earlierHelpers}:{" "}
                      {current.assistedBy.earlierHelpers
                        .map(
                          ({ employeeName, employeeCode }) => `${employeeName} (${employeeCode})`,
                        )
                        .join(", ")}
                    </Typography>
                  )}
                </Stack>
              )}
            </Paper>
          )}
          {!!current.assignments.length && (
            <Paper variant="outlined" sx={panel}>
              <Typography component="h2" variant="h3">
                Assignment history
              </Typography>
              {current.assignments.map((assignment) => (
                <Typography key={`${assignment.at}:${assignment.officerId}`}>
                  {dateTime(assignment.at)} · {assignment.reason}
                </Typography>
              ))}
            </Paper>
          )}
        </Stack>
      </Box>
      {confirmation && (
        <Dialog
          open
          aria-labelledby={confirmationTitle}
          onClose={submission.busy ? undefined : () => setConfirmation(undefined)}
        >
          <DialogTitle id={confirmationTitle}>
            {confirmation.outcome === "approved" ? "Approve this case?" : "Reject this case?"}
          </DialogTitle>
          <DialogContent>
            <Stack gap={1}>
              <DialogContentText>
                The decision is final. The case and its document decisions will become read-only.
              </DialogContentText>
              {confirmation.outcome === "rejected" && allApproved && (
                <Alert severity="info">
                  All documents are marked approved. Confirm that you still want to reject this
                  case.
                </Alert>
              )}
              {!!carriedOver.length && (
                <Alert severity="info" data-testid="kyc-case-confirm-carried-over">
                  {t.carriedOver} {carriedOver.map((file) => file.label).join(", ")}
                </Alert>
              )}
              {!!unviewed.length && (
                <Alert severity="warning">
                  You have not opened: {unviewed.map((file) => file.label).join(", ")}. Confirm to
                  decide without viewing, or cancel and open them first.
                </Alert>
              )}
              {!!submission.error && <MutationError error={submission.error} reload={reload} />}
            </Stack>
          </DialogContent>
          <DialogActions>
            <Button
              data-testid="kyc-case-confirm-cancel"
              onClick={() => setConfirmation(undefined)}
              disabled={submission.busy}
            >
              {m.cancel}
            </Button>
            <Button
              variant="contained"
              testId="kyc-case-confirm-submit"
              onClick={decide}
              disabled={submission.busy}
            >
              Confirm decision
            </Button>
          </DialogActions>
        </Dialog>
      )}
      {viewer && !desktop && (
        <DocumentViewer
          key={viewer.documentId}
          api={api}
          caseId={current.reviewId}
          file={viewer}
          close={() => setViewer(undefined)}
          onLoaded={() => markViewed(viewer.documentId)}
        />
      )}
      {classification && (
        <ClassificationDialog
          api={api}
          detail={current}
          file={classification}
          close={() => setClassification(undefined)}
          reload={reload}
        />
      )}
      {reassign && (
        <ReassignDialog
          detail={current}
          api={api}
          reload={reload}
          close={() => setReassign(false)}
          saved={reload}
        />
      )}
    </Stack>
  );
}

function MutationError({ error, reload }: { error: unknown; reload: () => void }) {
  return (
    <RequestError
      error={error}
      retry={error instanceof ApiError && error.status === 409 ? reload : undefined}
    />
  );
}

export function ReassignDialog({
  detail,
  api,
  reload,
  close,
  saved,
}: {
  detail: Pick<CaseDetail, "reviewId" | "officer">;
  api: KycApi;
  reload: () => void;
  close: () => void;
  saved: () => void;
}) {
  const title = useId();
  const query = useQuery(api.officers);
  const submission = useSubmission();
  const [officerId, setOfficerId] = useState("");
  const [reason, setReason] = useState("");
  const available = query.data?.filter((officer) => officer.id !== detail.officer?.id);
  const fields = useFieldErrors<"officerId" | "reason">();

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!available?.length) return;
    const valid = fields.validate(() => ({
      officerId: available.some((officer) => officer.id === officerId)
        ? undefined
        : m.reassignOfficerRequired,
      reason: reason.trim() ? undefined : m.reassignReasonRequired,
    }));
    if (!valid) return;
    void submission.run(async () => {
      await api.reassign(detail.reviewId, {
        officerId,
        reason: reason.trim(),
      });
      showOutcome({
        severity: "success",
        title: "Case reassigned",
        message: "The KYC case was reassigned.",
      });
      saved();
    });
  }

  return (
    <Dialog
      open
      onClose={submission.busy ? undefined : close}
      aria-labelledby={title}
      fullWidth
      maxWidth="xs"
    >
      <Box ref={fields.formRef} component="form" noValidate onSubmit={submit} autoComplete="off">
        <DialogTitle id={title}>Reassign case</DialogTitle>
        <DialogContent dividers>
          <Stack gap={2}>
            {!!submission.error && <MutationError error={submission.error} reload={reload} />}
            {query.error ? (
              <RequestError error={query.error} retry={query.reload} />
            ) : !available ? (
              <Loading />
            ) : !available.length ? (
              <Typography>No other active officers are available.</Typography>
            ) : (
              <TextField
                data-testid="kyc-reassign-officer"
                select
                label="Officer"
                value={officerId}
                onChange={(event) => {
                  setOfficerId(event.target.value);
                  fields.clearError("officerId");
                }}
                required
                {...fields.fieldProps("officerId", { testId: "kyc-reassign-officer" })}
              >
                <MenuItem data-testid="kyc-reassign-officer-placeholder" value="" disabled>
                  Select an officer
                </MenuItem>
                {available.map((officer) => (
                  <MenuItem
                    data-testid="kyc-reassign-officer-option"
                    value={officer.id}
                    key={officer.id}
                  >
                    {officer.name}
                  </MenuItem>
                ))}
              </TextField>
            )}
            <TextField
              data-testid="kyc-reassign-reason-field"
              label="Reason"
              value={reason}
              onChange={(event) => {
                setReason(event.target.value);
                fields.clearError("reason");
              }}
              required
              {...fields.fieldProps("reason", { testId: "kyc-reassign-reason" })}
              multiline
              minRows={2}
              inputProps={{ maxLength: 500, "data-testid": "kyc-reassign-reason" }}
            />
          </Stack>
        </DialogContent>
        <DialogActions>
          <Button data-testid="kyc-reassign-cancel" onClick={close} disabled={submission.busy}>
            {m.cancel}
          </Button>
          <Button
            type="submit"
            variant="contained"
            testId="kyc-reassign-submit"
            disabled={submission.busy || !available?.length}
          >
            Confirm reassignment
          </Button>
        </DialogActions>
      </Box>
    </Dialog>
  );
}

function ClassificationDialog({
  api,
  detail,
  file,
  close,
  reload,
}: {
  api: KycApi;
  detail: CaseDetail;
  file: CaseDocument;
  close: () => void;
  reload: () => void;
}) {
  const title = useId();
  const submission = useSubmission();
  const [type, setType] = useState(file.type);
  const [clientRef, setClientRef] = useState(() => crypto.randomUUID());
  const valid = type !== file.type && /^[a-z][a-z0-9_]{0,63}$/.test(type);

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!valid) return;
    void submission.run(async () => {
      await api.classify({
        reviewId: detail.reviewId,
        documentId: file.documentId,
        body: { type, expectedVersion: detail.version, clientRef },
      });
      reload();
    });
  }

  return (
    <Dialog
      open
      onClose={submission.busy ? undefined : close}
      aria-labelledby={title}
      fullWidth
      maxWidth="xs"
    >
      <Box component="form" onSubmit={submit}>
        <DialogTitle id={title}>Change document type</DialogTitle>
        <DialogContent dividers>
          <Stack gap={2}>
            {!!submission.error && <MutationError error={submission.error} reload={reload} />}
            <TextField
              data-testid="kyc-doc-classify-type"
              select
              label="Document type"
              value={type}
              onChange={(event) => {
                setType(event.target.value);
                setClientRef(crypto.randomUUID());
                submission.clear();
              }}
              disabled={submission.busy}
              required
            >
              {Object.entries(documentTypeLabels).map(([code, label]) => (
                <MenuItem
                  data-testid={`kyc-doc-classify-option-${code.replaceAll("_", "-")}`}
                  key={code}
                  value={code}
                >
                  {label}
                </MenuItem>
              ))}
              {!documentTypeLabels[type] && (
                <MenuItem data-testid="kyc-doc-classify-current" value={type}>
                  {sentenceCase(type)}
                </MenuItem>
              )}
            </TextField>
          </Stack>
        </DialogContent>
        <DialogActions>
          <Button data-testid="kyc-doc-classify-cancel" onClick={close} disabled={submission.busy}>
            {m.cancel}
          </Button>
          <Button
            data-testid="kyc-doc-classify-submit"
            type="submit"
            variant="contained"
            disabled={!valid || submission.busy}
          >
            Save document type
          </Button>
        </DialogActions>
      </Box>
    </Dialog>
  );
}
