import { useState } from "react";
import { TextField } from "@mui/material";
import { Alert, Button, Stack, Typography, useFieldErrors, useLanguage } from "@rd/ui";
import {
  useGetAdminSettingsV1AuthQuery,
  usePutAdminSettingsV1AuthMutation,
} from "./api/generated-api";
import { QueryError, useSubmission } from "./forms";
import { authSettingsMessages } from "./messages";

export default function AuthSettingsPage() {
  const { language } = useLanguage();
  const copy = authSettingsMessages[language];
  const settings = useGetAdminSettingsV1AuthQuery();
  const [save] = usePutAdminSettingsV1AuthMutation();
  const submission = useSubmission();
  const [draft, setDraft] = useState<string>();
  const [saved, setSaved] = useState(false);
  const fields = useFieldErrors<"minutes">();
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
          ref={fields.formRef}
          component="form"
          noValidate
          spacing={2}
          sx={{ maxWidth: 440, alignItems: "flex-start" }}
          data-testid="admin-auth-settings-form"
          onSubmit={(event) => {
            event.preventDefault();
            const minutes = Number(value);
            const valid =
              String(value).trim() !== "" &&
              Number.isInteger(minutes) &&
              minutes >= 0 &&
              minutes <= 4320;
            if (!fields.validate(() => ({ minutes: valid ? undefined : copy.minutesInvalid })))
              return;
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
            {...fields.fieldProps("minutes", {
              testId: "admin-auth-settings-minutes",
              fallback: copy.hint,
            })}
            placeholder={copy.defaultValue}
            fullWidth
            autoComplete="off"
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
              fields.clearError("minutes");
              setSaved(false);
            }}
          />
          <Button
            type="submit"
            variant="contained"
            disabled={submission.busy}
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
