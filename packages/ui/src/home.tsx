import type { PropsWithChildren, ReactNode } from "react";
import {
  Alert,
  Box,
  Button,
  Card,
  CardActionArea,
  Link,
  Stack,
  Typography,
  type SxProps,
  type Theme,
} from "@mui/material";
import { cssVar } from "@rd/tokens";
import { formatInr } from "./Amount";
import { Sparkline } from "./charts/Sparkline";
import { StatusBadge } from "./StatusBadge";
import { tabularNumerals } from "./theme";

export { formatInr } from "./Amount";

export type PageHeaderProps = {
  title: string;
  description?: string;
  subtitle?: ReactNode;
  status?: ReactNode;
  breadcrumbs?: ReactNode;
  actions?: ReactNode;
  tabs?: ReactNode;
  testId?: string;
};

/** Show the page title, navigation context and page-level actions. */
export function PageHeader({
  title,
  description,
  subtitle = description,
  status,
  breadcrumbs,
  actions,
  tabs,
  testId,
}: PageHeaderProps) {
  return (
    <Stack data-testid={testId} spacing={{ xs: 0.5, md: 1 }}>
      {breadcrumbs}
      <Stack
        direction={{ xs: "column", sm: "row" }}
        gap={{ xs: 0.5, md: 1 }}
        justifyContent="space-between"
      >
        <Box sx={{ minWidth: { xs: 0, md: "auto" } }}>
          <Stack direction="row" alignItems="center" flexWrap="wrap" gap={1.5}>
            <Typography
              component="h1"
              variant="h1"
              sx={(theme) => ({
                [theme.breakpoints.down("md")]: {
                  fontSize: "calc(var(--rd-fx-type-page-title) - 0.25rem)",
                  lineHeight: 1.2,
                },
              })}
            >
              {title}
            </Typography>
            {status}
          </Stack>
          {subtitle != null && (
            <Typography
              component="div"
              color="text.secondary"
              sx={(theme) =>
                typeof subtitle === "string"
                  ? {
                      [theme.breakpoints.down("md")]: {
                        overflow: "hidden",
                        textOverflow: "ellipsis",
                        whiteSpace: "nowrap",
                      },
                    }
                  : {}
              }
            >
              {subtitle}
            </Typography>
          )}
        </Box>
        {actions}
      </Stack>
      {tabs}
    </Stack>
  );
}

const deltaStyle = {
  up: { status: "success", arrow: "↑" },
  down: { status: "failed", arrow: "↓" },
  flat: { status: "neutral", arrow: "→" },
} as const;

export type StatCardTone = "neutral" | "info" | "success" | "pending" | "failed";

export type StatCardProps = {
  label: string;
  caption?: ReactNode;
  delta?: { value: string | number; direction: keyof typeof deltaStyle; label: string };
  sparkline?: readonly number[];
  loading?: boolean;
  actionLink?: { href: string; label: string };
  hint?: string;
  icon?: ReactNode;
  action?: ReactNode;
  compact?: boolean;
  tone?: StatCardTone;
  onClick?: () => void;
  href?: string;
  active?: boolean;
} & (
  | { value: string | number; amount?: never }
  | { amount: number; value?: never }
  | { loading: true; value?: never; amount?: never }
);

/** Display a KPI, optional trend and action. The amount prop formats rupees for existing callers. */
export function StatCard({
  label,
  value,
  amount,
  caption,
  delta,
  sparkline,
  loading,
  actionLink,
  hint,
  icon,
  action,
  compact = false,
  tone,
  onClick,
  href,
  active = false,
}: StatCardProps) {
  const showTrend = Boolean(sparkline && sparkline.length);
  const interactive = Boolean(onClick || href);

  const content = (
    <Stack
      spacing={compact ? 0.5 : 1}
      sx={
        compact && showTrend && !loading
          ? {
              display: "grid",
              gridTemplateColumns: "minmax(0, 1fr) minmax(0, 28%)",
              alignItems: "center",
              "& > *": { gridColumn: "1 / -1" },
              "& > p": { gridColumn: 1, gridRow: 2 },
              "& > figure": {
                gridColumn: 2,
                gridRow: 2,
                width: "100%",
                maxWidth: 84,
                justifySelf: "end",
              },
            }
          : undefined
      }
    >
      <Stack direction="row" spacing={1} alignItems="center">
        {icon}
        <Typography component="h2" variant="body2" color="text.secondary" fontWeight={600}>
          {label}
        </Typography>
      </Stack>
      {loading ? (
        <Skeleton sx={{ width: "55%", height: 36 }} />
      ) : (
        <>
          <Typography
            variant="h1"
            component="p"
            sx={{
              ...tabularNumerals,
              fontSize: compact ? "1.5rem" : cssVar("fx-type-numeric"),
              overflowWrap: "anywhere",
            }}
          >
            {amount === undefined ? value : formatInr(amount)}
          </Typography>
          {delta && (
            <StatusBadge
              status={deltaStyle[delta.direction].status}
              label={`${deltaStyle[delta.direction].arrow} ${delta.value} ${delta.label}`}
            />
          )}
          {(caption ?? hint) != null && (
            <Typography component="div" variant="caption" color="text.secondary">
              {caption ?? hint}
            </Typography>
          )}
          {sparkline && showTrend && <Sparkline label={`${label} trend`} data={sparkline} />}
        </>
      )}
      {actionLink && (
        <Link href={actionLink.href} sx={{ alignSelf: "start" }}>
          {actionLink.label}
        </Link>
      )}
      {action}
    </Stack>
  );

  return (
    <Card
      aria-busy={loading || undefined}
      sx={{
        p: interactive ? 0 : 2,
        minHeight: compact ? 112 : undefined,
        ...(tone && {
          borderLeft: `3px solid ${cssVar(`fx-status-${tone}-fg`)}`,
        }),
        ...(active && {
          borderColor: cssVar("fx-primary"),
          bgcolor: cssVar("fx-brand-soft"),
        }),
      }}
    >
      {href ? (
        <CardActionArea
          component="a"
          href={href}
          onClick={onClick}
          sx={{ p: 2, height: "100%", display: "block", textAlign: "start" }}
        >
          {content}
        </CardActionArea>
      ) : onClick ? (
        <CardActionArea
          onClick={onClick}
          aria-pressed={active || undefined}
          sx={{ p: 2, height: "100%", display: "block", textAlign: "start" }}
        >
          {content}
        </CardActionArea>
      ) : (
        content
      )}
    </Card>
  );
}

