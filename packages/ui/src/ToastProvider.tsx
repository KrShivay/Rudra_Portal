import { createContext, useCallback, useContext, useState, type PropsWithChildren } from "react";
import { Alert, Box, Snackbar, Typography, type AlertColor } from "@mui/material";
import { visuallyHidden } from "@mui/utils";

type Notification = { message: string; severity?: AlertColor; reference?: string };
const ToastContext = createContext<((toast: Notification) => void) | null>(null);

export function ToastProvider({ children }: PropsWithChildren) {
  const [queue, setQueue] = useState<Notification[]>([]);
  const current = queue[0];

  const notify = useCallback((toast: Notification) => {
    // Same message collapses even with a different request Ref (one toast per failure burst).
    setQueue((items) => (items.at(-1)?.message === toast.message ? items : [...items, toast]));
  }, []);

  function dismiss() {
    setQueue((items) => (items[0] === current ? items.slice(1) : items));
  }

  return (
    <ToastContext.Provider value={notify}>
      {children}
      <Box aria-live="polite" sx={visuallyHidden}>
        {current?.message}
      </Box>
      {current && (
        <Snackbar
          key={current.message}
          open
          data-portal-chrome
          autoHideDuration={6000}
          sx={(theme) => ({
            [theme.breakpoints.down("md")]: {
              bottom: "calc(72px + env(safe-area-inset-bottom, 0px))",
              left: 8,
              right: 8,
              justifyContent: "center",
            },
          })}
          onClose={(_event, reason) => {
            if (reason !== "clickaway") dismiss();
          }}
        >
          <Alert
            role="presentation"
            severity={current.severity ?? "error"}
            variant="filled"
            onClose={dismiss}
          >
            {current.message}
            {current.reference && (
              <Typography
                variant="caption"
                component="div"
                sx={(theme) => ({
                  mt: 0.25,
                  userSelect: "text",
                  color:
                    theme.palette.mode === "dark"
                      ? "var(--rd-fx-background)"
                      : "var(--rd-neutral-0-a900)",
                })}
              >
                Ref: {current.reference}
              </Typography>
            )}
          </Alert>
        </Snackbar>
      )}
    </ToastContext.Provider>
  );
}

export function useOptionalToast() {
  return useContext(ToastContext);
}

export function useToast() {
  const notify = useOptionalToast();
  if (!notify) throw new Error("ToastProvider is missing.");
  return { notify };
}
