// eslint-disable-next-line @typescript-eslint/triple-slash-reference -- Include the asset declaration for the shared mark.
/// <reference path="../../../packages/ui/src/assets.d.ts" />

import { useId, type FormEvent, type PropsWithChildren } from "react";
import { TextField } from "@mui/material";
import { SensitiveInput, Alert, Box, Button, Paper, Stack, Typography } from "@rd/ui";
import brandMark from "../../../assets/brand/brand-logo-mark.svg?raw";
import { api } from "./api/generated-api";
import { field, useSubmission } from "./forms";
import { messages as m } from "./messages";
import { signedIn, useAdminDispatch } from "./store";

function AdminBrand({ markSize = 36 }: { markSize?: number }) {
  return (
    <Stack direction="row" alignItems="center" gap={0.75}>
      <Box
        component="span"
        aria-hidden="true"
        sx={{
          width: markSize,
          height: markSize,
          flexShrink: 0,
          "& svg": { display: "block", width: "100%", height: "100%" },
        }}
        dangerouslySetInnerHTML={{ __html: brandMark }}
      />
      <Typography component="span" fontWeight={600} noWrap>
        {m.app}
      </Typography>
    </Stack>
  );
}

export function AuthCard({ children }: PropsWithChildren) {
  return (
    <Box
      component="main"
      data-testid="admin-auth-card"
      sx={{ flex: 1, display: "grid", placeItems: "center", px: 2, py: 3 }}
    >
      <Paper
        variant="outlined"
        sx={{
          width: "100%",
          maxWidth: 464,
          p: { xs: 3, sm: 4 },
          borderRadius: "var(--rd-fx-radius-card)",
          boxShadow: "var(--rd-fx-elevation-xs)",
        }}
      >
        <Stack spacing={3}>
          <AdminBrand markSize={40} />
          {children}
        </Stack>
      </Paper>
    </Box>
  );
}

export function AuthForm({ mustChange = false }: { mustChange?: boolean }) {
  const dispatch = useAdminDispatch();
  const { busy, error, run } = useSubmission();
  const weakPassword = mustChange && error?.code === "WEAK_PASSWORD";
  const credentialId = useId();
  const emailName = `${credentialId}-1`;
  const passwordName = mustChange ? "current" : `${credentialId}-2`;
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    void run(async () => {
      const profile = mustChange
        ? await dispatch(
            api.endpoints.postV1PasswordChange.initiate(
              {
                body: {
                  currentPassword: field(data, passwordName),
                  newPassword: field(data, "new"),
                },
              },
              { track: false },
            ),
          ).unwrap()
        : await dispatch(
            api.endpoints.postV1Login.initiate(
              {
                body: { email: field(data, emailName).trim(), password: field(data, passwordName) },
              },
              { track: false },
            ),
          ).unwrap();
      dispatch(signedIn(profile));
    });
  }

  return (
    <AuthCard>
      <Stack
        component="form"
        autoComplete="off"
        spacing={3}
        onSubmit={submit}
        data-testid="admin-auth-form"
      >
        <Typography component="h1" variant="h1">
          {mustChange ? m.changePassword : m.login}
        </Typography>
        {mustChange && <Typography color="text.secondary">{m.changePrompt}</Typography>}
        {error && !weakPassword && (
          <Alert severity="error" data-testid="admin-auth-error">
            {error.text}
          </Alert>
        )}
        {!mustChange && (
          <TextField
            data-testid="admin-auth-email-field"
            label={m.email}
            name={emailName}
            type="email"
            autoComplete="off"
            inputProps={{ maxLength: 254, "data-testid": "admin-auth-email" }}
            required
          />
        )}
        <SensitiveInput
          label={mustChange ? m.currentPassword : m.password}
          name={passwordName}
          testId="admin-auth-password"
          autoComplete="new-password"
          required
          inputProps={{ maxLength: 1024 }}
          autoFocus={mustChange}
        />
        {mustChange && (
          <SensitiveInput
            label={m.newPassword}
            name="new"
            testId="admin-auth-new-password"
            autoComplete="new-password"
            required
            error={weakPassword}
            helperText={weakPassword ? m.weakPassword : undefined}
            FormHelperTextProps={{ "aria-live": "polite" }}
            inputProps={{ minLength: 12, maxLength: 128 }}
          />
        )}
        <Button type="submit" variant="contained" disabled={busy} testId="admin-auth-submit">
          {mustChange ? m.changePassword : m.login}
        </Button>
      </Stack>
    </AuthCard>
  );
}
