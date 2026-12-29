import { useEffect } from "react";

// BrowserRouter delegates menu and command navigation to the frame.
export const mayLeave = () => window.dispatchEvent(new Event("admin-leave", { cancelable: true }));

export function useLeaveWarning(dirty: boolean, message: string) {
  useEffect(() => {
    if (!dirty) return;
    const here = history.state?.idx;
    function check(event: Event) {
      if (!window.confirm(message)) event.preventDefault();
    }
    function unload(event: BeforeUnloadEvent) {
      event.preventDefault();
      event.returnValue = true;
    }
    function back(event: PopStateEvent) {
      const delta = here - event.state?.idx;
      if (delta && !mayLeave()) {
        event.stopImmediatePropagation();
        history.go(delta);
      }
    }
    window.addEventListener("admin-leave", check);
    window.addEventListener("beforeunload", unload);
    window.addEventListener("popstate", back, true);
    return () => {
      window.removeEventListener("admin-leave", check);
      window.removeEventListener("beforeunload", unload);
      window.removeEventListener("popstate", back, true);
    };
  }, [dirty, message]);
}
