import { useLayoutEffect, useMemo, type PropsWithChildren } from "react";
import { CssBaseline, ThemeProvider as MuiThemeProvider, type PaletteMode } from "@mui/material";
import { createTheme } from "@mui/material/styles";
import { cssVar, fintech, fintechCssVariables, tokens } from "@rd/tokens";

const shared = fintech.shared;

/** Align digits in amounts, balances, dates and counts. */
export const tabularNumerals = {
  fontVariantNumeric: "tabular-nums",
  fontFeatureSettings: '"cv11", "ss01", "tnum"',
} as const;
export const monoSx = {
  fontFamily: '"JetBrains Mono Variable", ui-monospace, Menlo, monospace',
  fontSize: shared["type-caption"],
  letterSpacing: "-.01em",
  fontFeatureSettings: "normal",
} as const;

const { color, fontSize, fontWeight } = tokens;
const cardRadius = cssVar("fx-radius-card");
const controlRadius = cssVar("fx-radius-control");
const border = `1px solid ${cssVar("fx-border")}`;
const strongBorder = cssVar("fx-control-border");
const brandText = cssVar("fx-brand-text");
export const focusRing = {
  outline: `2px solid ${brandText}`,
  outlineOffset: 2,
};
const headings = { fontWeight: 600, lineHeight: 1.25 };

