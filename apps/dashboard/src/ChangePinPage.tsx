import { useState, type FormEvent } from "react";
import { changeCredential } from "@rd/api-client";
import { useSessionActions } from "@rd/platform";
import { Button, PinInput, Stack } from "@rd/ui";
import {
  confirmationError,
  CredentialError,
  credentialFields,
  CredentialFrame,
  CredentialSuccess,
  useCredentialTask,
  weakPinHint,
} from "./credential-change";

export function Component() {
  const { refresh, logout } = useSessionActions();
  const { dispatch, run, busy, feedback, remaining } = useCredentialTask();
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [done, setDone] = useState(false);
  const locked = feedback?.code === "PIN_LOCKED";
  const mismatch = confirmation.length === 6 && confirmation !== next;
  const ready = current.length === 6 && next.length === 6 && next === confirmation;

  function submit(event: FormEvent) {
    event.preventDefault();
    if (!ready || locked || busy || remaining) return;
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
            component="form"
            autoComplete="off"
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
              onChange={setCurrent}
              autoFocus
              readOnly={busy || locked}
            />
            <PinInput
              testId="profile-pin-next"
              label="New PIN"
              value={next}
              onChange={setNext}
              helperText={weakPinHint}
              readOnly={busy || locked}
            />
            <PinInput
              testId="profile-pin-confirm"
              label="Confirm PIN"
              value={confirmation}
              onChange={setConfirmation}
              error={mismatch ? confirmationError : undefined}
              readOnly={busy || locked}
            />
            <Button
              data-testid="profile-pin-submit"
              type="submit"
              variant="contained"
              disabled={!ready || busy || locked || remaining > 0}
            >
              Change PIN
            </Button>
          </Stack>
        </>
      )}
    </CredentialFrame>
  );
}
