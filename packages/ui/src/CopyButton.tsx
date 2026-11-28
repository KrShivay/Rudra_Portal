import { useState } from "react";
import { Box, Button, Snackbar } from "@mui/material";
import { visuallyHidden } from "@mui/utils";
import { useOptionalToast } from "./ToastProvider";

export type CopyButtonProps = { text: string; label?: string };

/** Copy text to the clipboard and announce the outcome. */
export function CopyButton({ text, label = "Copy" }: CopyButtonProps) {
  const notify = useOptionalToast();
  const [feedback, setFeedback] = useState<{ message: string }>();
  const [visible, setVisible] = useState(false);

  async function copy() {
    let message = "Copied to clipboard";
    let severity: "success" | "error" = "success";
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      message = "Could not copy to clipboard";
      severity = "error";
    }
    if (notify) {
      notify({ message, severity });
    } else {
      setFeedback({ message });
      setVisible(true);
    }
  }

  return (
    <>
      <Button
        size="small"
        aria-label={label}
        onClick={() => void copy()}
        sx={{
          minWidth: 0,
          flexShrink: 0,
          whiteSpace: "nowrap",
          "@media print": { display: "none" },
        }}
      >
        Copy
      </Button>
      {!notify && (
        <>
          <Box aria-live="polite" sx={visuallyHidden}>
            {visible && feedback?.message}
          </Box>
          {feedback && (
            <Snackbar
              data-portal-chrome
              open={visible}
              autoHideDuration={3000}
              onClose={(_event, reason) => {
                if (reason !== "clickaway") setVisible(false);
              }}
              message={feedback.message}
              ContentProps={{ role: "presentation" }}
            />
          )}
        </>
      )}
    </>
  );
}
