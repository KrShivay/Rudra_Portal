import { useState } from "react";
import { FormControlLabel, MenuItem, Switch, TextField } from "@mui/material";
import { Alert, Button, Panel, Stack, Typography, useFieldErrors, useLanguage } from "@rd/ui";
import {
  useGetV1SettingsSecurityQuery,
  usePutV1SettingsSecurityMutation,
  type PutV1SettingsSecurityApiArg,
} from "./api/generated-api";
import { QueryError, useSubmission } from "./forms";
import { securitySettingsMessages } from "./messages";

type SecurityForm = Omit<PutV1SettingsSecurityApiArg["body"], "reason">;

export default function SecuritySettingsPage() {
  const { language } = useLanguage();
  const copy = securitySettingsMessages[language];
  const settings = useGetV1SettingsSecurityQuery();
  const [save] = usePutV1SettingsSecurityMutation();
  const submission = useSubmission();
  const [draft, setDraft] = useState<Partial<SecurityForm>>({});
  const [reason, setReason] = useState("");
  const [saved, setSaved] = useState(false);
  const fields = useFieldErrors<
    | "reason"
    | "locationMoneyMaxAccuracyM"
    | "locationMoneyMaxAgeS"
    | "locationMoneyMaxSpeedKmh"
    | "locationMoneyMinTravelKm"
    | "locationMoneyBaselineResetH"
  >();

  const current: SecurityForm | undefined = settings.data
    ? { ...settings.data, ...draft }
    : undefined;

  const updateField = <K extends keyof SecurityForm>(key: K, value: SecurityForm[K]) => {
    setDraft((prev) => ({ ...prev, [key]: value }));
    setSaved(false);
  };

  return (
    <Stack spacing={2} data-testid="admin-security-settings">
      <Typography component="h1" variant="h1">
        {copy.title}
      </Typography>
      {settings.isError ? (
        <QueryError
          error={settings.error}
          retry={settings.refetch}
          testId="admin-security-settings-load-error"
        />
      ) : !current ? (
        <Typography role="status" data-testid="admin-security-settings-loading">
          {copy.loading}
        </Typography>
      ) : (
        <Stack
          ref={fields.formRef}
          component="form"
          noValidate
          spacing={2}
          sx={{ maxWidth: 560, alignItems: "stretch" }}
          data-testid="admin-security-settings-form"
          onSubmit={(event) => {
            event.preventDefault();
            const trimmedReason = reason.trim();
            const inRange = (val: number, min: number, max: number) =>
              Number.isInteger(val) && val >= min && val <= max;
            const valid = fields.validate(() => ({
              reason: trimmedReason.length >= 3 ? undefined : copy.reasonInvalid,
              locationMoneyMaxAccuracyM: inRange(current.locationMoneyMaxAccuracyM, 10, 5000)
                ? undefined
                : copy.rangeInvalid("10", "5000"),
              locationMoneyMaxAgeS: inRange(current.locationMoneyMaxAgeS, 10, 300)
                ? undefined
                : copy.rangeInvalid("10", "300"),
              locationMoneyMaxSpeedKmh: inRange(current.locationMoneyMaxSpeedKmh, 10, 1000)
                ? undefined
                : copy.rangeInvalid("10", "1000"),
              locationMoneyMinTravelKm: inRange(current.locationMoneyMinTravelKm, 1, 500)
                ? undefined
                : copy.rangeInvalid("1", "500"),
              locationMoneyBaselineResetH: inRange(current.locationMoneyBaselineResetH, 1, 720)
                ? undefined
                : copy.rangeInvalid("1", "720"),
            }));
            if (!valid) return;
            void submission.run(async () => {
              await save({ body: { ...current, reason: trimmedReason } }).unwrap();
              setReason("");
              setDraft({});
              setSaved(true);
              void settings.refetch();
            });
          }}
        >
          <Panel title={copy.integritySection}>
            <Stack spacing={2}>
              <TextField
                data-testid="admin-security-enforcement-field"
                select
                label={copy.enforcement}
                value={current.integrityEnforcement}
                disabled={submission.busy}
                inputProps={{ "data-testid": "admin-security-enforcement" }}
                onChange={(e) =>
                  updateField(
                    "integrityEnforcement",
                    e.target.value as SecurityForm["integrityEnforcement"],
                  )
                }
              >
                <MenuItem value="off" data-testid="admin-security-enforcement-off">
                  off
                </MenuItem>
                <MenuItem value="log_only" data-testid="admin-security-enforcement-log-only">
                  log_only
                </MenuItem>
                <MenuItem value="enforce" data-testid="admin-security-enforcement-enforce">
                  enforce
                </MenuItem>
              </TextField>
              <FormControlLabel
                control={
                  <Switch
                    data-testid="admin-security-require-licensed"
                    checked={current.integrityRequireLicensed}
                    disabled={submission.busy}
                    onChange={(_, checked) => updateField("integrityRequireLicensed", checked)}
                  />
                }
                label={copy.requireLicensed}
              />
            </Stack>
          </Panel>

          <Panel title={copy.locationSection}>
            <Stack spacing={2}>
              <TextField
                type="number"
                label={copy.maxAccuracyM}
                value={current.locationMoneyMaxAccuracyM}
                disabled={submission.busy}
                {...fields.fieldProps("locationMoneyMaxAccuracyM", {
                  testId: "admin-security-max-accuracy",
                })}
                inputProps={{ min: 10, max: 5000, "data-testid": "admin-security-max-accuracy" }}
                onChange={(e) => updateField("locationMoneyMaxAccuracyM", Number(e.target.value))}
              />
              <TextField
                type="number"
                label={copy.maxAgeS}
                value={current.locationMoneyMaxAgeS}
                disabled={submission.busy}
                {...fields.fieldProps("locationMoneyMaxAgeS", {
                  testId: "admin-security-max-age",
                })}
                inputProps={{ min: 10, max: 300, "data-testid": "admin-security-max-age" }}
                onChange={(e) => updateField("locationMoneyMaxAgeS", Number(e.target.value))}
              />
              <TextField
                type="number"
                label={copy.maxSpeedKmh}
                value={current.locationMoneyMaxSpeedKmh}
                disabled={submission.busy}
                {...fields.fieldProps("locationMoneyMaxSpeedKmh", {
                  testId: "admin-security-max-speed",
                })}
                inputProps={{ min: 10, max: 1000, "data-testid": "admin-security-max-speed" }}
                onChange={(e) => updateField("locationMoneyMaxSpeedKmh", Number(e.target.value))}
              />
              <TextField
                type="number"
                label={copy.minTravelKm}
                value={current.locationMoneyMinTravelKm}
                disabled={submission.busy}
                {...fields.fieldProps("locationMoneyMinTravelKm", {
                  testId: "admin-security-min-travel",
                })}
                inputProps={{ min: 1, max: 500, "data-testid": "admin-security-min-travel" }}
                onChange={(e) => updateField("locationMoneyMinTravelKm", Number(e.target.value))}
              />
              <TextField
                type="number"
                label={copy.baselineResetH}
                value={current.locationMoneyBaselineResetH}
                disabled={submission.busy}
                {...fields.fieldProps("locationMoneyBaselineResetH", {
                  testId: "admin-security-baseline-reset",
                })}
                inputProps={{ min: 1, max: 720, "data-testid": "admin-security-baseline-reset" }}
                onChange={(e) => updateField("locationMoneyBaselineResetH", Number(e.target.value))}
              />
              <FormControlLabel
                control={
                  <Switch
                    data-testid="admin-security-allow-approximate"
                    checked={current.locationMoneyAllowApproximate}
                    disabled={submission.busy}
                    onChange={(_, checked) => updateField("locationMoneyAllowApproximate", checked)}
                  />
                }
                label={copy.allowApproximate}
              />
              <FormControlLabel
                control={
                  <Switch
                    data-testid="admin-security-india-bounds"
                    checked={current.locationMoneyIndiaBounds}
                    disabled={submission.busy}
                    onChange={(_, checked) => updateField("locationMoneyIndiaBounds", checked)}
                  />
                }
                label={copy.indiaBounds}
              />
            </Stack>
          </Panel>

          <Panel title={copy.sessionSection}>
            <Stack spacing={2}>
              <TextField
                data-testid="admin-security-single-session-field"
                select
                label={copy.singleSession}
                value={current.singleSession}
                disabled={submission.busy}
                inputProps={{ "data-testid": "admin-security-single-session" }}
                onChange={(e) =>
                  updateField("singleSession", e.target.value as SecurityForm["singleSession"])
                }
              >
                <MenuItem value="off" data-testid="admin-security-single-session-off">
                  {copy.singleSessionOptions.off}
                </MenuItem>
                <MenuItem
                  value="web_and_app_each"
                  data-testid="admin-security-single-session-web-and-app-each"
                >
                  {copy.singleSessionOptions.web_and_app_each}
                </MenuItem>
                <MenuItem value="one_total" data-testid="admin-security-single-session-one-total">
                  {copy.singleSessionOptions.one_total}
                </MenuItem>
              </TextField>
            </Stack>
          </Panel>

          <TextField
            label={copy.reason}
            value={reason}
            disabled={submission.busy}
            autoComplete="off"
            {...fields.fieldProps("reason", {
              testId: "admin-security-settings-reason",
            })}
            inputProps={{ maxLength: 500, "data-testid": "admin-security-settings-reason" }}
            onChange={(e) => {
              setReason(e.target.value);
              fields.clearError("reason");
              setSaved(false);
            }}
          />

          <Button
            type="submit"
            variant="contained"
            disabled={submission.busy}
            testId="admin-security-settings-save"
            sx={{ alignSelf: "flex-start" }}
          >
            {copy.save}
          </Button>
          {saved && (
            <Alert severity="success" data-testid="admin-security-settings-saved">
              {copy.saved}
            </Alert>
          )}
          {submission.error && (
            <Alert severity="error" data-testid="admin-security-settings-save-error">
              {submission.error.text}
            </Alert>
          )}
        </Stack>
      )}
    </Stack>
  );
}
