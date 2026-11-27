import { cssVar } from "@rd/tokens";
import { useId, useState, type PropsWithChildren } from "react";
import MenuIcon from "@mui/icons-material/Menu";
import ShieldOutlined from "@mui/icons-material/ShieldOutlined";
import { Drawer, IconButton, Popover, useMediaQuery } from "@mui/material";
import { AppBar, Box, Button, Stack, ThemeModeSwitch, Toolbar, Typography } from "@rd/ui";
import { NavLink } from "react-router-dom";
import { messages as m } from "./messages";

export type PageLink = { path: string; label: string; tools?: boolean };

const navPill = {
  color: "inherit",
  whiteSpace: "nowrap",
  minHeight: 44,
  borderRadius: "var(--rd-fx-radius-pill)",
  "&:hover, &[aria-current=page], &[aria-expanded=true]": {
    bgcolor: "color-mix(in srgb, var(--rd-text-inverse) 12%, transparent)",
  },
} as const;

const panelLink = {
  color: "text.primary",
  justifyContent: "start",
  minHeight: 44,
  "&[aria-current=page]": {
    bgcolor: "var(--rd-fx-brand-soft)",
    color: "var(--rd-fx-brand-text)",
  },
} as const;

export function Frame({
  pages = [],
  signOut,
  signingOut,
  children,
}: PropsWithChildren<{ pages?: PageLink[]; signOut?: () => void; signingOut?: boolean }>) {
  const desktop = useMediaQuery("(min-width: 1024px)", { defaultMatches: true });
  const [drawer, setDrawer] = useState(false);
  const [tools, setTools] = useState<HTMLElement | null>(null);
  const navId = useId();
  const toolPages = pages.filter((page) => page.tools);
  const brand = (
    <Stack direction="row" alignItems="center" gap={0.75}>
      <ShieldOutlined aria-hidden="true" />
      <Typography component="span" fontWeight={700}>
        {m.app}
      </Typography>
    </Stack>
  );

  return (
    <Box sx={{ minHeight: "100dvh", pt: 1 }}>
      <AppBar
        position="sticky"
        sx={{
          top: 8,
          width: { xs: "calc(100% - 16px)", md: "calc(100% - 48px)" },
          maxWidth: 1392,
          mx: "auto",
          borderRadius: "22px",
          border: "1px solid var(--rd-fx-band-border)",
          bgcolor: cssVar("fx-band"),
          color: "var(--rd-text-inverse)",
          "& :focus-visible, & .Mui-focusVisible": { outlineColor: "var(--rd-text-inverse)" },
        }}
      >
        <Toolbar
          disableGutters
          sx={{ px: { xs: 1, md: 2 }, gap: 1, minHeight: { xs: 54, md: 64 } }}
        >
          {!desktop && !!pages.length && (
            <IconButton
              aria-label="Open navigation"
              aria-expanded={drawer}
              aria-controls={drawer ? navId : undefined}
              color="inherit"
              onClick={() => setDrawer(true)}
              sx={{ width: 44, height: 44 }}
            >
              <MenuIcon />
            </IconButton>
          )}
          <Box sx={{ mr: "auto" }}>{brand}</Box>
          {desktop && !!pages.length && (
            <Stack component="nav" aria-label="KYC navigation" direction="row" gap={0.5}>
              {pages
                .filter((page) => !page.tools)
                .map(({ path, label }) => (
                  <Button key={path} component={NavLink} to={path} sx={navPill}>
                    {label}
                  </Button>
                ))}
              {!!toolPages.length && (
                <Button
                  aria-expanded={Boolean(tools)}
                  aria-haspopup="dialog"
                  sx={navPill}
                  onClick={(event) => setTools(event.currentTarget)}
                >
                  Tools
                </Button>
              )}
            </Stack>
          )}
          <ThemeModeSwitch />
          {signOut && (
            <Button onClick={signOut} disabled={signingOut} sx={navPill}>
              {m.signOut}
            </Button>
          )}
        </Toolbar>
      </AppBar>
      <Popover
        open={desktop && Boolean(tools)}
        anchorEl={tools}
        onClose={() => setTools(null)}
        anchorOrigin={{ vertical: "bottom", horizontal: "left" }}
        PaperProps={{ role: "dialog", "aria-label": "KYC tools", sx: { p: 1, mt: 1 } }}
        TransitionProps={{ onEntering: (paper) => paper.querySelector("a")?.focus() }}
      >
        <Stack gap={0.5}>
          {toolPages.map(({ path, label }) => (
            <Button
              key={path}
              component={NavLink}
              to={path}
              sx={panelLink}
              onClick={() => setTools(null)}
            >
              {label}
            </Button>
          ))}
        </Stack>
      </Popover>
      <Drawer
        open={!desktop && drawer && !!pages.length}
        onClose={() => setDrawer(false)}
        PaperProps={{
          id: navId,
          role: "dialog",
          "aria-label": "KYC navigation",
          sx: { width: "min(280px, 85vw)" },
        }}
      >
        <Stack component="nav" aria-label="KYC navigation" gap={0.5} sx={{ p: 2 }}>
          <Button autoFocus onClick={() => setDrawer(false)} sx={{ alignSelf: "start" }}>
            Close navigation
          </Button>
          {pages.map(({ path, label }) => (
            <Button
              key={path}
              component={NavLink}
              to={path}
              sx={panelLink}
              onClick={() => setDrawer(false)}
            >
              {label}
            </Button>
          ))}
        </Stack>
      </Drawer>
      <Box
        component="main"
        sx={{
          width: "100%",
          maxWidth: 1440,
          mx: "auto",
          px: { xs: 2, sm: 3, lg: 4 },
          pt: { xs: 2, sm: 3 },
          pb: 3,
          minWidth: 0,
        }}
      >
        {children}
      </Box>
    </Box>
  );
}