export function createPortalTheme(mode: PaletteMode = "light") {
  const c = fintech[mode];
  const dark = mode === "dark";
  const alertStatus = {
    error: "failed",
    warning: "pending",
    info: "info",
    success: "success",
  } as const;
  return createTheme({
    palette: {
      mode,
      contrastThreshold: 4.5,
      primary: { main: c.primary, dark: c["brand-hover"], contrastText: c["primary-foreground"] },
      secondary: {
        main: dark ? color.accentMuted : color.accent,
        contrastText: dark ? c.background : color.textInverse,
      },
      background: { default: c.background, paper: c.surface },
      text: { primary: c.foreground, secondary: c.muted, disabled: c["text-tertiary"] },
      action: { disabled: c["text-tertiary"], disabledBackground: c.track },
      divider: c.border,
      error: { main: c["status-failed-fg"] },
      success: { main: c["status-success-fg"] },
      warning: { main: c["status-pending-fg"] },
      info: { main: c["status-info-fg"] },
    },
    typography: {
      htmlFontSize: 16,
      fontSize: 14,
      fontFamily:
        '"Inter Variable", ui-sans-serif, system-ui, -apple-system, "Segoe UI", sans-serif',
      h1: {
        ...headings,
        fontSize: shared["type-page-title"],
        lineHeight: "2rem",
        letterSpacing: "-.02em",
      },
      h2: { ...headings, fontSize: fontSize["2xl"] },
      h3: { ...headings, fontSize: fontSize.xl },
      h4: { ...headings, fontSize: fontSize.lg },
      h5: { ...headings, fontSize: fontSize.lg },
      h6: { ...headings, fontSize: shared["type-section-title"], lineHeight: "1.5rem" },
      body1: { fontSize: shared["type-body"], lineHeight: "1.25rem" },
      body2: { fontSize: shared["type-small"], lineHeight: "1.125rem" },
      caption: { fontSize: shared["type-caption"], lineHeight: "1rem", fontWeight: 500 },
      button: { fontSize: shared["type-body"], fontWeight: 500, textTransform: "none" },
    },
    spacing: Number.parseInt(shared["space-1"], 10),
    shape: { borderRadius: Number.parseInt(shared["radius-control"], 10) },
    components: {
      MuiTextField: { defaultProps: { autoComplete: "off", variant: "outlined" } },
      MuiInputBase: { defaultProps: { autoComplete: "off" } },
      // MUI supplies autocomplete="off" on the native input via renderInput params.
      MuiAutocomplete: { defaultProps: { autoComplete: false } },
      MuiCssBaseline: {
        styleOverrides: {
          ":root": {
            ...fintechCssVariables(mode),
            colorScheme: mode,
            "--rd-primary-tint": dark ? color.primaryTintDark : color.primaryTint,
            "--rd-primary-shadow": color.primaryShadow,
            "--rd-primary-dark": color.primaryDark,
            "--rd-text-inverse": color.textInverse,
            "--rd-neutral-0-a200": color.neutral0A200,
            "--rd-indigo-a060": color.indigoA060,
            "--rd-indigo-a080": color.indigoA080,
          },
          body: tabularNumerals,
          kbd: {
            fontFamily: "inherit",
            fontSize: shared["type-caption"],
            border,
            borderRadius: tokens.radius.xs,
            paddingInline: 4,
          },
          ":focus-visible": focusRing,
          "@media (prefers-reduced-motion: reduce)": {
            "*, *::before, *::after": {
              animationDuration: "0.01ms !important",
              animationIterationCount: "1 !important",
              transitionDuration: "0.01ms !important",
              scrollBehavior: "auto !important",
            },
          },
        },
      },
      MuiButton: {
        defaultProps: { disableElevation: true },
        styleOverrides: {
          root: {
            minHeight: 44,
            borderRadius: controlRadius,
            paddingInline: 14,
            "&.Mui-focusVisible": focusRing,
          },
          sizeSmall: { minHeight: 36, paddingInline: 12, fontSize: shared["type-small"] },
          outlined: { borderColor: strongBorder },
          textPrimary: { color: brandText },
          outlinedPrimary: { color: brandText },
          containedPrimary: {
            "@media (hover: hover)": {
              "&:hover": { color: dark ? c.background : c["primary-foreground"] },
            },
          },
        },
      },
      MuiIconButton: {
        styleOverrides: { root: { minHeight: 36, minWidth: 36, "&.Mui-focusVisible": focusRing } },
      },
      MuiLink: {
        styleOverrides: {
          root: ({ ownerState }) => ({
            color: ownerState.color === "primary" ? brandText : undefined,
          }),
        },
      },
      MuiInputLabel: {
        styleOverrides: {
          root: {
            "&.Mui-focused:not(.Mui-error)": { color: brandText },
            "&.Mui-disabled": { color: cssVar("fx-text-tertiary") },
          },
        },
      },
      MuiOutlinedInput: {
        styleOverrides: {
          root: {
            minHeight: 44,
            borderRadius: cssVar("fx-radius-input"),
            "&.Mui-focused": { boxShadow: "none" },
            "&.Mui-focused:not(.Mui-error) .MuiOutlinedInput-notchedOutline": {
              borderColor: brandText,
            },
          },
          // The notched outline border indicates focus; the global :focus-visible ring on the
          // square inner input would stack outside it and cover the label and helper text.
          input: { padding: "12px", "&:focus-visible": { outline: "none", boxShadow: "none" } },
          notchedOutline: { borderColor: strongBorder },
        },
      },
      MuiPaper: {
        styleOverrides: {
          root: { backgroundImage: "none" },
          rounded: { borderRadius: cardRadius },
          outlined: { border },
          elevation: ({ ownerState }) => ({
            boxShadow: cssVar(
              ownerState.elevation && ownerState.elevation > 1
                ? "fx-elevation-sm"
                : "fx-elevation-none",
            ),
          }),
        },
      },
      MuiCard: { styleOverrides: { root: { border, boxShadow: cssVar("fx-elevation-xs") } } },
      MuiAppBar: { defaultProps: { color: "inherit", elevation: 0 } },
      MuiTabs: {
        styleOverrides: {
          root: {
            "&.rd-segmented-tabs": {
              maxWidth: "100%",
              minHeight: 0,
              padding: 4,
              border,
              borderRadius: controlRadius,
              backgroundColor: cssVar("fx-surface-raised"),
              "& .MuiTabs-indicator": { display: "none" },
              "& .MuiTab-root": {
                minWidth: 0,
                minHeight: 40,
                border: "1px solid transparent",
                borderRadius: controlRadius,
                color: cssVar("fx-muted"),
                "&.Mui-selected": {
                  color: cssVar("fx-foreground"),
                  backgroundColor: cssVar("fx-surface"),
                  borderColor: strongBorder,
                  boxShadow: cssVar("fx-elevation-xs"),
                },
                "&.Mui-focusVisible": { ...focusRing, outlineOffset: -3 },
              },
            },
          },
        },
      },
      MuiChip: {
        styleOverrides: {
          root: { borderRadius: cssVar("fx-radius-pill"), fontWeight: Number(fontWeight.semibold) },
        },
      },
      MuiTableCell: {
        styleOverrides: {
          root: {
            height: 44,
            boxSizing: "border-box",
            paddingBlock: 6,
            borderColor: cssVar("fx-border"),
          },
          sizeSmall: { height: 36, paddingBlock: 4 },
          head: {
            fontWeight: Number(fontWeight.bold),
            backgroundColor: cssVar("fx-surface-raised"),
          },
        },
      },
      MuiTableRow: {
        styleOverrides: {
          root: { "&.MuiTableRow-hover:hover": { backgroundColor: cssVar("fx-surface-raised") } },
        },
      },
      MuiAlert: {
        styleOverrides: {
          root: ({ ownerState, theme }) => {
            const status = alertStatus[ownerState.severity ?? "success"];
            const severity = ownerState.severity ?? "success";
            const filled = ownerState.variant === "filled";
            return {
              borderRadius: controlRadius,
              color: filled
                ? theme.palette[severity].contrastText
                : cssVar(`fx-status-${status}-fg`),
              backgroundColor: filled
                ? cssVar(`fx-status-${status}-fg`)
                : ownerState.variant === "outlined"
                  ? "transparent"
                  : cssVar(`fx-status-${status}-bg`),
              borderColor: cssVar(`fx-status-${status}-border`),
              "& .MuiAlert-icon": { color: "inherit", opacity: 1 },
            };
          },
        },
      },
      MuiDialog: { styleOverrides: { paper: { border, borderRadius: cardRadius } } },
      MuiTooltip: {
        styleOverrides: {
          tooltip: {
            backgroundColor: cssVar("fx-foreground"),
            color: cssVar("fx-surface"),
            borderRadius: controlRadius,
            fontSize: shared["type-caption"],
            ...tabularNumerals,
          },
          arrow: { color: cssVar("fx-foreground") },
        },
      },
      MuiMenu: {
        styleOverrides: {
          paper: {
            backgroundColor: cssVar("fx-surface"),
            backgroundImage: "none",
            border,
            borderRadius: cardRadius,
          },
        },
      },
      MuiMenuItem: {
        styleOverrides: { root: { minHeight: 44, "&.Mui-focusVisible": focusRing } },
      },
    },
  });
}

export function ThemeProvider({
  mode = "light",
  children,
}: PropsWithChildren<{ mode?: PaletteMode }>) {
  const theme = useMemo(() => createPortalTheme(mode), [mode]);
  useLayoutEffect(() => {
    const root = document.documentElement;
    root.toggleAttribute("data-rd-dark", mode === "dark");
    return () => {
      if (mode === "dark") root.removeAttribute("data-rd-dark");
    };
  }, [mode]);
  return (
    <MuiThemeProvider theme={theme}>
      <CssBaseline />
      {children}
    </MuiThemeProvider>
  );
}
