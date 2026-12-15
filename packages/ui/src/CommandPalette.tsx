import { useEffect, useId, useState } from "react";
import { Box, DialogContent, DialogTitle, IconButton, TextField } from "@mui/material";
import Close from "@mui/icons-material/Close";
import { Dialog } from "./Dialog";

export type CommandItem = {
  id: string;
  label: string;
  group?: string;
  keywords?: readonly string[];
  onSelect: () => void;
};

export type CommandPaletteProps = {
  open: boolean;
  onClose: () => void;
  items: readonly CommandItem[];
  title?: string;
};

/** Register the command palette shortcut while enabled. */
export function useCommandShortcut(open: () => void, enabled = true) {
  useEffect(() => {
    if (!enabled) return;
    function onKeyDown(event: KeyboardEvent) {
      if (
        event.defaultPrevented ||
        event.repeat ||
        event.isComposing ||
        event.altKey ||
        event.shiftKey ||
        !(event.metaKey || event.ctrlKey) ||
        event.key.toLowerCase() !== "k"
      ) {
        return;
      }
      event.preventDefault();
      open();
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [enabled, open]);
}

/** Search and run shell-supplied commands in a keyboard-accessible dialog. */
export function CommandPalette({
  open,
  onClose,
  items,
  title = "Search commands",
}: CommandPaletteProps) {
  const id = useId();
  return (
    <Dialog open={open} onClose={onClose} fullWidth maxWidth="sm" aria-labelledby={id}>
      <DialogTitle id={id} sx={{ display: "flex", alignItems: "center", gap: 1 }}>
        {title}
        <IconButton aria-label="Close search" onClick={onClose} sx={{ ml: "auto" }}>
          <Close />
        </IconButton>
      </DialogTitle>
      {open && <CommandResults items={items} onClose={onClose} />}
    </Dialog>
  );
}

function CommandResults({ items, onClose }: Pick<CommandPaletteProps, "items" | "onClose">) {
  const listId = useId();
  const [query, setQuery] = useState("");
  const [activeId, setActiveId] = useState<string>();

  const groups = new Map<string, CommandItem[]>();
  const search = query.trim().toLocaleLowerCase();
  for (const item of items) {
    if (
      ![item.label, item.group ?? "", ...(item.keywords ?? [])]
        .join(" ")
        .toLocaleLowerCase()
        .includes(search)
    )
      continue;
    const group = item.group ?? "";
    if (!groups.has(group)) groups.set(group, []);
    groups.get(group)?.push(item);
  }

  const results = [...groups.values()].flat();
  const activeIndex = results.findIndex(({ id }) => id === activeId);
  const cursor = Math.max(0, activeIndex);
  const optionId = (id: string) => `${listId}-option-${encodeURIComponent(id)}`;
  const activeOption = results[cursor] && optionId(results[cursor].id);

  useEffect(() => {
    if (activeOption) document.getElementById(activeOption)?.scrollIntoView?.({ block: "nearest" });
  }, [activeOption]);

  function select(item: CommandItem) {
    onClose();
    item.onSelect();
  }

  return (
    <DialogContent>
      <TextField
        autoFocus
        fullWidth
        label="Search"
        value={query}
        onChange={(event) => {
          setQuery(event.target.value);
          setActiveId(undefined);
        }}
        inputProps={{
          role: "combobox",
          "aria-autocomplete": "list",
          "aria-expanded": true,
          "aria-controls": listId,
          "aria-activedescendant": activeOption,
        }}
        onKeyDown={(event) => {
          if (event.nativeEvent.isComposing || !results.length) return;
          if (event.key === "ArrowDown" || event.key === "ArrowUp") {
            event.preventDefault();
            const step = event.key === "ArrowDown" ? 1 : -1;
            setActiveId(results[(cursor + step + results.length) % results.length].id);
          } else if (event.key === "Enter") {
            event.preventDefault();
            select(results[cursor]);
          }
        }}
      />
      <Box
        id={listId}
        role="listbox"
        aria-label="Commands"
        sx={{ mt: 1, maxHeight: "min(380px, 45vh)", overflowY: "auto" }}
      >
        {[...groups].map(([group, commands]) => (
          <Box key={group} role="group" aria-label={group || "Commands"} sx={{ py: 0.5 }}>
            {group && (
              <Box
                aria-hidden
                sx={{ py: 0.5, px: 1.5, typography: "caption", color: "text.secondary" }}
              >
                {group}
              </Box>
            )}
            {commands.map((item) => {
              const id = optionId(item.id);
              return (
                <Box
                  key={item.id}
                  id={id}
                  role="option"
                  aria-selected={id === activeOption}
                  onMouseDown={(event) => event.preventDefault()}
                  onClick={() => select(item)}
                  sx={{
                    px: 1.5,
                    py: 1.25,
                    cursor: "pointer",
                    borderRadius: 1,
                    "&[aria-selected=true], &:hover": { bgcolor: "action.selected" },
                  }}
                >
                  {item.label}
                </Box>
              );
            })}
          </Box>
        ))}
      </Box>
      {!results.length && (
        <Box role="status" sx={{ color: "text.secondary" }}>
          No commands found.
        </Box>
      )}
    </DialogContent>
  );
}
