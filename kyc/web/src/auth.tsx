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
import type { KycApi, Staff } from "./api";
import { ApiError } from "./api";
import { RequestError, useSubmission } from "./forms";
import { messages as bundledMessages } from "./messages";

export function AuthCard({ children }: PropsWithChildren) {
  return (
    <Box sx={{ minHeight: "65dvh", display: "grid", placeItems: "center" }}>
      <Paper
        variant="outlined"
        sx={{
          width: "100%",
          maxWidth: 464,
          p: { xs: 3, sm: 4 },
          borderRadius: "var(--rd-fx-radius-card)",
        }}
      >
        {children}
      </Paper>
    </Box>
  );
}

export function AuthForm({
  api,
  onSignedIn,
  mustChange,
  expired,
  denied,
}: {
  api: KycApi;
  onSignedIn: (staff: Staff) => void;
  mustChange?: boolean;
  expired?: boolean;
  denied?: boolean;
}) {
  const m = usePackMessages("kyc.messages", bundledMessages);
  const auth = useSubmission(mustChange ? "postAdminAuthV1PasswordChange" : "postAdminAuthV1Login");
  const fields = useFieldErrors<"email" | "password" | "new">();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const credentialId = useId();
  const emailName = `${credentialId}-1`;
  const passwordName = `${credentialId}-2`;
  const title = mustChange ? "Change password" : m.signIn;

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const ok = fields.validate(() => ({
      email:
        !mustChange && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())
          ? m.emailRequired
          : undefined,
      password: password ? undefined : m.passwordRequired,
      new: mustChange && !isValidNewPassword(newPassword) ? m.newPasswordRequired : undefined,
    }));
    if (!ok) return;
    void auth.run(async () => {
      try {
        const staff = mustChange
          ? await api.changePassword(password, newPassword)
          : await api.login(email.trim(), password);
        onSignedIn(staff);
      } catch (err) {
        if (err instanceof ApiError && err.code === "WEAK_PASSWORD") {
          fields.setFieldError("new", m.weakPassword);
          return;
        }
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
        gap={2.5}
        onSubmit={submit}
      >
        <Typography component="h1" variant="h1">
          {title}
        </Typography>
        {denied && !auth.error && <Alert severity="error">{m.denied}</Alert>}
        {expired && <Alert severity="info">{m.expired}</Alert>}
        {!!auth.error && (
          <RequestError
            error={auth.error}
            message={
              auth.error instanceof ApiError
                ? auth.error.status === 401 && !mustChange
                  ? m.credentials
                  : auth.error.status === 403 && !mustChange
                    ? m.denied
                    : auth.error.code === "WEAK_PASSWORD"
                      ? m.weakPassword
                      : undefined
                : undefined
            }
          />
        )}
        {!mustChange && (
          <TextField
            data-testid="kyc-auth-email-field"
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
            FormHelperTextProps={fields.helperPropsFor("email", "kyc-auth-email") as object}
            inputProps={{ maxLength: 254, "data-testid": "kyc-auth-email" }}
            required
          />
        )}
        <SensitiveInput
          label={mustChange ? "Current password" : m.password}
          name={passwordName}
          testId="kyc-auth-password"
          blockPaste
          autoComplete="new-password"
          value={password}
          onChange={(event) => {
            setPassword(event.target.value);
            fields.clearError("password");
          }}
          error={fields.errorFor("password")}
          helperText={fields.helperFor("password")}
          inputProps={{ maxLength: 1024 }}
          required
        />
        {mustChange && (
          <Stack>
            <SensitiveInput
              testId="kyc-auth-new-password"
              blockPaste
              label="New password"
              name="new"
              autoComplete="new-password"
              value={newPassword}
              onChange={(event) => {
                setNewPassword(event.target.value);
                fields.clearError("new");
              }}
              error={fields.errorFor("new")}
              helperText={fields.helperFor("new")}
              inputProps={{ minLength: 8, maxLength: 20 }}
              required
            />
            <PasswordStrengthHint testId="kyc-auth-new-password-hint" value={newPassword} />
          </Stack>
        )}
        <Button type="submit" variant="contained" disabled={auth.busy} testId="kyc-auth-submit">
          {title}
        </Button>
      </Stack>
    </AuthCard>
  );
}
