import { useState } from "react";
import { TextField } from "@mui/material";
import { Alert, Button, Stack, Typography, useLanguage } from "@rd/ui";
import { useGetV1SettingsAuthQuery, usePutV1SettingsAuthMutation } from "./api/generated-api";
import { QueryError, useSubmission } from "./forms";
import { authSettingsMessages } from "./messages";

export default function AuthSettingsPage() {
  const { language } = useLanguage();
  const copy = authSettingsMessages[language];
  const settings = useGetV1SettingsAuthQuery();
  const [save] = usePutV1SettingsAuthMutation();
  const submission = useSubmission();
  const [draft, setDraft] = useState<string>();
  const [saved, setSaved] = useState(false);
  const value = draft ?? settings.data?.passwordResetCoolOffMinutes ?? "";
  return (
    <Stack spacing={2} data-testid="admin-auth-settings">
      <Typography component="h1" variant="h1">
        {copy.title}
      </Typography>
      {settings.isError ? (
        <QueryError
          error={settings.error}
          retry={settings.refetch}
          testId="admin-auth-settings-load-error"
        />
      ) : !settings.data ? (
        <Typography role="status" data-testid="admin-auth-settings-loading">
          {copy.loading}
        </Typography>
      ) : (
        <Stack
          component="form"
          spacing={2}
          sx={{ maxWidth: 440, alignItems: "flex-start" }}
          data-testid="admin-auth-settings-form"
          onSubmit={(event) => {
            event.preventDefault();
            void submission.run(async () => {
              await save({ body: { passwordResetCoolOffMinutes: Number(value) } }).unwrap();
              setSaved(true);
              void settings.refetch();
            });
          }}
        >
          <TextField
            data-testid="admin-auth-settings-minutes-field"
            type="number"
            label={copy.minutes}
            helperText={copy.hint}
            placeholder={copy.defaultValue}
            fullWidth
            autoComplete="off"
            required
            value={value}
            disabled={submission.busy}
            inputProps={{
              min: 0,
              max: 4320,
              step: 1,
              "data-testid": "admin-auth-settings-minutes",
            }}
            onChange={(event) => {
              setDraft(event.target.value);
              setSaved(false);
            }}
          />
          <Button
            type="submit"
            variant="contained"
            disabled={submission.busy || value === ""}
            testId="admin-auth-settings-save"
          >
            {copy.save}
          </Button>
          {saved && (
            <Alert severity="success" data-testid="admin-auth-settings-saved">
              {copy.saved}
            </Alert>
          )}
          {submission.error && (
            <Alert severity="error" data-testid="admin-auth-settings-save-error">
              {submission.error.text}
            </Alert>
          )}
        </Stack>
      )}
    </Stack>
  );
}
