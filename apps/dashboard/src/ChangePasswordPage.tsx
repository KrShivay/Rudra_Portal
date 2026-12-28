import { useState, type FormEvent } from "react";
import { changeCredential } from "@rd/api-client";
import { useLanguage, useSessionActions } from "@rd/platform";
import {
  Button,
  isValidNewPassword,
  PasswordStrengthHint,
  SensitiveInput,
  Stack,
  useFieldErrors,
} from "@rd/ui";
import {
  CredentialError,
  credentialFields,
  CredentialFrame,
  CredentialSuccess,
  useCredentialTask,
} from "./credential-change";
import { dashboardMessages } from "./messages";

export function Component() {
  const { language } = useLanguage();
  const msg = dashboardMessages[language];
  const { refresh } = useSessionActions();
  const { dispatch, run, busy, feedback, remaining, clearFeedback } = useCredentialTask();
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [done, setDone] = useState(false);
  const fields = useFieldErrors<"current" | "next" | "confirmation">();
  const weakPassword = feedback?.code === "WEAK_PASSWORD";

  function submit(event: FormEvent) {
    event.preventDefault();
    if (busy || remaining) return;
    const ok = fields.validate(() => ({
      current: current ? undefined : msg.currentPasswordRequired,
      next: isValidNewPassword(next) ? undefined : msg.newPasswordRequired,
      confirmation: confirmation && next === confirmation ? undefined : msg.passwordMismatch,
    }));
    if (!ok) return;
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
            ref={fields.formRef}
            component="form"
            autoComplete="off"
            noValidate
            onSubmit={submit}
            sx={{
              ...credentialFields,
              "& > .MuiButton-root": { gridColumn: "1 / -1", justifySelf: { md: "start" } },
            }}
          >
            <SensitiveInput
              testId="profile-password-current"
              blockPaste
              label="Current password"
              autoComplete="new-password"
              value={current}
              onChange={(event) => {
                setCurrent(event.target.value);
                fields.clearError("current");
              }}
              required
              autoFocus
              disabled={busy}
              {...fields.fieldProps("current", { testId: "profile-password-current" })}
              inputProps={{ maxLength: 1024, readOnly: busy }}
            />
            <Stack>
              <SensitiveInput
                testId="profile-password-next"
                blockPaste
                label="New password"
                showLabel="Show new password"
                hideLabel="Hide new password"
                autoComplete="new-password"
                value={next}
                onChange={(event) => {
                  setNext(event.target.value);
                  fields.clearError("next");
                  if (weakPassword) clearFeedback();
                }}
                required
                disabled={busy}
                name="next"
                error={weakPassword || fields.errorFor("next")}
                helperText={
                  weakPassword
                    ? msg.weakPassword
                    : fields.helperFor("next", msg.newPasswordRequired)
                }
                FormHelperTextProps={{ "aria-live": "polite" }}
                inputProps={{ minLength: 8, maxLength: 20, readOnly: busy }}
              />
              <PasswordStrengthHint testId="profile-password-next-hint" value={next} />
            </Stack>
            <SensitiveInput
              testId="profile-password-confirm"
              blockPaste
              label="Confirm password"
              autoComplete="new-password"
              value={confirmation}
              onChange={(event) => {
                setConfirmation(event.target.value);
                fields.clearError("confirmation");
              }}
              required
              disabled={busy}
              {...fields.fieldProps("confirmation", { testId: "profile-password-confirm" })}
              inputProps={{ maxLength: 20, readOnly: busy }}
            />
            <Button
              data-testid="profile-password-submit"
              type="submit"
              variant="contained"
              disabled={busy || remaining > 0}
            >
              Change password
            </Button>
          </Stack>
        </>
      )}
    </CredentialFrame>
  );
}
