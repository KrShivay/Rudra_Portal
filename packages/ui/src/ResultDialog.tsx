import { useId, type ReactNode } from "react";
import {
  Box,
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  SvgIcon,
  Typography,
} from "@mui/material";
import { formatInr } from "./home";
import { KeyValueList } from "./KeyValueList";
import { StatusBadge } from "./StatusBadge";
import { tabularNumerals } from "./theme";

export type ResultDialogProps = {
  open: boolean;
  status: "success" | "failed" | "pending";
  title: string;
  amount?: number;
  reference?: { label: string; value: string };
  message?: string;
  children?: ReactNode;
  size?: "default" | "wide";
  actions: Array<{
    label: string;
    onClick: () => void;
    variant?: "contained" | "outlined" | "text";
  }>;
  onClose: () => void;
};

const statuses = {
  success: { label: "Successful", color: "success.main", path: "m5 12 4.5 4.5L19 7" },
  failed: { label: "Failed", color: "error.main", path: "m7 7 10 10M17 7 7 17" },
  pending: {
    label: "Pending",
    color: "warning.main",
    path: "M12 7v5l3 2m6-2a9 9 0 1 1-18 0 9 9 0 1 1 18 0Z",
  },
} as const;

export function ResultDialog({
  open,
  status,
  title,
  amount,
  reference,
  message,
  children,
  size = "default",
  actions,
  onClose,
}: ResultDialogProps) {
  const titleId = useId();
  const { label, color, path } = statuses[status];
  return (
    <Dialog
      open={open}
      onClose={onClose}
      fullWidth
      maxWidth="sm"
      aria-labelledby={titleId}
      PaperProps={{ sx: { maxWidth: size === "default" ? 420 : undefined, textAlign: "center" } }}
    >
      <SvgIcon
        key={status}
        titleAccess={label}
        sx={{
          alignSelf: "center",
          mt: 3,
          fontSize: 72,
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
      <DialogTitle id={titleId}>{title}</DialogTitle>
      <Box aria-live="polite" sx={{ mb: 1.5 }}>
        <StatusBadge status={status} />
      </Box>
      {(amount !== undefined || reference || message || children != null) && (
        <DialogContent sx={{ display: "grid", gap: 1, overflowWrap: "anywhere" }}>
          {amount !== undefined && (
            <Typography variant="h2" component="p" sx={tabularNumerals}>
              {formatInr(amount)}
            </Typography>
          )}
          {reference && (
            <KeyValueList inline rows={[{ ...reference, copyText: reference.value }]} />
          )}
          {message && <Typography color="text.secondary">{message}</Typography>}
          {children}
        </DialogContent>
      )}
      <DialogActions
        sx={{ px: 3, pb: 3, gap: 1, justifyContent: "center", flexWrap: "wrap" }}
        disableSpacing
      >
        {actions.map(({ label, onClick, variant }, index) => (
          <Button
            key={label}
            variant={variant ?? (index === 0 ? "contained" : "outlined")}
            onClick={onClick}
          >
            {label}
          </Button>
        ))}
      </DialogActions>
    </Dialog>
  );
}
