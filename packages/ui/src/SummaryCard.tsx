import { useId, type ReactNode } from "react";
import { Avatar, Box, Button, Stack, Typography } from "@mui/material";
import PersonOutline from "@mui/icons-material/PersonOutline";
import { cssVar } from "@rd/tokens";
import { StatusBadge } from "./StatusBadge";

export type SummaryCardProps = {
  title: string;
  name: string;
  detail?: ReactNode;
  onChange(): void;
  avatarSrc?: string;
  initials?: string;
  avatar?: ReactNode;
  changeDisabled?: boolean;
  verified?: boolean;
  verifiedLabel?: string;
  testId?: string;
};

export function SummaryCard({
  title,
  name,
  detail,
  onChange,
  avatarSrc,
  initials,
  avatar,
  changeDisabled,
  verified,
  verifiedLabel = "Verified",
  testId,
}: SummaryCardProps) {
  const titleId = useId();
  return (
    <Stack
      component="section"
      aria-labelledby={titleId}
      data-testid={testId}
      sx={{
        gap: { xs: 0.5, sm: "10px" },
        padding: { xs: cssVar("fx-space-1"), sm: "14px 16px" },
        border: "1px solid",
        borderColor: cssVar("fx-border"),
        borderRadius: cssVar("fx-radius-tile"),
        bgcolor: cssVar("fx-surface-raised"),
      }}
    >
      <Stack direction="row" alignItems="center" justifyContent="space-between">
        <Typography
          id={titleId}
          component="h2"
          variant="caption"
          color={cssVar("fx-text-tertiary")}
        >
          {title}
        </Typography>
        <Button
          type="button"
          size="small"
          aria-label={`Change ${title}`}
          disabled={changeDisabled}
          onClick={onChange}
          data-testid={testId ? `${testId}-change` : undefined}
          sx={{ minWidth: 0, minHeight: 24, padding: 0, fontSize: cssVar("fx-type-caption") }}
        >
          Change
        </Button>
      </Stack>
      <Stack direction="row" alignItems="center" gap={{ xs: 1, sm: "12px" }}>
        <Avatar
          aria-hidden="true"
          alt=""
          src={avatarSrc}
          sx={{
            width: { xs: 28, sm: 38 },
            height: { xs: 28, sm: 38 },
            fontSize: cssVar("fx-type-small"),
            fontWeight: 600,
            bgcolor: cssVar("fx-surface"),
            color: cssVar("fx-muted"),
            border: "1px solid",
            borderColor: cssVar("fx-border"),
          }}
        >
          {avatar ?? (initials || <PersonOutline fontSize="small" />)}
        </Avatar>
        <Box sx={{ minWidth: 0, overflowWrap: "anywhere" }}>
          <Typography sx={{ fontSize: "0.9375rem", fontWeight: 600 }}>{name}</Typography>
          {detail != null && (
            <Typography component="div" variant="body2" color="text.secondary">
              {detail}
            </Typography>
          )}
        </Box>
      </Stack>
      {verified && <StatusBadge status="success" label={verifiedLabel} />}
    </Stack>
  );
}
