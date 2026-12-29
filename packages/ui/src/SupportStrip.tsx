import { useId, useState } from "react";
import { Box, Stack, Typography } from "@mui/material";
import ExpandMore from "@mui/icons-material/ExpandMore";
import { Button } from "./Button";
import { CopyButton } from "./CopyButton";
import { KeyValueList } from "./KeyValueList";
import { useLanguage } from "./language";
import { english, useUiMessages } from "./messages";

export type SupportIdentity = {
  agentCode: string;
  maskedMobile?: string;
  /** Full number, for the signed-in error dialog only. Never copied or printed. */
  mobile?: string;
  label?: string;
};
export type SupportHours = string | { en: string; hi?: string };
export type OutcomeSupport = {
  identity?: SupportIdentity;
  occurredAt: number;
  version: string;
  build: string;
  requestId?: string;
  hours?: SupportHours;
};

function resolveSupportHours(hours: SupportHours | undefined, language: "en" | "hi") {
  if (!hours) return undefined;
  return typeof hours === "string" ? hours : language === "hi" ? (hours.hi ?? hours.en) : hours.en;
}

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
  hours,
  testId = "support-details",
  summary = false,
}: OutcomeSupport & {
  testId?: string;
  /** Show who and when without opening the details (error dialog). */
  summary?: boolean;
}) {
  const { language } = useLanguage();
  const msg = useUiMessages();
  const [expanded, setExpanded] = useState(false);
  const detailsId = useId();
  const time = istDateTime.format(occurredAt);
  const lines = (labels: typeof english, lang: "en" | "hi") => {
    const resolvedHours = resolveSupportHours(hours, lang);
    const who = [
      ...(identity
        ? [
            `${identity.label ?? labels.agentCode} ${identity.agentCode}`,
            ...(identity.maskedMobile ? [`${labels.mobile} ${identity.maskedMobile}`] : []),
          ]
        : []),
      `${time} IST`,
    ];
    const technical = [
      `${labels.app} ${version} · ${labels.build} ${build}`,
      ...(requestId ? [`${labels.ref} ${requestId}`] : []),
      ...(resolvedHours ? [`${labels.hours} ${resolvedHours}`] : []),
    ];
    return { who, technical };
  };
  const copied = lines(english, "en");
  const shown = lines(msg, language);
  const mobile = identity?.mobile ?? identity?.maskedMobile;
  const ref = [summary ? undefined : identity?.agentCode, requestId?.slice(0, 8)]
    .filter(Boolean)
    .join(" · ");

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
      {summary && (
        <Box data-testid={`${testId}-summary`} sx={{ pt: 1, userSelect: "text" }}>
          <KeyValueList
            rows={[
              ...(identity
                ? [
                    { label: identity.label ?? msg.agentCode, value: identity.agentCode },
                    ...(mobile ? [{ label: msg.mobile, value: mobile }] : []),
                  ]
                : []),
              { label: msg.dateTime, value: `${time} IST` },
            ]}
          />
        </Box>
      )}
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
          text={[...copied.who, ...copied.technical].join("\n")}
          testId={`${testId}-copy`}
        />
        <Button
          size="small"
          aria-expanded={expanded}
          aria-controls={detailsId}
          onClick={() => setExpanded(!expanded)}
          testId={`${testId}-toggle`}
          endIcon={<ExpandMore sx={expanded ? { transform: "rotate(180deg)" } : undefined} />}
        >
          {expanded ? msg.hideDetails : msg.showDetails}
        </Button>
      </Stack>
      <Box id={detailsId} hidden={!expanded} sx={{ userSelect: "text", overflowWrap: "anywhere" }}>
        {expanded &&
          (summary ? shown.technical : [...shown.who, ...shown.technical]).map((line) => (
            <Typography key={line} component="div" variant="caption" color="text.secondary">
              {line}
            </Typography>
          ))}
      </Box>
    </Box>
  );
}
