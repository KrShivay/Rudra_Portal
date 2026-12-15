import { useId, type PropsWithChildren, type ReactNode } from "react";
import ChevronLeft from "@mui/icons-material/ChevronLeft";
import ChevronRight from "@mui/icons-material/ChevronRight";
import Close from "@mui/icons-material/Close";
import OpenInNewOutlined from "@mui/icons-material/OpenInNewOutlined";
import { Box, Drawer, IconButton, LinearProgress, Stack, Tooltip, Typography } from "@mui/material";
import { cssVar } from "@rd/tokens";
import { CopyButton } from "./CopyButton";

export type DetailDrawerProps = PropsWithChildren<{
  open: boolean;
  onClose: () => void;
  title: ReactNode;
  subtitle?: ReactNode;
  status?: ReactNode;
  width?: number | string;
  onPrev?: () => void;
  onNext?: () => void;
  hasPrev?: boolean;
  hasNext?: boolean;
  prevLabel?: string;
  nextLabel?: string;
  deepLinkHref?: string;
  deepLinkLabel?: string;
  copyLinkText?: string;
  copyLinkLabel?: string;
  footer?: ReactNode;
  loading?: boolean;
  closeLabel?: string;
}>;

/** Slide-over 640px detail drawer with Prev/Next queue stepping, focus trap, and deep-link support. */
export function DetailDrawer({
  open,
  onClose,
  title,
  subtitle,
  status,
  width = 640,
  onPrev,
  onNext,
  hasPrev = Boolean(onPrev),
  hasNext = Boolean(onNext),
  prevLabel = "Previous item",
  nextLabel = "Next item",
  deepLinkHref,
  deepLinkLabel = "Open full page",
  copyLinkText,
  copyLinkLabel = "Copy link",
  footer,
  loading = false,
  closeLabel = "Close drawer",
  children,
}: DetailDrawerProps) {
  const titleId = useId();
  const hasStepper = Boolean(onPrev || onNext);

  return (
    <Drawer
      anchor="right"
      open={open}
      onClose={onClose}
      PaperProps={{
        role: "dialog",
        "aria-modal": true,
        "aria-labelledby": titleId,
        sx: {
          width: { xs: "100%", sm: width },
          maxWidth: "100vw",
          display: "flex",
          flexDirection: "column",
          bgcolor: cssVar("fx-surface"),
          color: cssVar("fx-foreground"),
          borderLeft: `1px solid ${cssVar("fx-border")}`,
        },
      }}
    >
      {/* Header */}
      <Box
        sx={{
          px: { xs: 2, sm: 3 },
          py: 2,
          borderBottom: `1px solid ${cssVar("fx-border")}`,
          bgcolor: cssVar("fx-surface"),
          flexShrink: 0,
        }}
      >
        <Stack direction="row" alignItems="flex-start" justifyContent="space-between" gap={1.5}>
          <Box sx={{ minWidth: 0, flex: 1 }}>
            <Stack direction="row" alignItems="center" flexWrap="wrap" gap={1}>
              <Typography
                id={titleId}
                component="h2"
                variant="h6"
                sx={{ fontWeight: 700, overflowWrap: "anywhere" }}
              >
                {title}
              </Typography>
              {status}
            </Stack>
            {subtitle != null && (
              <Typography
                component="div"
                variant="body2"
                color="text.secondary"
                sx={{ mt: 0.25, overflowWrap: "anywhere" }}
              >
                {subtitle}
              </Typography>
            )}
          </Box>

          <Stack direction="row" alignItems="center" spacing={0.5} sx={{ flexShrink: 0 }}>
            {hasStepper && (
              <>
                <Tooltip title={prevLabel}>
                  <span>
                    <IconButton
                      size="small"
                      aria-label={prevLabel}
                      disabled={!hasPrev}
                      onClick={onPrev}
                    >
                      <ChevronLeft fontSize="small" />
                    </IconButton>
                  </span>
                </Tooltip>
                <Tooltip title={nextLabel}>
                  <span>
                    <IconButton
                      size="small"
                      aria-label={nextLabel}
                      disabled={!hasNext}
                      onClick={onNext}
                    >
                      <ChevronRight fontSize="small" />
                    </IconButton>
                  </span>
                </Tooltip>
              </>
            )}

            {copyLinkText && <CopyButton text={copyLinkText} label={copyLinkLabel} />}

            {deepLinkHref && (
              <Tooltip title={deepLinkLabel}>
                <IconButton
                  component="a"
                  href={deepLinkHref}
                  size="small"
                  aria-label={deepLinkLabel}
                >
                  <OpenInNewOutlined fontSize="small" />
                </IconButton>
              </Tooltip>
            )}

            <IconButton size="small" aria-label={closeLabel} onClick={onClose}>
              <Close fontSize="small" />
            </IconButton>
          </Stack>
        </Stack>
      </Box>

      {loading && <LinearProgress aria-label="Loading details" />}

      {/* Scrollable body */}
      <Box
        sx={{
          flex: 1,
          minHeight: 0,
          overflowY: "auto",
          px: { xs: 2, sm: 3 },
          py: 2.5,
        }}
      >
        {children}
      </Box>

      {/* Optional sticky footer */}
      {footer != null && (
        <Box
          sx={{
            px: { xs: 2, sm: 3 },
            py: 1.75,
            borderTop: `1px solid ${cssVar("fx-border")}`,
            bgcolor: cssVar("fx-surface"),
            flexShrink: 0,
          }}
        >
          {footer}
        </Box>
      )}
    </Drawer>
  );
}
