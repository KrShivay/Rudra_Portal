import { Box } from "@mui/material";
import CheckCircleOutline from "@mui/icons-material/CheckCircleOutline";
import Schedule from "@mui/icons-material/Schedule";
import ErrorOutline from "@mui/icons-material/ErrorOutline";
import Undo from "@mui/icons-material/Undo";
import InfoOutlined from "@mui/icons-material/InfoOutlined";
import RemoveCircleOutline from "@mui/icons-material/RemoveCircleOutline";
import { cssVar } from "@rd/tokens";
import type { Language } from "./language";

const outcomes = {
  success: { label: "Success", icon: CheckCircleOutline },
  pending: { label: "Pending", icon: Schedule },
  failed: { label: "Failed", icon: ErrorOutline },
  reversed: { label: "Reversed", icon: Undo },
} as const;

const badges = {
  ...outcomes,
  info: { label: "Info", icon: InfoOutlined },
  neutral: { label: "Neutral", icon: RemoveCircleOutline },
} as const;

const STATUS_LABELS: Record<string, string> = {
  success: "Success",
  successful: "Success",
  completed: "Success",
  pending: "Pending",
  processing: "Pending",
  failed: "Failed",
  failure: "Failed",
  error: "Failed",
  reversed: "Reversed",
  active: "Active",
  enabled: "Active",
  inactive: "Inactive",
  disabled: "Inactive",
  info: "Info",
  neutral: "Neutral",
  unknown: "Unknown",
};

const hindiStatusLabels: Readonly<Record<string, string>> = {
  Success: "सफल",
  Pending: "लंबित",
  Failed: "विफल",
  Reversed: "वापस किया गया",
  Active: "सक्रिय",
  Inactive: "निष्क्रिय",
  Info: "जानकारी",
  Neutral: "सामान्य",
  Unknown: "अज्ञात",
};

/** Normalize a status code for display. */
export function statusLabel(status?: string | null, language: Language = "en"): string {
  const code = status?.trim().toLowerCase() ?? "";
  const label = Object.hasOwn(STATUS_LABELS, code) ? STATUS_LABELS[code] : "Unknown";
  return language === "hi" ? hindiStatusLabels[label] : label;
}

export type StatusBadgeProps = { status: keyof typeof badges; label?: string };
export type StatusPillProps = { status?: string | null };

export function StatusPill({ status }: StatusPillProps) {
  const outcome =
    status && Object.hasOwn(outcomes, status) ? (status as keyof typeof outcomes) : "pending";
  return <StatusBadge status={outcome} label={outcomes[outcome].label} />;
}

/** Also supports the operational labels used by profile, admin and receipt screens. */
export function StatusBadge({ status, label }: StatusBadgeProps) {
  const tone = Object.hasOwn(badges, status) ? status : "pending";
  const badge = badges[tone];
  const Icon = badge.icon;
  return (
    <Box
      component="span"
      sx={{
        display: "inline-flex",
        alignItems: "center",
        boxSizing: "border-box",
        gap: "5px",
        height: 22,
        paddingInline: "7px 9px",
        width: "fit-content",
        whiteSpace: "nowrap",
        border: "1px solid",
        borderColor: cssVar(`fx-status-${tone}-border`),
        borderRadius: cssVar("fx-radius-pill"),
        bgcolor: cssVar(`fx-status-${tone}-bg`),
        color: cssVar(`fx-status-${tone}-fg`),
        fontSize: cssVar("fx-type-caption"),
        fontWeight: 500,
      }}
    >
      <Icon aria-hidden="true" sx={{ fontSize: 13, flexShrink: 0 }} />
      {label ?? statusLabel(status)}
    </Box>
  );
}
