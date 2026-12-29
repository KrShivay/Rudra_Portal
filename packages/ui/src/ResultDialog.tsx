import { useId, type ReactNode } from "react";
import {
  Box,
  Button,
  DialogActions,
  DialogContent,
  DialogTitle,
  IconButton,
  SvgIcon,
  Typography,
} from "@mui/material";
import Close from "@mui/icons-material/Close";
import { Dialog } from "./Dialog";
import { formatInr } from "./Amount";
import { KeyValueList } from "./KeyValueList";
import { useLanguage } from "./language";
import { useUiMessages } from "./messages";
import { StatusBadge, statusLabel } from "./StatusBadge";
import { SupportStrip, type OutcomeSupport } from "./SupportStrip";
import { tabularNumerals } from "./theme";

export type ResultDialogProps = {
  open: boolean;
  testId?: string;
  status: "success" | "failed" | "pending";
  title: string;
  amount?: number;
  reference?: { label: string; value: string };
  message?: string;
  support?: OutcomeSupport;
  /** Request outcome dialog: compact, closed by a neutral × instead of a footer button. */
  alert?: boolean;
  children?: ReactNode;
  size?: "default" | "wide";
  actions: Array<{
    /** Stable kebab-case action suffix used when the dialog has a test ID. */
    id?: string;
    label: string;
    disabled?: boolean;
    onClick: () => void;
    variant?: "contained" | "outlined" | "text";
  }>;
  onClose: () => void;
};

const statuses = {
  success: { color: "success.main", path: "m5 12 4.5 4.5L19 7" },
  failed: { color: "error.main", path: "m7 7 10 10M17 7 7 17" },
  pending: {
    color: "warning.main",
    path: "M12 7v5l3 2m6-2a9 9 0 1 1-18 0 9 9 0 1 1 18 0Z",
  },
} as const;

export function ResultDialog({
  open,
  testId,
  status,
  title,
  amount,
  reference,
  message,
  support,
  alert = false,
  children,
  size = "default",
  actions,
  onClose,
}: ResultDialogProps) {
  const { language } = useLanguage();
  const msg = useUiMessages();
  const titleId = useId();
  const messageId = useId();
  const primaryAction = actions.findIndex(({ disabled }) => !disabled);
  const { color, path } = statuses[status];
  const label = status === "success" ? msg.successful : statusLabel(status, language);
  return (
    <Dialog
      open={open}
      testId={testId}
      onClose={onClose}
      fullWidth
      maxWidth="sm"
      aria-labelledby={titleId}
      aria-describedby={message ? messageId : undefined}
      scroll={support ? "body" : "paper"}
      PaperProps={{
        ...(alert ? { role: "alertdialog", "aria-modal": true } : {}),
        sx: {
          maxWidth: size === "default" ? 420 : undefined,
          ...(alert ? { overflowWrap: "anywhere" } : {}),
          ...(support ? { m: 2, width: "calc(100% - 32px)" } : {}),
        },
      }}
    >
      {alert && (
        <IconButton
          aria-label={msg.close}
          data-testid={testId ? `${testId}-close` : undefined}
          autoFocus={primaryAction === -1}
          onClick={onClose}
          sx={{ position: "absolute", top: 4, right: 4, width: 44, height: 44 }}
        >
          <Close fontSize="small" />
        </IconButton>
      )}
      <SvgIcon
        key={status}
        titleAccess={label}
        sx={{
          alignSelf: "center",
          mx: "auto",
          mt: alert ? 2 : 3,
          fontSize: alert ? 48 : 72,
          color,
          "@media (prefers-reduced-motion: no-preference)": {
            ...(status === "success"
              ? {
                  "& path": { strokeDasharray: 1, animation: "rd-result-tick 450ms ease-out both" },
                }
              : {
                  animation:
                    status === "pending"
                      ? "rd-result-spin 2.4s linear infinite"
                      : "rd-result-cross 250ms both",
                }),
          },
          "@keyframes rd-result-tick": {
            from: { strokeDashoffset: 1 },
          },
          "@keyframes rd-result-spin": { to: { transform: "rotate(360deg)" } },
          "@keyframes rd-result-cross": {
            from: { opacity: 0 },
          },
        }}
      >
        <path
          d={path}
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
          pathLength="1"
        />
      </SvgIcon>
      <DialogTitle
        id={titleId}
        sx={{ textAlign: "center", ...(alert ? { pt: 0.5, pb: 0.5 } : {}) }}
      >
        {title}
      </DialogTitle>
      <Box aria-live="polite" sx={{ mb: alert ? 0.5 : 1.5, textAlign: "center" }}>
        <StatusBadge status={status} />
      </Box>
      {(amount !== undefined || reference || message || children != null) && (
        <DialogContent
          sx={{ display: "grid", gap: 1, overflowWrap: "anywhere", ...(alert ? { pb: 2 } : {}) }}
        >
          {amount !== undefined && (
            <Typography variant="h2" component="p" sx={{ ...tabularNumerals, textAlign: "center" }}>
              {formatInr(amount)}
            </Typography>
          )}
          {reference && <KeyValueList rows={[{ ...reference, copyText: reference.value }]} />}
          {message && (
            <Typography
              id={messageId}
              color="text.secondary"
              sx={{
                ...(support ? { whiteSpace: "pre-wrap", overflowWrap: "anywhere" } : {}),
                ...(alert ? { textAlign: "center" } : {}),
              }}
            >
              {message}
            </Typography>
          )}
          {children}
        </DialogContent>
      )}
      {actions.length > 0 && (
        <DialogActions
          sx={{
            px: 3,
            pt: alert ? 0 : undefined,
            pb: alert ? 2 : 3,
            gap: 1,
            justifyContent: "center",
            flexWrap: "wrap",
          }}
          disableSpacing
        >
          {actions.map(({ id, label, onClick, variant, disabled }, index) => (
            <Button
              key={label}
              data-testid={testId ? `${testId}-${id ?? `action-${index}`}` : undefined}
              variant={variant ?? (index === primaryAction ? "contained" : "outlined")}
              disabled={disabled}
              autoFocus={alert && index === primaryAction}
              onClick={onClick}
            >
              {label}
            </Button>
          ))}
        </DialogActions>
      )}
      {support && <SupportStrip {...support} summary={alert} />}
    </Dialog>
  );
}
