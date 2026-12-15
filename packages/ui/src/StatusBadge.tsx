import { Box } from "@mui/material";
import CheckCircleOutline from "@mui/icons-material/CheckCircleOutline";
import Schedule from "@mui/icons-material/Schedule";
import ErrorOutline from "@mui/icons-material/ErrorOutline";
import Undo from "@mui/icons-material/Undo";
import InfoOutlined from "@mui/icons-material/InfoOutlined";
import RemoveCircleOutline from "@mui/icons-material/RemoveCircleOutline";
import { cssVar } from "@rd/tokens";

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

/** Normalize a status code to one consistent Title-case word. */
export function statusLabel(status?: string | null): string {
  if (!status) return "Unknown";
  return STATUS_LABELS[status.trim().toLowerCase()] ?? "Unknown";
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
