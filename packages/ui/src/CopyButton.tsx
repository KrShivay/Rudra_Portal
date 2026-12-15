import { useEffect, useRef, useState } from "react";
import { Box, IconButton, Snackbar, Tooltip } from "@mui/material";
import CheckOutlined from "@mui/icons-material/CheckOutlined";
import ContentCopyOutlined from "@mui/icons-material/ContentCopyOutlined";
import { visuallyHidden } from "@mui/utils";
import { useOptionalToast } from "./ToastProvider";

export type CopyButtonProps = { text: string; label?: string };

/** Copy text to the clipboard and announce the outcome. */
export function CopyButton({ text, label = "Copy" }: CopyButtonProps) {
  const notify = useOptionalToast();
  const [feedback, setFeedback] = useState<{ message: string }>();
  const [visible, setVisible] = useState(false);
  const [copied, setCopied] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout>>();

  useEffect(() => () => clearTimeout(timer.current), []);

  async function copy() {
    let message = "Copied to clipboard";
    let severity: "success" | "error" = "success";
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      clearTimeout(timer.current);
      timer.current = setTimeout(() => setCopied(false), 1800);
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
      <Tooltip title={copied ? "Copied" : label}>
        <IconButton
          size="small"
          aria-label={label}
          onClick={() => void copy()}
          sx={{
            flexShrink: 0,
            "@media print": { display: "none" },
          }}
        >
          {copied ? (
            <CheckOutlined fontSize="small" color="success" />
          ) : (
            <ContentCopyOutlined fontSize="small" />
          )}
        </IconButton>
      </Tooltip>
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
