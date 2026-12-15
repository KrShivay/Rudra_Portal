import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { useLanguage, useSessionActions } from "@rd/platform";
import { creditMessages } from "./messages";

export function useCreditTpin() {
  const { language } = useLanguage();
  const { refresh } = useSessionActions();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const [feedback, setFeedback] = useState<{ error: string; attemptsLeft?: number }>();

  function close() {
    setFeedback(undefined);
    setOpen(false);
  }

  function handle(error: unknown) {
    const { code, attemptsLeft } =
      (error as { data?: { code?: string; attemptsLeft?: number } }).data ?? {};
    if (code === "TPIN_INVALID") {
      setFeedback({ error: creditMessages[language].tpinInvalid, attemptsLeft });
      return true;
    }
    close();
    if (code === "TPIN_SETUP_REQUIRED") {
      void refresh();
      void navigate("/setup", { replace: true });
      return true;
    }
    return false;
  }

  return { open, feedback, start: () => setOpen(true), close, handle };
}
