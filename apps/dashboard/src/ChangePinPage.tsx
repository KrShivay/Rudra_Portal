import { useState, type FormEvent } from "react";
import { changeCredential } from "@rd/api-client";
import { useLanguage, useSessionActions } from "@rd/platform";
import { Button, PinInput, Stack, useFieldErrors } from "@rd/ui";
import {
  CredentialError,
  credentialFields,
  CredentialFrame,
  CredentialSuccess,
  useCredentialTask,
  weakPinHint,
} from "./credential-change";
import { dashboardMessages } from "./messages";

export function Component() {
  const { language } = useLanguage();
  const msg = dashboardMessages[language];
  const { refresh, logout } = useSessionActions();
  const { dispatch, run, busy, feedback, remaining } = useCredentialTask();
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [done, setDone] = useState(false);
  const fields = useFieldErrors<"current" | "next" | "confirmation">();
  const locked = feedback?.code === "PIN_LOCKED";

  function submit(event: FormEvent) {
    event.preventDefault();
    if (locked || busy || remaining) return;
    const ok = fields.validate(() => ({
      current: current.length === 6 ? undefined : msg.pinRequired,
      next: next.length === 6 ? undefined : msg.pinRequired,
      confirmation:
        confirmation.length === 6 && confirmation === next ? undefined : msg.codeMismatch,
    }));
    if (!ok) return;
    void run(async () => {
      const request = dispatch(
        changeCredential("changePin", { currentPin: current, newPin: next }),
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
    <CredentialFrame title="Change PIN">
      {done ? (
        <CredentialSuccess>Your PIN has been changed.</CredentialSuccess>
      ) : (
        <>
          <CredentialError feedback={feedback} remaining={remaining}>
            {locked && ( // eslint-disable-next-line rd/require-test-id -- Dashboard async bundle budget.
              <Button onClick={() => void logout().catch(() => {})}>Sign out</Button>
            )}
          </CredentialError>
          <Stack
            ref={fields.formRef}
            component="form"
            autoComplete="off"
            noValidate
            onSubmit={submit}
            sx={{
              ...credentialFields,
              "& > .MuiStack-root": { width: "100%", maxWidth: 420 },
              "& > .MuiButton-root": { gridColumn: "1 / -1", justifySelf: { md: "start" } },
            }}
          >
            <PinInput
              testId="profile-pin-current"
              label="Current PIN"
              value={current}
              onChange={(value) => {
                setCurrent(value);
                fields.clearError("current");
              }}
              error={fields.helperFor("current")}
              autoFocus
              readOnly={busy || locked}
            />
            <PinInput
              testId="profile-pin-next"
              label="New PIN"
              value={next}
              onChange={(value) => {
                setNext(value);
                fields.clearError("next");
              }}
              error={fields.helperFor("next")}
              helperText={weakPinHint}
              readOnly={busy || locked}
            />
            <PinInput
              testId="profile-pin-confirm"
              label="Confirm PIN"
              value={confirmation}
              onChange={(value) => {
                setConfirmation(value);
                fields.clearError("confirmation");
              }}
              error={fields.helperFor("confirmation")}
              readOnly={busy || locked}
            />
            <Button
              data-testid="profile-pin-submit"
              type="submit"
              variant="contained"
              disabled={busy || locked || remaining > 0}
            >
              Change PIN
            </Button>
          </Stack>
        </>
      )}
    </CredentialFrame>
  );
}
