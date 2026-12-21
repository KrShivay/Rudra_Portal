import { useId, type FormEvent, type PropsWithChildren } from "react";
import { TextField } from "@mui/material";
import { SensitiveInput, Alert, Box, Button, Paper, Stack, Typography } from "@rd/ui";
import type { KycApi, Staff } from "./api";
import { ApiError } from "./api";
import { RequestError, useSubmission } from "./forms";
import { messages as m } from "./messages";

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
  const auth = useSubmission(mustChange ? "postV1PasswordChange" : "postV1Login");
  const credentialId = useId();
  const emailName = `${credentialId}-1`;
  const passwordName = `${credentialId}-2`;
  const title = mustChange ? "Change password" : m.signIn;

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    const password = String(fields.get(passwordName));
    void auth.run(async () => {
      const staff = mustChange
        ? await api.changePassword(password, String(fields.get("new")))
        : await api.login(String(fields.get(emailName)).trim(), password);
      onSignedIn(staff);
    });
  }

  return (
    <AuthCard>
      <Stack component="form" autoComplete="off" gap={2.5} onSubmit={submit}>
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
                      ? "Choose a stronger password."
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
            inputProps={{ maxLength: 254, "data-testid": "kyc-auth-email" }}
            required
          />
        )}
        <SensitiveInput
          label={mustChange ? "Current password" : m.password}
          name={passwordName}
          testId="kyc-auth-password"
          autoComplete="new-password"
          inputProps={{ maxLength: 1024 }}
          required
        />
        {mustChange && (
          <SensitiveInput
            testId="kyc-auth-new-password"
            label="New password"
            name="new"
            autoComplete="new-password"
            inputProps={{ minLength: 12, maxLength: 128 }}
            required
          />
        )}
        <Button type="submit" variant="contained" disabled={auth.busy} testId="kyc-auth-submit">
          {title}
        </Button>
      </Stack>
    </AuthCard>
  );
}
