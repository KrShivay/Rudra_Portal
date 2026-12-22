import { useId, useState } from "react";
import { Box, Button, IconButton, Popover, Stack, Tooltip, Typography } from "@mui/material";
import { useTheme } from "@mui/material/styles";
import PaletteOutlined from "@mui/icons-material/PaletteOutlined";
import { PALETTE_IDS, palettes, type PaletteId } from "@rd/tokens";

const DEV_PALETTE_KEY = "rd-dev-palette";

function readDevPalette(): PaletteId | null {
  if (typeof document === "undefined") return null;
  const fromAttr = document.documentElement.dataset.rdPalette;
  if (fromAttr && fromAttr in palettes.palettes) return fromAttr as PaletteId;
  try {
    const saved = window.localStorage.getItem(DEV_PALETTE_KEY);
    return saved && saved in palettes.palettes ? (saved as PaletteId) : null;
  } catch {
    return null;
  }
}

function clearInlinePaletteOverrides(root: HTMLElement) {
  const keys = [
    ...Object.keys(palettes.palettes[palettes.default].light),
    ...Object.keys(palettes.semantic.light),
  ];
  for (const key of keys) {
    root.style.removeProperty(`--rd-p-${key}`);
  }
}

export function DevPaletteSwitcher({ enabled = false }: { enabled?: boolean }) {
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  const [selected, setSelected] = useState<PaletteId | null>(readDevPalette);
  const id = useId();
  const muiMode = useTheme().palette.mode;

  if (!enabled || process.env.NODE_ENV === "production") {
    return null;
  }

  function applyPreset(presetId: PaletteId) {
    const root = document.documentElement;
    clearInlinePaletteOverrides(root);
    root.dataset.rdPalette = presetId;
    setSelected(presetId);
    try {
      window.localStorage.setItem(DEV_PALETTE_KEY, presetId);
    } catch {
      // Ignore storage errors.
    }
  }

  function resetPreset() {
    const root = document.documentElement;
    delete root.dataset.rdPalette;
    setSelected(null);
    try {
      window.localStorage.removeItem(DEV_PALETTE_KEY);
    } catch {
      // Ignore storage errors.
    }
  }

  const activeId = selected ?? palettes.default;

  return (
    <>
      <Tooltip title="Dev palette switcher">
        <IconButton
          id={id}
          data-testid="dev-palette-switcher-trigger"
          aria-label="Dev palette switcher"
          aria-haspopup="dialog"
          aria-expanded={Boolean(anchor)}
          color="inherit"
          onClick={(event) => setAnchor(event.currentTarget)}
        >
          <PaletteOutlined fontSize="small" />
        </IconButton>
      </Tooltip>
      <Popover
        anchorEl={anchor}
        open={Boolean(anchor)}
        onClose={() => setAnchor(null)}
        anchorOrigin={{ vertical: "bottom", horizontal: "right" }}
        transformOrigin={{ vertical: "top", horizontal: "right" }}
        PaperProps={{
          "data-testid": "dev-palette-switcher-popover",
          sx: { p: 2, width: 320, maxWidth: "calc(100vw - 24px)" },
        }}
      >
        <Stack spacing={1.5}>
          <Stack direction="row" alignItems="center" justifyContent="space-between">
            <Typography variant="subtitle2" fontWeight={700}>
              Dev palette
            </Typography>
            {selected && (
              <Button
                size="small"
                variant="text"
                data-testid="dev-palette-reset"
                onClick={resetPreset}
              >
                Reset
              </Button>
            )}
          </Stack>
          <Stack spacing={1}>
            {PALETTE_IDS.map((presetId) => {
              const preset = palettes.palettes[presetId];
              const c = preset[muiMode];
              const isSelected = activeId === presetId;
              const swatches = [c.primary, c.secondary, c.accent, c.navigation, c.surface];
              return (
                <Box
                  key={presetId}
                  component="button"
                  type="button"
                  data-testid={`dev-palette-card-${presetId}`}
                  aria-pressed={isSelected}
                  onClick={() => applyPreset(presetId)}
                  sx={{
                    all: "unset",
                    boxSizing: "border-box",
                    display: "flex",
                    flexDirection: "column",
                    gap: 1,
                    p: 1.25,
                    borderRadius: 1.5,
                    cursor: "pointer",
                    border: "2px solid",
                    borderColor: isSelected ? c.primary : "var(--rd-p-border)",
                    bgcolor: "var(--rd-p-surface)",
                    "&:focus-visible": {
                      outline: "2px solid var(--rd-p-focus-ring)",
                      outlineOffset: 2,
                    },
                  }}
                >
                  <Stack direction="row" alignItems="center" justifyContent="space-between">
                    <Typography variant="body2" fontWeight={600} color="text.primary">
                      {preset.name}
                    </Typography>
                    <Stack direction="row" spacing={0.5} aria-hidden="true">
                      {swatches.map((hex, idx) => (
                        <Box
                          key={`${presetId}-swatch-${idx}`}
                          sx={{
                            width: 14,
                            height: 14,
                            borderRadius: "50%",
                            bgcolor: hex,
                            border: "1px solid var(--rd-p-border-strong)",
                          }}
                        />
                      ))}
                    </Stack>
                  </Stack>
                  <Box
                    aria-hidden="true"
                    sx={{
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "space-between",
                      gap: 1,
                      p: 0.75,
                      borderRadius: 1,
                      bgcolor: c.background,
                      border: `1px solid ${c.border}`,
                    }}
                  >
                    <Stack direction="row" alignItems="center" spacing={0.75}>
                      <Box
                        sx={{
                          width: 18,
                          height: 18,
                          borderRadius: 0.75,
                          bgcolor: c.navigation,
                        }}
                      />
                      <Box
                        sx={{
                          width: 48,
                          height: 8,
                          borderRadius: 1,
                          bgcolor: c["text-primary"],
                          opacity: 0.75,
                        }}
                      />
                    </Stack>
                    <Box
                      sx={{
                        px: 1,
                        py: 0.25,
                        borderRadius: 1,
                        bgcolor: c.primary,
                        color: c["on-primary"],
                        fontSize: "0.625rem",
                        fontWeight: 700,
                      }}
                    >
                      Action
                    </Box>
                  </Box>
                </Box>
              );
            })}
          </Stack>
        </Stack>
      </Popover>
    </>
  );
}
