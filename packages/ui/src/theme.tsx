import { useLayoutEffect, useMemo, type PropsWithChildren } from "react";
import { CssBaseline, ThemeProvider as MuiThemeProvider, type PaletteMode } from "@mui/material";
import { alpha, createTheme as createMuiTheme } from "@mui/material/styles";
import {
  cssVar,
  fintech,
  fintechCssVariables,
  paletteCssVariables,
  palettes,
  tokens,
  type PaletteModeColors,
} from "@rd/tokens";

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

const { fontSize, fontWeight } = tokens;
const cardRadius = cssVar("fx-radius-card");
const controlRadius = cssVar("fx-radius-control");
const border = `1px solid var(--rd-p-border, ${cssVar("fx-border")})`;
const strongBorder = `var(--rd-p-border-strong, ${cssVar("fx-control-border")})`;
const brandText = `var(--rd-p-primary, ${cssVar("fx-brand-text")})`;
export const focusRing = {
  outline: `2px solid var(--rd-p-focus-ring, ${brandText})`,
  outlineOffset: 2,
};
const headings = { fontWeight: 600, lineHeight: 1.25 };

function resolveModeColors(
  mode: PaletteMode,
  brandColors?: Partial<PaletteModeColors>,
): PaletteModeColors {
  const base = {
    ...palettes.palettes[palettes.default][mode],
    ...palettes.semantic[mode],
  };
  return brandColors ? { ...base, ...brandColors } : base;
}

