import { usePlatformMessages } from "./i18n";
import { useContext, useEffect, useId, useSyncExternalStore, type ReactNode } from "react";
import { UNSAFE_DataRouterContext, useBlocker } from "react-router";
import { Box, Button, Dialog, Stack, Typography } from "@rd/ui";

export type LeaveGuardOptions = {
  title?: string;
  message?: string;
  stayLabel?: string;
  leaveLabel?: string;
  /** When true, search-param changes on the same pathname also trigger the guard. Defaults to false. */
  blockSearch?: boolean;
};

export type ActiveLeaveGuard = {
  id: number;
  title: string;
  message: string;
};

let nextGuardId = 0;
let guards: ActiveLeaveGuard[] = [];
const listeners = new Set<() => void>();

function emit() {
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function getSnapshot() {
  return guards;
}

function onBeforeUnload(event: BeforeUnloadEvent) {
  if (guards.length === 0) return;
  event.preventDefault();
  event.returnValue = "";
}

function syncUnload() {
  if (typeof window === "undefined") return;
  if (guards.length > 0) window.addEventListener("beforeunload", onBeforeUnload);
  else window.removeEventListener("beforeunload", onBeforeUnload);
}

export function getActiveLeaveGuards(): readonly ActiveLeaveGuard[] {
  return guards;
}

export function useActiveLeaveGuards(): readonly ActiveLeaveGuard[] {
  return useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
}

export function releaseLeaveGuards() {
  if (guards.length === 0) return;
  guards = [];
  syncUnload();
  emit();
}

export type LeaveGuardDialogProps = {
  open: boolean;
  title: string;
  message: string;
  stayLabel?: string;
  leaveLabel?: string;
  onStay: () => void;
  onLeave: () => void;
};

export function LeaveGuardDialog({
  open,
  title,
  message,
  stayLabel,
  leaveLabel,
  onStay,
  onLeave,
}: LeaveGuardDialogProps) {
  const msg = usePlatformMessages();
  const titleId = useId();
  const messageId = useId();

  if (!open) return null;

  return (
    <Dialog
      open
      disableEscapeKeyDown
      onClose={(_event, reason) => {
        if (reason !== "backdropClick" && reason !== "escapeKeyDown") onStay();
      }}
      fullWidth
      maxWidth="xs"
      aria-labelledby={titleId}
      aria-describedby={messageId}
    >
      <Box sx={{ p: 3 }}>
        <Stack spacing={2}>
          <Typography id={titleId} component="h2" variant="h6">
            {title}
          </Typography>
          <Typography id={messageId} variant="body2" color="text.secondary">
            {message}
          </Typography>
          <Stack direction="row" spacing={1} justifyContent="flex-end" sx={{ pt: 1 }}>
            <Button variant="outlined" onClick={onStay}>
              {stayLabel ?? msg.stay}
            </Button>
            <Button variant="contained" color="error" onClick={onLeave}>
              {leaveLabel ?? msg.leave}
            </Button>
          </Stack>
        </Stack>
      </Box>
    </Dialog>
  );
}

type BlockerProps = Required<LeaveGuardOptions> & { active: boolean };

function LeaveGuardBlocker({
  active,
  title,
  message,
  stayLabel,
  leaveLabel,
  blockSearch,
}: BlockerProps) {
  const blocker = useBlocker(({ currentLocation, nextLocation }) => {
    if (!active) return false;
    if (currentLocation.pathname !== nextLocation.pathname) return true;
    return blockSearch && currentLocation.search !== nextLocation.search;
  });

  useEffect(() => {
    if (!active && blocker.state === "blocked") {
      blocker.reset();
    }
  }, [active, blocker]);

  return (
    <LeaveGuardDialog
      open={blocker.state === "blocked"}
      title={title}
      message={message}
      stayLabel={stayLabel}
      leaveLabel={leaveLabel}
      onStay={() => {
        if (blocker.state === "blocked") blocker.reset();
      }}
      onLeave={() => {
        if (blocker.state === "blocked") blocker.proceed();
      }}
    />
  );
}

/**
 * Guards against leaving a page while `active` is true.
 * Blocks browser unload with `beforeunload`, and blocks in-app navigation via
 * React Router `useBlocker` when rendered inside a data router.
 *
 * Render the returned node anywhere inside the guarded component.
 */
export function useLeaveGuard(active: boolean, options: LeaveGuardOptions = {}): ReactNode {
  const msg = usePlatformMessages();
  const inDataRouter = Boolean(useContext(UNSAFE_DataRouterContext));
  const title = options.title ?? msg.leavePage;
  const message = options.message ?? msg.leavePageWarning;
  const stayLabel = options.stayLabel ?? msg.stay;
  const leaveLabel = options.leaveLabel ?? msg.leave;
  const blockSearch = options.blockSearch ?? false;

  useEffect(() => {
    if (!active) return;
    const entry: ActiveLeaveGuard = { id: ++nextGuardId, title, message };
    guards = [...guards, entry];
    syncUnload();
    emit();
    return () => {
      guards = guards.filter((guard) => guard.id !== entry.id);
      syncUnload();
      emit();
    };
  }, [active, title, message]);

  if (!inDataRouter) return null;

  return (
    <LeaveGuardBlocker
      active={active}
      title={title}
      message={message}
      stayLabel={stayLabel}
      leaveLabel={leaveLabel}
      blockSearch={blockSearch}
    />
  );
}
