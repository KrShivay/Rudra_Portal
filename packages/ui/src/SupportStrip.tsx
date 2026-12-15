import { Box, Stack, Typography } from "@mui/material";
import { CopyButton } from "./CopyButton";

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

export function SupportStrip({ identity, occurredAt, version, build, requestId }: OutcomeSupport) {
  const lines = [
    ...(identity
      ? [
          `${identity.label ?? "Agent code"} ${identity.agentCode}`,
          ...(identity.maskedMobile ? [`Mobile ${identity.maskedMobile}`] : []),
        ]
      : []),
    `${istDateTime.format(occurredAt)} IST`,
    `App ${version} · Build ${build}`,
    ...(requestId ? [`Ref ${requestId}`] : []),
  ];

  return (
    <Box
      component="footer"
      aria-label="Support details"
      sx={{
        borderTop: 1,
        borderColor: "divider",
        bgcolor: "background.default",
        textAlign: "start",
        px: 2,
        py: 1.5,
      }}
    >
      <Stack direction="row" alignItems="start" flexWrap="wrap" gap={0.5}>
        <Box sx={{ flex: "1 1 12em", minWidth: 0, userSelect: "text", overflowWrap: "anywhere" }}>
          {lines.map((line) => (
            <Typography key={line} component="div" variant="body2" color="text.secondary">
              {line}
            </Typography>
          ))}
        </Box>
        <CopyButton label="Copy support details" text={lines.join("\n")} />
      </Stack>
    </Box>
  );
}
