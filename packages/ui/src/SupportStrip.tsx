import { useId, useState } from "react";
import { Box, Stack, Typography } from "@mui/material";
import { Button } from "./Button";
import { CopyButton } from "./CopyButton";
import { english, useUiMessages } from "./messages";

export type SupportIdentity = { agentCode: string; maskedMobile?: string; label?: string };
export type OutcomeSupport = {
  identity?: SupportIdentity;
  occurredAt: number;
  version: string;
  build: string;
  requestId?: string;
};

const istDateTime = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Asia/Kolkata",
  day: "2-digit",
  month: "short",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
  hourCycle: "h23",
});

export function SupportStrip({
  identity,
  occurredAt,
  version,
  build,
  requestId,
  testId = "support-details",
}: OutcomeSupport & { testId?: string }) {
  const msg = useUiMessages();
  const [expanded, setExpanded] = useState(false);
  const detailsId = useId();
  const time = istDateTime.format(occurredAt);
  const lines = (labels: typeof english) => [
    ...(identity
      ? [
          `${identity.label ?? labels.agentCode} ${identity.agentCode}`,
          ...(identity.maskedMobile ? [`${labels.mobile} ${identity.maskedMobile}`] : []),
        ]
      : []),
    `${time} IST`,
    `${labels.app} ${version} · ${labels.build} ${build}`,
    ...(requestId ? [`${labels.ref} ${requestId}`] : []),
  ];
  const ref = [identity?.agentCode, requestId?.slice(0, 8)].filter(Boolean).join(" · ");

  return (
    <Box
      component="footer"
      aria-label="Support details"
      data-testid={testId}
      sx={{
        borderTop: 1,
        borderColor: "divider",
        bgcolor: "background.default",
        textAlign: "start",
        px: 2,
        py: 0.5,
        "@media print": { display: "none" },
      }}
    >
      <Stack direction="row" alignItems="center" gap={0.5}>
        {ref && (
          <Typography
            variant="caption"
            color="text.secondary"
            noWrap
            sx={{ minWidth: 0, userSelect: "text" }}
          >
            {msg.ref} {ref}
          </Typography>
        )}
        <CopyButton
          label={msg.copySupportDetails}
          text={lines(english).join("\n")}
          testId={`${testId}-copy`}
        />
        <Button
          size="small"
          aria-expanded={expanded}
          aria-controls={detailsId}
          onClick={() => setExpanded(!expanded)}
          testId={`${testId}-toggle`}
        >
          {msg.details}
        </Button>
      </Stack>
      <Box id={detailsId} hidden={!expanded} sx={{ userSelect: "text", overflowWrap: "anywhere" }}>
        {expanded &&
          lines(msg).map((line) => (
            <Typography key={line} component="div" variant="caption" color="text.secondary">
              {line}
            </Typography>
          ))}
      </Box>
    </Box>
  );
}
