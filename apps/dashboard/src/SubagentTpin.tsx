import { useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { describeApiError, useSessionActions } from "@rd/platform";
import { TpinDialog, useToast } from "@rd/ui";

const errorCode = (error: unknown) => (error as { data?: { code?: string } })?.data?.code;

// Confirms one sub-agent write with the TPIN. A retry of the same request reuses its idempotency
// key; a rejected request gets a new key next time. The TPIN never leaves this component's call.
export function SubagentTpin<T>({
  open,
  title,
  summary,
  payload,
  send,
  onDone,
  onCancel,
  onProblem,
}: {
  open: boolean;
  title: string;
  summary: string;
  // Anything that identifies the request, so an edited request gets a new key.
  payload: string;
  send: (tpin: string, key: string) => Promise<T>;
  onDone: (result: T) => void;
  onCancel: () => void;
  onProblem: (message: string) => void;
}) {
  const { notify } = useToast();
  const { refresh } = useSessionActions();
  const navigate = useNavigate();
  const attempt = useRef<{ payload: string; key: string }>();
  const [busy, setBusy] = useState(false);
  const [tpinError, setTpinError] = useState<{ error: string; attemptsLeft?: number }>();

  async function submit(tpin: string) {
    if (busy) return;
    if (attempt.current?.payload !== payload)
      attempt.current = { payload, key: crypto.randomUUID() };
    setBusy(true);
    setTpinError(undefined);
    try {
      const task = send(tpin, attempt.current.key);
      tpin = "";
      const result = await task;
      attempt.current = undefined;
      onDone(result);
    } catch (error) {
      const code = errorCode(error);
      if (code === "TPIN_INVALID") {
        const { attemptsLeft } = (error as { data: { attemptsLeft?: number } }).data;
        setTpinError({ error: "Incorrect TPIN.", attemptsLeft });
      } else if (code === "TPIN_SETUP_REQUIRED") {
        void refresh();
        void navigate("/setup", { replace: true });
      } else if (code === "TPIN_LOCKED") {
        notify({ message: "TPIN locked — contact support" });
        onCancel();
      } else {
        if (code && code !== "REQUEST_IN_PROGRESS" && code !== "SERVICE_UNAVAILABLE")
          attempt.current = undefined;
        onProblem(describeApiError(error).message);
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <TpinDialog
      testId="subagent-tpin"
      open={open}
      title={title}
      amountLabel={summary}
      onCancel={onCancel}
      onSubmit={(tpin) => void submit(tpin)}
      busy={busy}
      {...tpinError}
    />
  );
}
