// eslint-disable-next-line @typescript-eslint/triple-slash-reference -- Include the asset declaration for the shared mark.
/// <reference path="../../../packages/ui/src/assets.d.ts" />

import { useId, useState, type FormEvent, type PropsWithChildren } from "react";
import { TextField } from "@mui/material";
import {
  isValidNewPassword,
  PasswordStrengthHint,
  SensitiveInput,
  Alert,
  Box,
  Button,
  Paper,
  Stack,
  Typography,
  useFieldErrors,
  usePackMessages,
} from "@rd/ui";
import brandMark from "../../../assets/brand/brand-logo-mark.svg?raw";
import { api } from "./api/generated-api";
import { useSubmission } from "./forms";
import { messages as bundledMessages } from "./messages";
import { signedIn, useAdminDispatch } from "./store";

function AdminBrand({ markSize = 36 }: { markSize?: number }) {
  const m = usePackMessages("admin.messages", bundledMessages);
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
  const m = usePackMessages("admin.messages", bundledMessages);
  const dispatch = useAdminDispatch();
  const { busy, error, run } = useSubmission();
  const fields = useFieldErrors<"email" | "password" | "new">();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const weakPassword = mustChange && error?.code === "WEAK_PASSWORD";
  const credentialId = useId();
  const emailName = `${credentialId}-1`;
  const passwordName = mustChange ? "current" : `${credentialId}-2`;
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const ok = fields.validate(() => ({
      email:
        !mustChange && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())
          ? m.emailRequired
          : undefined,
      password: password ? undefined : m.passwordEntryRequired,
      new: mustChange && !isValidNewPassword(newPassword) ? m.newPasswordRequired : undefined,
    }));
    if (!ok) return;
    void run(async () => {
      try {
        const profile = mustChange
          ? await dispatch(
              api.endpoints.postAdminAuthV1PasswordChange.initiate(
                {
                  body: {
                    currentPassword: password,
                    newPassword,
                  },
                },
                { track: false },
              ),
            ).unwrap()
          : await dispatch(
              api.endpoints.postAdminAuthV1Login.initiate(
                {
                  body: { email: email.trim(), password },
                },
                { track: false },
              ),
            ).unwrap();
        dispatch(signedIn(profile));
      } catch (err) {
        if (fields.applyServerErrors(err)) return;
        throw err;
      }
    });
  }

  return (
    <AuthCard>
      <Stack
        ref={fields.formRef}
        component="form"
        autoComplete="off"
        noValidate
        spacing={3}
        onSubmit={submit}
        data-testid="admin-auth-form"
      >
        <Typography component="h1" variant="h1">
          {mustChange ? m.changePassword : m.login}
        </Typography>
        {mustChange && <Typography color="text.secondary">{m.changePrompt}</Typography>}
        {error && !weakPassword && !fields.hasErrors && (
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
            value={email}
            onChange={(event) => {
              setEmail(event.target.value);
              fields.clearError("email");
            }}
            error={fields.errorFor("email")}
            helperText={fields.helperFor("email")}
            FormHelperTextProps={fields.helperPropsFor("email", "admin-auth-email") as object}
            inputProps={{ maxLength: 254, "data-testid": "admin-auth-email" }}
            required
          />
        )}
        <SensitiveInput
          label={mustChange ? m.currentPassword : m.password}
          name={passwordName}
          testId="admin-auth-password"
          blockPaste
          autoComplete="new-password"
          value={password}
          onChange={(event) => {
            setPassword(event.target.value);
            fields.clearError("password");
          }}
          error={fields.errorFor("password")}
          helperText={fields.helperFor("password")}
          required
          inputProps={{ maxLength: 1024 }}
          autoFocus={mustChange}
        />
        {mustChange && (
          <Stack>
            <SensitiveInput
              label={m.newPassword}
              name="new"
              testId="admin-auth-new-password"
              blockPaste
              autoComplete="new-password"
              value={newPassword}
              onChange={(event) => {
                setNewPassword(event.target.value);
                fields.clearError("new");
              }}
              required
              error={weakPassword || fields.errorFor("new")}
              helperText={weakPassword ? m.weakPassword : fields.helperFor("new")}
              FormHelperTextProps={{ "aria-live": "polite" }}
              inputProps={{ minLength: 8, maxLength: 20 }}
            />
            <PasswordStrengthHint testId="admin-auth-new-password-hint" value={newPassword} />
          </Stack>
        )}
        <Button type="submit" variant="contained" disabled={busy} testId="admin-auth-submit">
          {mustChange ? m.changePassword : m.login}
        </Button>
      </Stack>
    </AuthCard>
  );
}
