import type { PropsWithChildren } from "react";
import { useMediaQuery, useTheme } from "@mui/material";
import { Box, BrandPanel, DevPaletteSwitcher, PageHeader, Stack, ThemeModeSwitch } from "@rd/ui";
import { useOptionalAppConfig } from "@rd/platform";
import { LanguageSwitch } from "../LanguageSwitch";

export function AuthFrame({
  title,
  description,
  testId,
  children,
}: PropsWithChildren<{
  title: string;
  description?: string;
  testId?: string;
}>) {
  const devTools = useOptionalAppConfig()?.devTools === true;
  const mobile = useMediaQuery(useTheme().breakpoints.down("md"));
  const controls = (
    <Stack direction="row" alignItems="center" spacing={1}>
      <LanguageSwitch testId="signin-language-select" />
      <DevPaletteSwitcher enabled={devTools} />
      <ThemeModeSwitch />
    </Stack>
  );
  return (
    <Box
      sx={{
        minHeight: "100dvh",
        display: "grid",
        gridTemplateColumns: { xs: "1fr", md: "minmax(0, 5fr) minmax(0, 7fr)" },
        gridTemplateRows: { xs: "auto 1fr", md: "1fr" },
      }}
    >
      <BrandPanel actions={mobile ? controls : undefined} />
      <Box
        component="main"
        data-testid={testId}
        sx={{
          position: "relative",
          display: "grid",
          justifyItems: "center",
          alignItems: { xs: "start", md: "center" },
          px: { xs: 3, sm: 4 },
          pb: 5,
          pt: { xs: 4, md: 10 },
          bgcolor: "background.paper",
        }}
      >
        {!mobile && (
          <Box
            sx={{
              position: "absolute",
              top: 16,
              insetInlineEnd: 32,
            }}
          >
            {controls}
          </Box>
        )}
        <Stack spacing={3} sx={{ width: "100%", maxWidth: 400, minWidth: 0 }}>
          <PageHeader title={title} description={description} />
          {children}
        </Stack>
      </Box>
    </Box>
  );
}