export function ServiceTile({
  label,
  icon,
  disabled,
  unavailableLabel = "Unavailable",
  onClick,
}: {
  label: string;
  icon: ReactNode;
  disabled?: boolean;
  unavailableLabel?: string;
  onClick: () => void;
}) {
  return (
    <Button
      variant="outlined"
      color="inherit"
      disabled={disabled}
      onClick={onClick}
      sx={{
        minWidth: 0,
        justifyContent: "flex-start",
        gap: 1.5,
        px: 1.5,
        py: 1.5,
        color: "text.primary",
        textAlign: "start",
        lineHeight: 1.25,
        bgcolor: "background.paper",
        "&.Mui-disabled": {
          color: "text.secondary",
          borderColor: "divider",
          bgcolor: "background.default",
          opacity: 0.75,
        },
      }}
    >
      <Box
        aria-hidden
        sx={{
          display: "grid",
          placeItems: "center",
          width: 40,
          height: 40,
          borderRadius: 1,
          flexShrink: 0,
          color: disabled ? "text.secondary" : "primary.main",
          bgcolor: disabled ? "background.default" : cssVar("primaryTint"),
        }}
      >
        {icon}
      </Box>
      <Box component="span" sx={{ overflowWrap: "anywhere" }}>
        {label}
        {disabled && (
          <Typography component="span" variant="caption" display="block">
            {unavailableLabel}
          </Typography>
        )}
      </Box>
    </Button>
  );
}

export type EmptyStateProps = PropsWithChildren<{
  title: string;
  description?: ReactNode;
  action?: ReactNode;
  actionLabel?: string;
  onAction?: () => void;
  testId?: string;
}>;

export function EmptyState({
  title,
  description,
  action,
  actionLabel,
  onAction,
  children,
  testId,
}: EmptyStateProps) {
  const body = description ?? children;
  return (
    <Stack
      spacing={0.5}
      data-testid={testId}
      sx={{ alignItems: "center", textAlign: "center", px: 2, py: 4 }}
    >
      <Typography component="p" fontWeight={700}>
        {title}
      </Typography>
      {body && (
        <Typography variant="body2" color="text.secondary">
          {body}
        </Typography>
      )}
      {description && children}
      {action ? (
        <Box sx={{ pt: 1 }}>{action}</Box>
      ) : (
        actionLabel &&
        onAction && (
          <Box sx={{ pt: 1 }}>
            <Button
              variant="contained"
              onClick={onAction}
              data-testid={testId ? `${testId}-action` : undefined}
            >
              {actionLabel}
            </Button>
          </Box>
        )
      )}
    </Stack>
  );
}

export function ErrorState({
  title,
  children,
  onRetry,
}: PropsWithChildren<{
  title: string;
  onRetry: () => void;
}>) {
  return (
    <Alert severity="error" variant="outlined">
      <Stack spacing={1} sx={{ alignItems: "flex-start" }}>
        <Typography component="p" fontWeight={700}>
          {title}
        </Typography>
        {children}
        <Button variant="outlined" onClick={onRetry}>
          Try again
        </Button>
      </Stack>
    </Alert>
  );
}

export function Skeleton({ sx }: { sx?: SxProps<Theme> }) {
  return (
    <Box
      aria-hidden
      sx={[{ bgcolor: cssVar("primaryTint"), borderRadius: 1 }, ...(Array.isArray(sx) ? sx : [sx])]}
    />
  );
}
