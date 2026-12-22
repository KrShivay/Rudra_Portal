import { useMemo, useRef, useState } from "react";
import { Card, CardContent, MenuItem, Tab, Tabs, TextField } from "@mui/material";
import { ThemeProvider as MuiThemeProvider } from "@mui/material/styles";
import {
  PALETTE_IDS,
  brandSchema,
  contrastIssues,
  resolveBrandColors,
  toPortalBrandConfig,
  type BrandColorRoles,
  type BrandConfig,
  type FontConfig,
  type PaletteId,
} from "@rd/server-kit/sdk-config";
import { validationFields } from "@rd/server-kit/validation-fields";
import {
  Alert,
  Box,
  Button,
  Stack,
  StatusBadge,
  Typography,
  createTheme,
  focusFirstError,
  resolveBrandModeColors,
  useLanguage,
} from "@rd/ui";
import { sdkConfigMessages } from "./messages";

const FONT_PRESETS = ["inter", "ibm-plex-sans", "noto-sans", "system"] as const;
const COLOR_ROLE_KEYS: Array<keyof BrandColorRoles> = [
  "primary",
  "primaryHover",
  "primaryPressed",
  "onPrimary",
  "primarySubtle",
  "secondary",
  "onSecondary",
  "accent",
  "background",
  "surface",
  "surfaceElevated",
  "surfaceSubtle",
  "navigation",
  "navigationText",
  "navigationActive",
  "navigationActiveText",
  "textPrimary",
  "textSecondary",
  "textMuted",
  "border",
  "borderStrong",
  "focusRing",
  "success",
  "successBg",
  "warning",
  "warningBg",
  "error",
  "errorBg",
  "info",
  "infoBg",
  "disabledText",
  "disabledBg",
  "overlay",
];

const SWATCH_ROLES: Array<keyof BrandColorRoles> = [
  "primary",
  "onPrimary",
  "secondary",
  "accent",
  "background",
  "surface",
  "navigation",
  "navigationText",
  "textPrimary",
  "textMuted",
  "borderStrong",
];

