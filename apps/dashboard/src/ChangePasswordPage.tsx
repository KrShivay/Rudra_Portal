import { useState, type FormEvent } from "react";
import { changeCredential } from "@rd/api-client";
import { useSessionActions } from "@rd/platform";
import { Button, SensitiveInput, Stack } from "@rd/ui";
import {
  CredentialError,
  credentialFields,
  CredentialFrame,
  CredentialSuccess,
  useCredentialTask,
} from "./credential-change";

export function Component() {
  const { refresh } = useSessionActions();
  const { dispatch, run, busy, feedback, remaining, clearFeedback } = useCredentialTask();
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [done, setDone] = useState(false);
  const mismatch = Boolean(confirmation) && next !== confirmation;
  const weakPassword = feedback?.code === "WEAK_PASSWORD";
  const ready =
    Boolean(current) && next.length >= 12 && next.length <= 128 && next === confirmation;

  function submit(event: FormEvent) {
    event.preventDefault();
    if (!ready || busy || remaining) return;
    void run(async () => {
      const request = dispatch(
        changeCredential("changePassword", {
          currentPassword: current,
          newPassword: next,
        }),
      );
      setCurrent("");
      setNext("");
      setConfirmation("");
      await request;
      await refresh(undefined, { background: true });
      setDone(true);
    });
  }

  return (
    <CredentialFrame title="Change password">
      {done ? (
        <CredentialSuccess>Your password has been changed.</CredentialSuccess>
      ) : (
        <>
          <CredentialError feedback={weakPassword ? undefined : feedback} remaining={remaining} />
          <Stack
            component="form"
            autoComplete="off"
            onSubmit={submit}
            sx={{
              ...credentialFields,
              "& > .MuiButton-root": { gridColumn: "1 / -1", justifySelf: { md: "start" } },
            }}
          >
            <SensitiveInput
              testId="profile-password-current"
              label="Current password"
              autoComplete="new-password"
              value={current}
              onChange={(event) => setCurrent(event.target.value)}
              required
              autoFocus
              disabled={busy}
              inputProps={{ maxLength: 1024, readOnly: busy }}
            />
            <SensitiveInput
              testId="profile-password-next"
              label="New password"
              showLabel="Show new password"
              hideLabel="Hide new password"
              autoComplete="new-password"
              value={next}
              onChange={(event) => {
                setNext(event.target.value);
                if (weakPassword) clearFeedback();
              }}
              required
              disabled={busy}
              error={weakPassword}
              helperText={
                weakPassword
                  ? "Choose a less predictable password. Try a passphrase with unrelated words."
                  : "Use 12 to 128 characters."
              }
              FormHelperTextProps={{ "aria-live": "polite" }}
              inputProps={{ minLength: 12, maxLength: 128, readOnly: busy }}
            />
            <SensitiveInput
              testId="profile-password-confirm"
              label="Confirm password"
              autoComplete="new-password"
              value={confirmation}
              onChange={(event) => setConfirmation(event.target.value)}
              required
              disabled={busy}
              error={mismatch}
              helperText={mismatch ? "Enter the same password in both fields." : undefined}
              inputProps={{ maxLength: 128, readOnly: busy }}
            />
            <Button
              data-testid="profile-password-submit"
              type="submit"
              variant="contained"
              disabled={!ready || busy || remaining > 0}
            >
              Change password
            </Button>
          </Stack>
        </>
      )}
    </CredentialFrame>
  );
}
