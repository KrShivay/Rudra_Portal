// eslint-disable-next-line @typescript-eslint/triple-slash-reference -- Include the asset declaration when apps compile UI source.
/// <reference path="./assets.d.ts" />

import { Box, Stack, Typography } from "@mui/material";
import { BRAND, cssVar, tokens } from "@rd/tokens";
import brandMark from "../../../assets/brand/brand-logo-mark.svg?raw";

export function PortalBrand({
  inverse = false,
  markSize = 36,
}: {
  inverse?: boolean;
  markSize?: number;
}) {
  return (
    <Stack direction="row" spacing={1.5} alignItems="center">
      <Box
        component="span"
        aria-hidden="true"
        sx={{
          flexShrink: 0,
          width: markSize,
          height: markSize,
          "& svg": { display: "block", width: "100%", height: "100%" },
        }}
        dangerouslySetInnerHTML={{ __html: brandMark }}
      />
      <Typography
        component="span"
        fontWeight={Number(tokens.fontWeight.semibold)}
        color={inverse ? cssVar("textInverse") : "text.primary"}
      >
        {BRAND.name}
      </Typography>
    </Stack>
  );
}

export function BrandPanel() {
  return (
    <Box
      component="header"
      sx={{
        position: "relative",
        isolation: "isolate",
        overflow: "hidden",
        display: "flex",
        flexDirection: "column",
        justifyContent: "space-between",
        gap: 6,
        px: { xs: 3, md: 6, lg: 8 },
        py: { xs: 2, md: 5 },
        color: cssVar("textInverse"),
        backgroundImage: `linear-gradient(145deg, ${cssVar("primaryDark")}, ${cssVar("primaryShadow")})`,
        "&::after": {
          content: '""',
          display: { xs: "none", md: "block" },
          position: "absolute",
          zIndex: -1,
          width: "min(50vw, 720px)",
          aspectRatio: "1",
          bottom: "-32%",
          right: "-35%",
          borderRadius: "50%",
          backgroundImage: `repeating-radial-gradient(circle, transparent 0 46px, ${cssVar("neutral0A200")} 47px 48px)`,
        },
      }}
    >
      <PortalBrand inverse />
      <Stack spacing={2} sx={{ display: { xs: "none", md: "flex" }, maxWidth: 400, mb: "16vh" }}>
        <Typography
          component="p"
          variant="h1"
          sx={{ fontSize: { md: "2.5rem", lg: "3rem" }, lineHeight: 1.15 }}
        >
          Agent portal
        </Typography>
        <Typography sx={{ maxWidth: "36ch", fontSize: "1.125rem", lineHeight: 1.5 }}>
          Recharge mobiles, collect bill payments and manage settlements in one place.
        </Typography>
      </Stack>
    </Box>
  );
}
