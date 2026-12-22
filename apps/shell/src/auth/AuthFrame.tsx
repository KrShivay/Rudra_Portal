import type { PropsWithChildren } from "react";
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
  return (
    <Box
      sx={{
        minHeight: "100dvh",
        display: "grid",
        gridTemplateColumns: { xs: "1fr", md: "minmax(0, 5fr) minmax(0, 7fr)" },
        gridTemplateRows: { xs: "auto 1fr", md: "1fr" },
      }}
    >
      <BrandPanel />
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
          pt: { xs: 9, md: 10 },
          bgcolor: "background.paper",
        }}
      >
        <Stack
          direction="row"
          alignItems="center"
          spacing={1}
          sx={{ position: "absolute", top: 2, insetInlineEnd: { xs: 16, md: 32 } }}
        >
          <LanguageSwitch testId="signin-language-select" />
          <DevPaletteSwitcher enabled={devTools} />
          <ThemeModeSwitch />
        </Stack>
        <Stack spacing={3} sx={{ width: "100%", maxWidth: 400, minWidth: 0 }}>
          <PageHeader title={title} description={description} />
          {children}
        </Stack>
      </Box>
    </Box>
  );
}