export function createTheme(brandColors?: Partial<PaletteModeColors>, mode: PaletteMode = "light") {
  const c = resolveModeColors(mode, brandColors);
  const dark = mode === "dark";
  const alertStatus = {
    error: "failed",
    warning: "pending",
    info: "info",
    success: "success",
  } as const;
  const defaultVars = {
    ...paletteCssVariables(palettes.default, mode),
    ...fintechCssVariables(mode),
    ...(brandColors
      ? Object.fromEntries(Object.entries(brandColors).map(([k, v]) => [`--rd-p-${k}`, v]))
      : {}),
  };
  return createMuiTheme({
    palette: {
      mode,
      contrastThreshold: 4.5,
      primary: { main: c.primary, dark: c["primary-hover"], contrastText: c["on-primary"] },
      secondary: { main: c.secondary, contrastText: c["on-secondary"] },
      background: { default: c.background, paper: c.surface },
      text: {
        primary: c["text-primary"],
        secondary: c["text-secondary"],
        disabled: c["disabled-text"],
      },
      action: {
        hover: alpha(c.primary, dark ? 0.08 : 0.04),
        selected: c["primary-subtle"],
        disabled: c["disabled-text"],
        disabledBackground: c["disabled-bg"],
        focus: alpha(c["focus-ring"], 0.16),
      },
      divider: c.border,
      error: { main: c.error, contrastText: dark ? c.background : c["navigation-active-text"] },
      success: { main: c.success, contrastText: dark ? c.background : c["navigation-active-text"] },
      warning: { main: c.warning, contrastText: dark ? c.background : c["navigation-active-text"] },
      info: { main: c.info, contrastText: dark ? c.background : c["navigation-active-text"] },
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
          ":where(:root)": {
            ...defaultVars,
            colorScheme: mode,
          },
          "*": {
            scrollbarColor: "var(--rd-p-border-strong) transparent",
            scrollbarWidth: "thin",
          },
          "*::-webkit-scrollbar": { width: 8, height: 8 },
          "*::-webkit-scrollbar-thumb": {
            backgroundColor: "var(--rd-p-border-strong)",
            borderRadius: 999,
          },
          "*::-webkit-scrollbar-track": { backgroundColor: "transparent" },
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
            "&.Mui-disabled": {
              color: "var(--rd-p-disabled-text)",
            },
          },
          sizeSmall: { minHeight: 36, paddingInline: 12, fontSize: shared["type-small"] },
          outlined: {
            borderColor: strongBorder,
            "&.Mui-disabled": {
              borderColor: "var(--rd-p-border)",
              color: "var(--rd-p-disabled-text)",
            },
          },
          textPrimary: {
            color: brandText,
            "@media (hover: hover)": {
              "&:hover": { backgroundColor: "var(--rd-p-primary-subtle)" },
            },
            "&:active": {
              backgroundColor:
                "color-mix(in srgb, var(--rd-p-primary-subtle) 80%, var(--rd-p-primary))",
            },
          },
          outlinedPrimary: {
            color: brandText,
            "@media (hover: hover)": {
              "&:hover": {
                backgroundColor: "var(--rd-p-primary-subtle)",
                borderColor: "var(--rd-p-primary)",
              },
            },
            "&:active": {
              backgroundColor:
                "color-mix(in srgb, var(--rd-p-primary-subtle) 80%, var(--rd-p-primary))",
            },
          },
          containedPrimary: {
            backgroundColor: "var(--rd-p-primary)",
            color: "var(--rd-p-on-primary)",
            "@media (hover: hover)": {
              "&:hover": {
                backgroundColor: "var(--rd-p-primary-hover)",
                color: "var(--rd-p-on-primary)",
              },
            },
            "&:active": {
              backgroundColor: "var(--rd-p-primary-pressed)",
            },
            "&.Mui-disabled": {
              backgroundColor: "var(--rd-p-disabled-bg)",
              color: "var(--rd-p-disabled-text)",
            },
          },
        },
      },
      MuiIconButton: {
        styleOverrides: {
          root: {
            minHeight: 36,
            minWidth: 36,
            "&.Mui-focusVisible": focusRing,
            "@media (hover: hover)": {
              "&:hover": { backgroundColor: "var(--rd-p-surface-subtle)" },
            },
            "&:active": { backgroundColor: "var(--rd-p-border)" },
            "&.Mui-disabled": { color: "var(--rd-p-disabled-text)" },
          },
        },
      },
      MuiLink: {
        styleOverrides: {
          root: ({ ownerState }) => ({
            color: ownerState.color === "primary" ? brandText : undefined,
          }),
        },
      },
      // Guidance under a disabled field still has to be readable.
      MuiFormHelperText: {
        styleOverrides: { root: { "&.Mui-disabled": { color: "var(--rd-fx-muted)" } } },
      },
      MuiInputLabel: {
        styleOverrides: {
          root: {
            "&.Mui-focused:not(.Mui-error)": { color: brandText },
            "&.Mui-error": { color: "var(--rd-p-error)" },
            "&.Mui-disabled": { color: "var(--rd-p-disabled-text)" },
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
            "&.Mui-error .MuiOutlinedInput-notchedOutline": {
              borderColor: "var(--rd-p-error)",
            },
            "&.Mui-disabled": {
              backgroundColor: "var(--rd-p-disabled-bg)",
              color: "var(--rd-p-disabled-text)",
            },
            "&.Mui-disabled .MuiOutlinedInput-notchedOutline": {
              borderColor: "var(--rd-p-border)",
            },
          },
          // The notched outline border indicates focus; the global :focus-visible ring on the
          // square inner input would stack outside it and cover the label and helper text.
          input: { padding: "12px", "&:focus-visible": { outline: "none", boxShadow: "none" } },
          notchedOutline: { borderColor: strongBorder },
        },
      },
      MuiSkeleton: {
        styleOverrides: {
          root: { backgroundColor: "var(--rd-p-surface-subtle)" },
        },
      },
      MuiCircularProgress: {
        styleOverrides: {
          colorPrimary: { color: "var(--rd-p-primary)" },
        },
      },
      MuiLinearProgress: {
        styleOverrides: {
          colorPrimary: { backgroundColor: "var(--rd-p-primary-subtle)" },
          barColorPrimary: { backgroundColor: "var(--rd-p-primary)" },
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
            backgroundColor: "var(--rd-p-text-primary)",
            color: "var(--rd-p-surface)",
            borderRadius: controlRadius,
            fontSize: shared["type-caption"],
            ...tabularNumerals,
          },
          arrow: { color: "var(--rd-p-text-primary)" },
        },
      },
      MuiSnackbarContent: {
        styleOverrides: {
          root: {
            backgroundColor: "var(--rd-p-text-primary)",
            color: "var(--rd-p-surface)",
            borderRadius: controlRadius,
          },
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
        styleOverrides: {
          root: {
            minHeight: 44,
            "&.Mui-focusVisible": focusRing,
            "&.Mui-selected": {
              backgroundColor: "var(--rd-p-primary-subtle)",
              color: "var(--rd-p-text-primary)",
            },
            "&.Mui-selected:hover": {
              backgroundColor: "var(--rd-p-primary-subtle)",
            },
          },
        },
      },
    },
  });
}

export function createPortalTheme(
  mode: PaletteMode = "light",
  brandColors?: Partial<PaletteModeColors>,
) {
  return createTheme(brandColors, mode);
}

export function ThemeProvider({
  mode = "light",
  brandColors,
  children,
}: PropsWithChildren<{ mode?: PaletteMode; brandColors?: Partial<PaletteModeColors> }>) {
  const theme = useMemo(() => createPortalTheme(mode, brandColors), [mode, brandColors]);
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
