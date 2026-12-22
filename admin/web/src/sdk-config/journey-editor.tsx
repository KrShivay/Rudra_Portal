import { useMemo, useState } from "react";
import { Chip, TextField } from "@mui/material";
import { journeySchema, type JourneyConfig } from "@rd/server-kit/sdk-config";
import { Alert, Box, Button, Stack, Typography, useLanguage } from "@rd/ui";
import { sdkConfigMessages } from "./messages";

export function JourneyConfigEditor({
  initial,
  readonly,
  saving,
  onSave,
  onBack,
}: {
  initial: JourneyConfig;
  readonly: boolean;
  saving: boolean;
  onSave: (body: JourneyConfig) => Promise<void>;
  onBack: () => void;
}) {
  const { language } = useLanguage();
  const t = sdkConfigMessages[language];

  const [jsonText, setJsonText] = useState(() => JSON.stringify(initial, null, 2));
  const [draft, setDraft] = useState<JourneyConfig>(initial);
  const [parseError, setParseError] = useState<string>();

  const validation = useMemo(() => {
    if (parseError) return null;
    return journeySchema.safeParse(draft);
  }, [draft, parseError]);

  const schemaErrors = useMemo(() => {
    if (!validation || validation.success) return [];
    return validation.error.issues.map((issue) => ({
      path: issue.path.join(".") || "$",
      message: issue.message,
    }));
  }, [validation]);

  function handleChange(value: string) {
    setJsonText(value);
    try {
      const parsed = JSON.parse(value) as JourneyConfig;
      setDraft(parsed);
      setParseError(undefined);
    } catch {
      setParseError(t.invalidJson);
    }
  }

  async function handleSave() {
    if (readonly || parseError || !validation?.success) return;
    await onSave(validation.data);
  }

  const valid = !parseError && Boolean(validation?.success);

  return (
    <Stack spacing={2} data-testid="admin-sdk-journey-editor">
      {readonly && <Alert severity="info">{t.readonlyBanner}</Alert>}

      <Box
        sx={{
          p: 1.5,
          borderRadius: 1,
          border: 1,
          borderColor: "divider",
          bgcolor: "background.paper",
        }}
      >
        <Stack spacing={1}>
          <Typography variant="subtitle2">{t.journeySummary}</Typography>
          <Stack direction="row" spacing={2} flexWrap="wrap" useFlexGap>
            <Typography variant="body2">
              <strong>{t.key}:</strong> {draft.id}
            </Typography>
            <Typography variant="body2">
              <strong>{t.version}:</strong> {draft.version}
            </Typography>
            <Typography variant="body2">
              <strong>{t.journeyStartStep}:</strong> {draft.startStep}
            </Typography>
            <Typography variant="body2">
              <strong>{t.journeyAllowedOrigins}:</strong>{" "}
              {Array.isArray(draft.allowedOrigins) ? draft.allowedOrigins.join(", ") : "—"}
            </Typography>
          </Stack>
          {Array.isArray(draft.steps) && (
            <Stack direction="row" spacing={0.75} flexWrap="wrap" useFlexGap alignItems="center">
              <Typography variant="caption" color="text.secondary">
                {t.journeySteps}:
              </Typography>
              {draft.steps.map((step) => (
                <Chip key={step.id} size="small" label={`${step.id} (${step.kind})`} />
              ))}
            </Stack>
          )}
        </Stack>
      </Box>

      {(parseError || schemaErrors.length > 0) && (
        <Alert severity="error" data-testid="admin-sdk-journey-error">
          {parseError ? (
            parseError
          ) : (
            <Stack spacing={0.25}>
              {schemaErrors.slice(0, 8).map((err, i) => (
                <Typography key={`${err.path}-${i}`} variant="caption">
                  {err.path}: {err.message}
                </Typography>
              ))}
            </Stack>
          )}
        </Alert>
      )}

      <TextField
        data-testid="admin-sdk-journey-json-field"
        multiline
        minRows={18}
        fullWidth
        label={t.jsonLabel}
        value={jsonText}
        onChange={(e) => handleChange(e.target.value)}
        disabled={readonly}
        inputProps={{ "data-testid": "admin-sdk-journey-json-input" }}
      />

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
            variant="contained"
            disabled={saving || !valid}
            onClick={() => void handleSave()}
          >
            {saving ? t.saving : t.saveDraft}
          </Button>
        )}
      </Stack>
    </Stack>
  );
}
