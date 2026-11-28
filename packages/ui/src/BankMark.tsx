import { useState } from "react";
import { Box } from "@mui/material";
import { cssVar } from "@rd/tokens";
import { bankLogoUrl } from "./bank-logos";

const IGNORED_WORDS = new Set(["bank", "of", "the", "ltd", "limited", "co", "and"]);

function bankInitials(name: string): string {
  const words = name
    .trim()
    .split(/[\s.,/()&-]+/)
    .filter(Boolean);
  if (words.length === 0) return "BK";
  const significant = words.filter((word) => !IGNORED_WORDS.has(word.toLowerCase()));
  const source = significant.length > 0 ? significant : words;
  if (source.length === 1) return source[0]!.slice(0, 2).toUpperCase();
  return (source[0]![0]! + source[1]![0]!).toUpperCase();
}

export type BankMarkProps = {
  name: string;
  code?: string | null;
  size?: "small" | "medium";
};

const DIMENSIONS = {
  small: { px: 24, fontSize: "0.6875rem" },
  medium: { px: 32, fontSize: cssVar("fx-type-caption") },
} as const;

/** Decorative bank mark (logo image when registered, otherwise two-letter initials badge). */
export function BankMark({ name, code, size = "small" }: BankMarkProps) {
  const [brokenSrc, setBrokenSrc] = useState<string>();
  const logo = bankLogoUrl(name, code);
  const showLogo = Boolean(logo && brokenSrc !== logo);
  const { px, fontSize } = DIMENSIONS[size];

  return (
    <Box
      component="span"
      aria-hidden="true"
      sx={{
        display: "inline-flex",
        alignItems: "center",
        justifyContent: "center",
        flexShrink: 0,
        width: px,
        height: px,
        borderRadius: cssVar("fx-radius-control"),
        border: "1px solid",
        borderColor: showLogo ? cssVar("fx-border") : cssVar("fx-status-neutral-border"),
        bgcolor: showLogo ? cssVar("fx-surface") : cssVar("fx-status-neutral-bg"),
        color: cssVar("fx-status-neutral-fg"),
        fontSize,
        fontWeight: 600,
        lineHeight: 1,
        letterSpacing: "0.02em",
        overflow: "hidden",
        userSelect: "none",
      }}
    >
      {showLogo ? (
        <Box
          component="img"
          key={logo}
          src={logo}
          alt=""
          onError={() => setBrokenSrc(logo)}
          sx={{ width: "100%", height: "100%", objectFit: "contain", display: "block" }}
        />
      ) : (
        bankInitials(name)
      )}
    </Box>
  );
}