function BrandPreviewPanel({ brand, mode }: { brand: BrandConfig; mode: "light" | "dark" }) {
  const { language } = useLanguage();
  const t = sdkConfigMessages[language];

  const portalBrand = useMemo(() => toPortalBrandConfig(brand), [brand]);
  const modeColors = useMemo(() => resolveBrandModeColors(portalBrand, mode), [portalBrand, mode]);
  const theme = useMemo(() => createTheme(modeColors, mode), [modeColors, mode]);
  const resolvedRoles = useMemo(() => resolveBrandColors(brand, mode), [brand, mode]);
  const cssVars = useMemo(
    () =>
      Object.fromEntries(
        Object.entries(modeColors).map(([key, value]) => [`--rd-p-${key}`, value]),
      ) as React.CSSProperties,
    [modeColors],
  );

  return (
    <MuiThemeProvider theme={theme}>
      <Box
        data-testid={`admin-sdk-brand-preview-${mode}`}
        style={cssVars}
        sx={{
          p: 2,
          borderRadius: 2,
          bgcolor: modeColors.background,
          color: modeColors["text-primary"],
          border: `1px solid ${modeColors.border}`,
        }}
      >
        <Stack spacing={1.5}>
          <Stack direction="row" justifyContent="space-between" alignItems="center">
            <Typography variant="subtitle2" sx={{ color: modeColors["text-primary"] }}>
              {mode === "light" ? t.lightMode : t.darkMode} — {brand.appName.en || brand.key}
            </Typography>
            <StatusBadge status="info" label={brand.palette} />
          </Stack>

          <Box
            sx={{
              px: 1.5,
              py: 1,
              borderRadius: 1,
              bgcolor: modeColors.navigation,
              color: modeColors["navigation-text"],
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
            }}
          >
            <Typography
              variant="body2"
              sx={{ color: modeColors["navigation-text"], fontWeight: 600 }}
            >
              {t.previewNavTitle}
            </Typography>
            <Box
              sx={{
                px: 1,
                py: 0.25,
                borderRadius: 1,
                bgcolor: modeColors["navigation-active"],
                color: modeColors["navigation-active-text"],
                fontSize: 12,
              }}
            >
              Active
            </Box>
          </Box>

          <Stack direction="row" spacing={0.75} flexWrap="wrap" useFlexGap>
            {SWATCH_ROLES.map((role) => (
              <Box
                key={role}
                title={`${role}: ${resolvedRoles[role]}`}
                sx={{
                  display: "flex",
                  alignItems: "center",
                  gap: 0.5,
                  px: 0.75,
                  py: 0.25,
                  borderRadius: 1,
                  bgcolor: modeColors.surface,
                  border: `1px solid ${modeColors.border}`,
                }}
              >
                <Box
                  sx={{
                    width: 12,
                    height: 12,
                    borderRadius: "3px",
                    bgcolor: resolvedRoles[role],
                    border: `1px solid ${modeColors["border-strong"]}`,
                  }}
                />
                <Typography variant="caption" sx={{ color: modeColors["text-secondary"] }}>
                  {role}
                </Typography>
              </Box>
            ))}
          </Stack>

          <Card
            variant="outlined"
            sx={{ bgcolor: modeColors.surface, borderColor: modeColors.border }}
          >
            <CardContent sx={{ p: 1.5, "&:last-child": { pb: 1.5 } }}>
              <Stack spacing={1}>
                <Typography variant="subtitle2" sx={{ color: modeColors["text-primary"] }}>
                  {t.previewCardTitle}
                </Typography>
                <Typography variant="body2" sx={{ color: modeColors["text-secondary"] }}>
                  {t.previewCardBody}
                </Typography>
                <TextField
                  data-testid={`admin-sdk-brand-preview-input-${mode}`}
                  size="small"
                  label={t.previewInputLabel}
                  defaultValue="1,250.00"
                  inputProps={{ readOnly: true }}
                />
                <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap>
                  <Button
                    testId={`admin-sdk-brand-preview-primary-${mode}`}
                    variant="contained"
                    size="small"
                  >
                    {t.previewButtonPrimary}
                  </Button>
                  <Button
                    testId={`admin-sdk-brand-preview-secondary-${mode}`}
                    variant="contained"
                    color="secondary"
                    size="small"
                  >
                    {t.previewButtonSecondary}
                  </Button>
                  <Button
                    testId={`admin-sdk-brand-preview-outlined-${mode}`}
                    variant="outlined"
                    size="small"
                  >
                    {t.previewButtonOutlined}
                  </Button>
                </Stack>
              </Stack>
            </CardContent>
          </Card>
        </Stack>
      </Box>
    </MuiThemeProvider>
  );
}

