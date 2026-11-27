import { useEffect } from "react";

const typing =
  "input, textarea, select, [role=textbox], [role=combobox], [contenteditable]:not([contenteditable=false])";
const overlay =
  '[role="dialog"]:not([aria-hidden="true"]), [role="alertdialog"], dialog[open], [aria-expanded="true"][aria-haspopup="menu"]';

/**
 * Run `handle` for unmodified "n" and 1-9 key presses. Ignored while typing or when a dialog or
 * menu is open. Return false from `handle` to leave the key press unhandled.
 */
export function useKeyShortcuts(enabled: boolean, handle: (key: string) => boolean | void) {
  useEffect(() => {
    if (!enabled) return;
    function onKeyDown(event: KeyboardEvent) {
      if (
        event.defaultPrevented ||
        event.repeat ||
        event.isComposing ||
        event.altKey ||
        event.ctrlKey ||
        event.metaKey ||
        event.shiftKey ||
        !/^([nN]|[1-9])$/.test(event.key) ||
        (event.target as Element).closest?.(typing) ||
        document.querySelector(overlay)
      )
        return;
      if (handle(event.key) !== false) event.preventDefault();
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  });
}
