import { useState, type FormEvent } from "react";
import VisibilityOutlined from "@mui/icons-material/VisibilityOutlined";
import VisibilityOffOutlined from "@mui/icons-material/VisibilityOffOutlined";
import { IconButton, InputAdornment, TextField } from "@mui/material";
import { changeCredential } from "@rd/api-client";
import { useSessionActions } from "@rd/platform";
import { Button, Stack } from "@rd/ui";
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
  const [visible, setVisible] = useState(false);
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
      setVisible(false);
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
            <TextField
              label="Current password"
              type="password"
              autoComplete="new-password"
              value={current}
              onChange={(event) => setCurrent(event.target.value)}
              required
              autoFocus
              inputProps={{ maxLength: 1024, readOnly: busy }}
            />
            <TextField
              label="New password"
              type={visible ? "text" : "password"}
              autoComplete="new-password"
              value={next}
              onChange={(event) => {
                setNext(event.target.value);
                if (weakPassword) clearFeedback();
              }}
              required
              error={weakPassword}
              helperText={
                weakPassword
                  ? "Choose a less predictable password. Try a passphrase with unrelated words."
                  : "Use 12 to 128 characters."
              }
              FormHelperTextProps={{ "aria-live": "polite" }}
              inputProps={{ minLength: 12, maxLength: 128, readOnly: busy }}
              InputProps={{
                endAdornment: (
                  <InputAdornment position="end">
                    <IconButton
                      aria-label={visible ? "Hide new password" : "Show new password"}
                      disabled={busy}
                      onClick={() => setVisible(!visible)}
                      edge="end"
                    >
                      {visible ? <VisibilityOffOutlined /> : <VisibilityOutlined />}
                    </IconButton>
                  </InputAdornment>
                ),
              }}
            />
            <TextField
              label="Confirm password"
              type="password"
              autoComplete="new-password"
              value={confirmation}
              onChange={(event) => setConfirmation(event.target.value)}
              required
              error={mismatch}
              helperText={mismatch ? "Enter the same password in both fields." : undefined}
              inputProps={{ maxLength: 128, readOnly: busy }}
            />
            <Button type="submit" variant="contained" disabled={!ready || busy || remaining > 0}>
              Change password
            </Button>
          </Stack>
        </>
      )}
    </CredentialFrame>
  );
}