export function BrandConfigEditor({
  initial,
  readonly,
  saving,
  onSave,
  onBack,
}: {
  initial: BrandConfig;
  readonly: boolean;
  saving: boolean;
  onSave: (body: BrandConfig) => Promise<void>;
  onBack: () => void;
}) {
  const { language } = useLanguage();
  const t = sdkConfigMessages[language];
  const formRef = useRef<HTMLFormElement>(null);

  const [draft, setDraft] = useState<BrandConfig>(() => structuredClone(initial));
  const [tab, setTab] = useState<"editor" | "json">("editor");
  const [colorModeTab, setColorModeTab] = useState<"light" | "dark">("light");
  const [jsonText, setJsonText] = useState(() => JSON.stringify(initial, null, 2));
  const [jsonSyntaxError, setJsonSyntaxError] = useState<string>();
  const [submitAttempted, setSubmitAttempted] = useState(false);

  const validation = useMemo(() => brandSchema.safeParse(draft), [draft]);
  const fieldErrors = useMemo(() => {
    if (validation.success) return {};
    return validationFields(validation.error.issues, language);
  }, [validation, language]);

  const issues = useMemo(() => {
    if (!validation.success) return [];
    return contrastIssues(validation.data);
  }, [validation]);

  function updateDraft(updater: (prev: BrandConfig) => BrandConfig) {
    setDraft((prev) => {
      const next = updater(prev);
      setJsonText(JSON.stringify(next, null, 2));
      setJsonSyntaxError(undefined);
      return next;
    });
  }

  function switchPalette(palette: PaletteId | "custom") {
    updateDraft((prev) => {
      if (palette === "custom") {
        const light = prev.colors?.light ?? resolveBrandColors(prev, "light");
        const dark = prev.colors?.dark ?? resolveBrandColors(prev, "dark");
        return {
          ...prev,
          palette: "custom",
          colors: { light, dark },
          overrides: undefined,
        };
      }
      return {
        ...prev,
        palette,
        colors: undefined,
      };
    });
  }

  function switchFontMode(mode: "preset" | "custom") {
    updateDraft((prev) => ({
      ...prev,
      typography: {
        ...prev.typography,
        font:
          mode === "preset"
            ? { preset: "inter" }
            : {
                custom: {
                  family: prev.appName.en || "CustomSans",
                  files: [
                    {
                      weight: 400,
                      style: "normal",
                      url: "https://cdn.rudrapay.example/fonts/custom-400.woff2",
                      sha256: "0".repeat(64),
                    },
                  ],
                },
              },
      },
    }));
  }

  function handleJsonChange(text: string) {
    setJsonText(text);
    try {
      const parsed = JSON.parse(text) as unknown;
      const result = brandSchema.safeParse(parsed);
      if (result.success) {
        setDraft(result.data);
        setJsonSyntaxError(undefined);
      } else {
        setJsonSyntaxError(
          result.error.issues
            .map((i) => `${i.path.join(".") || "$"}: ${i.message}`)
            .slice(0, 5)
            .join("; "),
        );
      }
    } catch {
      setJsonSyntaxError(t.invalidJson);
    }
  }

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    setSubmitAttempted(true);
    if (readonly || jsonSyntaxError) return;
    if (!validation.success) {
      if (formRef.current) {
        focusFirstError(formRef.current, Object.keys(fieldErrors));
      }
      return;
    }
    await onSave(validation.data);
  }

  const font: FontConfig = draft.typography.font;
  const isCustomFont = "custom" in font;

  return (
    <Stack
      component="form"
      ref={formRef}
      onSubmit={handleSubmit}
      spacing={2}
      noValidate
      data-testid="admin-sdk-brand-editor"
    >
      {readonly && <Alert severity="info">{t.readonlyBanner}</Alert>}

      <Tabs
        data-testid="admin-sdk-brand-tabs"
        value={tab}
        onChange={(_, v) => setTab(v)}
        aria-label="Brand editor view"
      >
        <Tab value="editor" label={t.structuredTab} data-testid="admin-sdk-brand-tab-editor" />
        <Tab value="json" label={t.jsonTab} data-testid="admin-sdk-brand-tab-json" />
      </Tabs>

      {tab === "json" ? (
        <Stack spacing={1.5}>
          {jsonSyntaxError && (
            <Alert severity="error" data-testid="admin-sdk-brand-json-error">
              {jsonSyntaxError}
            </Alert>
          )}
          <TextField
            data-testid="admin-sdk-brand-json-field"
            multiline
            minRows={16}
            fullWidth
            label={t.jsonLabel}
            value={jsonText}
            onChange={(e) => handleJsonChange(e.target.value)}
            disabled={readonly}
            inputProps={{ "data-testid": "admin-sdk-brand-json-input" }}
          />
        </Stack>
      ) : (
        <Stack spacing={2.5}>
          {submitAttempted && !validation.success && (
            <Alert severity="error" data-testid="admin-sdk-brand-validation-alert">
              {t.schemaInvalid}
            </Alert>
          )}

          {/* Identity & Locales */}
          <Box
            sx={{
              display: "grid",
              gridTemplateColumns: { xs: "1fr", md: "1fr 1fr" },
              gap: 2,
            }}
          >
            <TextField
              data-testid="admin-sdk-brand-app-name-en-field"
              name="appName.en"
              label={t.appNameEn}
              value={draft.appName.en}
              onChange={(e) =>
                updateDraft((p) => ({ ...p, appName: { ...p.appName, en: e.target.value } }))
              }
              disabled={readonly}
              error={Boolean(fieldErrors["appName.en"])}
              helperText={fieldErrors["appName.en"]}
              inputProps={{ "data-testid": "admin-sdk-brand-app-name-en" }}
            />
            <TextField
              data-testid="admin-sdk-brand-app-name-key-field"
              name="appName.key"
              label={t.appNameKey}
              value={draft.appName.key}
              onChange={(e) =>
                updateDraft((p) => ({ ...p, appName: { ...p.appName, key: e.target.value } }))
              }
              disabled={readonly}
              error={Boolean(fieldErrors["appName.key"])}
              helperText={fieldErrors["appName.key"]}
              inputProps={{ "data-testid": "admin-sdk-brand-app-name-key" }}
            />
            <TextField
              data-testid="admin-sdk-brand-logo-url-field"
              name="logoUrl"
              label={t.logoUrl}
              value={draft.logoUrl}
              onChange={(e) => updateDraft((p) => ({ ...p, logoUrl: e.target.value }))}
              disabled={readonly}
              error={Boolean(fieldErrors.logoUrl)}
              helperText={fieldErrors.logoUrl}
              inputProps={{ "data-testid": "admin-sdk-brand-logo-url" }}
            />
            <Stack direction={{ xs: "column", sm: "row" }} spacing={1.5}>
              <TextField
                data-testid="admin-sdk-brand-default-locale-field"
                name="locales.default"
                label={t.defaultLocale}
                value={draft.locales.default}
                onChange={(e) =>
                  updateDraft((p) => ({
                    ...p,
                    locales: { ...p.locales, default: e.target.value },
                  }))
                }
                disabled={readonly}
                error={Boolean(fieldErrors["locales.default"])}
                helperText={fieldErrors["locales.default"]}
                sx={{ flex: 1 }}
                inputProps={{ "data-testid": "admin-sdk-brand-default-locale" }}
              />
              <TextField
                data-testid="admin-sdk-brand-enabled-locales-field"
                name="locales.enabled"
                label={t.enabledLocales}
                value={draft.locales.enabled.join(", ")}
                onChange={(e) =>
                  updateDraft((p) => ({
                    ...p,
                    locales: {
                      ...p.locales,
                      enabled: e.target.value
                        .split(",")
                        .map((s) => s.trim())
                        .filter(Boolean),
                    },
                  }))
                }
                disabled={readonly}
                error={Boolean(fieldErrors["locales.enabled"])}
                helperText={fieldErrors["locales.enabled"]}
                sx={{ flex: 2 }}
                inputProps={{ "data-testid": "admin-sdk-brand-enabled-locales" }}
              />
            </Stack>
          </Box>

          {/* Palette & Chrome */}
          <Box
            sx={{
              display: "grid",
              gridTemplateColumns: { xs: "1fr", md: "1fr 1fr 1fr" },
              gap: 2,
            }}
          >
            <TextField
              data-testid="admin-sdk-brand-palette-field"
              select
              name="palette"
              label={t.paletteMode}
              value={draft.palette}
              onChange={(e) => switchPalette(e.target.value as PaletteId | "custom")}
              disabled={readonly}
              inputProps={{ "data-testid": "admin-sdk-brand-palette-select" }}
            >
              {PALETTE_IDS.map((id) => (
                <MenuItem key={id} value={id} data-testid={`admin-sdk-brand-palette-option-${id}`}>
                  {id}
                </MenuItem>
              ))}
              <MenuItem value="custom" data-testid="admin-sdk-brand-palette-option-custom">
                {t.paletteCustom}
              </MenuItem>
            </TextField>

            {draft.palette !== "custom" && (
              <>
                <TextField
                  data-testid="admin-sdk-brand-chrome-surfaces-field"
                  select
                  name="chrome.surfaces"
                  label={t.chromeSurfaces}
                  value={draft.chrome?.surfaces ?? "neutral"}
                  onChange={(e) =>
                    updateDraft((p) => ({
                      ...p,
                      chrome: {
                        surfaces: e.target.value as "neutral" | "tinted",
                        navigation: p.chrome?.navigation ?? "neutral",
                      },
                    }))
                  }
                  disabled={readonly}
                  inputProps={{ "data-testid": "admin-sdk-brand-chrome-surfaces" }}
                >
                  <MenuItem value="neutral" data-testid="admin-sdk-brand-chrome-surfaces-neutral">
                    {t.chromeNeutral}
                  </MenuItem>
                  <MenuItem value="tinted" data-testid="admin-sdk-brand-chrome-surfaces-tinted">
                    {t.chromeTinted}
                  </MenuItem>
                </TextField>
                <TextField
                  data-testid="admin-sdk-brand-chrome-navigation-field"
                  select
                  name="chrome.navigation"
                  label={t.chromeNavigation}
                  value={draft.chrome?.navigation ?? "neutral"}
                  onChange={(e) =>
                    updateDraft((p) => ({
                      ...p,
                      chrome: {
                        surfaces: p.chrome?.surfaces ?? "neutral",
                        navigation: e.target.value as "neutral" | "brand",
                      },
                    }))
                  }
                  disabled={readonly}
                  inputProps={{ "data-testid": "admin-sdk-brand-chrome-navigation" }}
                >
                  <MenuItem value="neutral" data-testid="admin-sdk-brand-chrome-navigation-neutral">
                    {t.chromeNeutral}
                  </MenuItem>
                  <MenuItem value="brand" data-testid="admin-sdk-brand-chrome-navigation-brand">
                    {t.chromeBrand}
                  </MenuItem>
                </TextField>
              </>
            )}
          </Box>

          {/* Custom Color Roles */}
          {draft.palette === "custom" && draft.colors && (
            <Stack spacing={1.5} data-testid="admin-sdk-brand-custom-colors">
              <Tabs
                data-testid="admin-sdk-brand-colors-tabs"
                value={colorModeTab}
                onChange={(_, v) => setColorModeTab(v)}
              >
                <Tab value="light" label={t.lightMode} data-testid="admin-sdk-brand-colors-light" />
                <Tab value="dark" label={t.darkMode} data-testid="admin-sdk-brand-colors-dark" />
              </Tabs>
              <Box
                sx={{
                  display: "grid",
                  gridTemplateColumns: {
                    xs: "1fr 1fr",
                    sm: "repeat(3, 1fr)",
                    md: "repeat(4, 1fr)",
                  },
                  gap: 1.5,
                }}
              >
                {COLOR_ROLE_KEYS.map((role) => {
                  const errKey = `colors.${colorModeTab}.${role}`;
                  return (
                    <TextField
                      key={role}
                      data-testid={`admin-sdk-brand-color-field-${colorModeTab}-${role}`}
                      size="small"
                      name={errKey}
                      label={role}
                      value={draft.colors![colorModeTab][role]}
                      onChange={(e) => {
                        const val = e.target.value;
                        updateDraft((p) => ({
                          ...p,
                          colors: {
                            ...p.colors!,
                            [colorModeTab]: {
                              ...p.colors![colorModeTab],
                              [role]: val,
                            },
                          },
                        }));
                      }}
                      disabled={readonly}
                      error={Boolean(fieldErrors[errKey])}
                      helperText={fieldErrors[errKey]}
                      inputProps={{
                        "data-testid": `admin-sdk-brand-color-${colorModeTab}-${role}`,
                      }}
                    />
                  );
                })}
              </Box>
            </Stack>
          )}

          {/* Typography / Font */}
          <Stack spacing={1.5}>
            <Box
              sx={{
                display: "grid",
                gridTemplateColumns: { xs: "1fr", md: "1fr 1fr" },
                gap: 2,
              }}
            >
              <TextField
                data-testid="admin-sdk-brand-font-mode-field"
                select
                label={t.fontMode}
                value={isCustomFont ? "custom" : "preset"}
                onChange={(e) => switchFontMode(e.target.value as "preset" | "custom")}
                disabled={readonly}
                inputProps={{ "data-testid": "admin-sdk-brand-font-mode" }}
              >
                <MenuItem value="preset" data-testid="admin-sdk-brand-font-mode-preset">
                  {t.fontPreset}
                </MenuItem>
                <MenuItem value="custom" data-testid="admin-sdk-brand-font-mode-custom">
                  {t.fontCustom}
                </MenuItem>
              </TextField>

              {!isCustomFont ? (
                <TextField
                  data-testid="admin-sdk-brand-font-preset-field"
                  select
                  label={t.fontPreset}
                  value={font.preset}
                  onChange={(e) =>
                    updateDraft((p) => ({
                      ...p,
                      typography: {
                        ...p.typography,
                        font: { preset: e.target.value as (typeof FONT_PRESETS)[number] },
                      },
                    }))
                  }
                  disabled={readonly}
                  inputProps={{ "data-testid": "admin-sdk-brand-font-preset" }}
                >
                  {FONT_PRESETS.map((preset) => (
                    <MenuItem
                      key={preset}
                      value={preset}
                      data-testid={`admin-sdk-brand-font-preset-${preset}`}
                    >
                      {preset}
                    </MenuItem>
                  ))}
                </TextField>
              ) : (
                <TextField
                  data-testid="admin-sdk-brand-font-family-field"
                  name="typography.font.custom.family"
                  label={t.fontFamily}
                  value={font.custom.family}
                  onChange={(e) =>
                    updateDraft((p) => ({
                      ...p,
                      typography: {
                        ...p.typography,
                        font: {
                          custom: {
                            ...font.custom,
                            family: e.target.value,
                          },
                        },
                      },
                    }))
                  }
                  disabled={readonly}
                  error={Boolean(fieldErrors["typography.font.custom.family"])}
                  helperText={fieldErrors["typography.font.custom.family"]}
                  inputProps={{ "data-testid": "admin-sdk-brand-font-family" }}
                />
              )}
            </Box>

            {isCustomFont && (
              <Stack spacing={1} data-testid="admin-sdk-brand-font-files">
                {font.custom.files.map((file, idx) => (
                  <Stack
                    key={idx}
                    direction={{ xs: "column", md: "row" }}
                    spacing={1}
                    alignItems={{ md: "flex-start" }}
                  >
                    <TextField
                      data-testid={`admin-sdk-brand-font-weight-${idx}`}
                      select
                      size="small"
                      label={t.fontWeight}
                      value={file.weight}
                      onChange={(e) => {
                        const weight = Number(e.target.value) as 400 | 500 | 600 | 700;
                        updateDraft((p) => ({
                          ...p,
                          typography: {
                            ...p.typography,
                            font: {
                              custom: {
                                ...font.custom,
                                files: font.custom.files.map((f, i) =>
                                  i === idx ? { ...f, weight } : f,
                                ),
                              },
                            },
                          },
                        }));
                      }}
                      disabled={readonly}
                      sx={{ minWidth: 96 }}
                    >
                      {[400, 500, 600, 700].map((w) => (
                        <MenuItem
                          key={w}
                          value={w}
                          data-testid={`admin-sdk-brand-font-weight-${idx}-${w}`}
                        >
                          {w}
                        </MenuItem>
                      ))}
                    </TextField>
                    <TextField
                      data-testid={`admin-sdk-brand-font-style-${idx}`}
                      select
                      size="small"
                      label={t.fontStyle}
                      value={file.style}
                      onChange={(e) => {
                        const style = e.target.value as "normal" | "italic";
                        updateDraft((p) => ({
                          ...p,
                          typography: {
                            ...p.typography,
                            font: {
                              custom: {
                                ...font.custom,
                                files: font.custom.files.map((f, i) =>
                                  i === idx ? { ...f, style } : f,
                                ),
                              },
                            },
                          },
                        }));
                      }}
                      disabled={readonly}
                      sx={{ minWidth: 100 }}
                    >
                      <MenuItem
                        value="normal"
                        data-testid={`admin-sdk-brand-font-style-${idx}-normal`}
                      >
                        normal
                      </MenuItem>
                      <MenuItem
                        value="italic"
                        data-testid={`admin-sdk-brand-font-style-${idx}-italic`}
                      >
                        italic
                      </MenuItem>
                    </TextField>
                    <TextField
                      data-testid={`admin-sdk-brand-font-url-field-${idx}`}
                      size="small"
                      name={`typography.font.custom.files[${idx}].url`}
                      label={t.fontUrl}
                      value={file.url}
                      onChange={(e) => {
                        const url = e.target.value;
                        updateDraft((p) => ({
                          ...p,
                          typography: {
                            ...p.typography,
                            font: {
                              custom: {
                                ...font.custom,
                                files: font.custom.files.map((f, i) =>
                                  i === idx ? { ...f, url } : f,
                                ),
                              },
                            },
                          },
                        }));
                      }}
                      disabled={readonly}
                      error={Boolean(fieldErrors[`typography.font.custom.files.${idx}.url`])}
                      helperText={fieldErrors[`typography.font.custom.files.${idx}.url`]}
                      sx={{ flex: 2 }}
                      inputProps={{ "data-testid": `admin-sdk-brand-font-url-${idx}` }}
                    />
                    <TextField
                      data-testid={`admin-sdk-brand-font-sha256-field-${idx}`}
                      size="small"
                      name={`typography.font.custom.files[${idx}].sha256`}
                      label={t.fontSha256}
                      value={file.sha256}
                      onChange={(e) => {
                        const sha256 = e.target.value;
                        updateDraft((p) => ({
                          ...p,
                          typography: {
                            ...p.typography,
                            font: {
                              custom: {
                                ...font.custom,
                                files: font.custom.files.map((f, i) =>
                                  i === idx ? { ...f, sha256 } : f,
                                ),
                              },
                            },
                          },
                        }));
                      }}
                      disabled={readonly}
                      error={Boolean(fieldErrors[`typography.font.custom.files.${idx}.sha256`])}
                      helperText={fieldErrors[`typography.font.custom.files.${idx}.sha256`]}
                      sx={{ flex: 2 }}
                      inputProps={{ "data-testid": `admin-sdk-brand-font-sha256-${idx}` }}
                    />
                    {!readonly && font.custom.files.length > 1 && (
                      <Button
                        testId={`admin-sdk-brand-remove-font-file-${idx}`}
                        size="small"
                        color="error"
                        onClick={() =>
                          updateDraft((p) => ({
                            ...p,
                            typography: {
                              ...p.typography,
                              font: {
                                custom: {
                                  ...font.custom,
                                  files: font.custom.files.filter((_, i) => i !== idx),
                                },
                              },
                            },
                          }))
                        }
                      >
                        {t.removeFontFile}
                      </Button>
                    )}
                  </Stack>
                ))}
                {!readonly && (
                  <Box>
                    <Button
                      size="small"
                      variant="outlined"
                      testId="admin-sdk-brand-add-font-file"
                      onClick={() =>
                        updateDraft((p) => ({
                          ...p,
                          typography: {
                            ...p.typography,
                            font: {
                              custom: {
                                ...font.custom,
                                files: [
                                  ...font.custom.files,
                                  {
                                    weight: 600,
                                    style: "normal",
                                    url: "https://cdn.rudrapay.example/fonts/custom-600.woff2",
                                    sha256: "0".repeat(64),
                                  },
                                ],
                              },
                            },
                          },
                        }))
                      }
                    >
                      {t.addFontFile}
                    </Button>
                  </Box>
                )}
              </Stack>
            )}
          </Stack>

          {/* Contrast Report */}
          <Stack spacing={1} data-testid="admin-sdk-brand-contrast">
            <Typography variant="h6">{t.contrastTitle}</Typography>
            {issues.length === 0 ? (
              <Alert severity="success" data-testid="admin-sdk-brand-contrast-pass">
                {t.contrastPass}
              </Alert>
            ) : (
              <Alert severity="error" data-testid="admin-sdk-brand-contrast-fail">
                <Stack spacing={0.5}>
                  <Typography variant="body2" fontWeight={600}>
                    {t.contrastFail(issues.length)}
                  </Typography>
                  {issues.map((issue) => (
                    <Typography
                      key={`${issue.mode}-${issue.backgroundRole}-${issue.foregroundRole}`}
                      variant="caption"
                    >
                      [{issue.mode}] {issue.foregroundRole} on {issue.backgroundRole}: {issue.ratio}
                      :1 (required {issue.required}:1)
                    </Typography>
                  ))}
                </Stack>
              </Alert>
            )}
          </Stack>

          {/* Live Preview */}
          {validation.success && (
            <Stack spacing={1} data-testid="admin-sdk-brand-preview">
              <Typography variant="h6">{t.livePreview}</Typography>
              <Box
                sx={{
                  display: "grid",
                  gridTemplateColumns: { xs: "1fr", lg: "1fr 1fr" },
                  gap: 2,
                }}
              >
                <BrandPreviewPanel brand={validation.data} mode="light" />
                <BrandPreviewPanel brand={validation.data} mode="dark" />
              </Box>
            </Stack>
          )}
        </Stack>
      )}

      <Stack
        direction="row"
        spacing={1.5}
        justifyContent="flex-end"
        sx={{
          position: "sticky",
          bottom: 0,
          py: 1.5,
          bgcolor: "background.default",
          borderTop: 1,
          borderColor: "divider",
          zIndex: 1,
        }}
      >
        <Button testId="admin-sdk-config-back" onClick={onBack}>
          {t.back}
        </Button>
        {!readonly && (
          <Button
            testId="admin-sdk-config-save"
            type="submit"
            variant="contained"
            disabled={saving || Boolean(jsonSyntaxError)}
          >
            {saving ? t.saving : t.saveDraft}
          </Button>
        )}
      </Stack>
    </Stack>
  );
}
