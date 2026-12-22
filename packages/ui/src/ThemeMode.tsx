import {
  createContext,
  useContext,
  useEffect,
  useId,
  useLayoutEffect,
  useState,
  type PropsWithChildren,
} from "react";
import { IconButton, Menu, MenuItem } from "@mui/material";
import ContrastOutlined from "@mui/icons-material/ContrastOutlined";
import { ThemeProvider } from "./theme";
import type { PaletteModeColors } from "@rd/tokens";

export type ThemeMode = "light" | "dark" | "system";
const storageKey = "rd-theme-mode";
const darkPreference = "(prefers-color-scheme: dark)";
const labels = { light: "Light", dark: "Dark", system: "System" } as const;

function readMode(): ThemeMode {
  try {
    const value = window.localStorage.getItem(storageKey);
    return value === "light" || value === "dark" ? value : "system";
  } catch {
    return "system";
  }
}

const ThemeModeContext = createContext<{
  mode: ThemeMode;
  setMode: (mode: ThemeMode) => void;
} | null>(null);

export function ThemeModeProvider({
  brandColors,
  children,
}: PropsWithChildren<{ brandColors?: Partial<PaletteModeColors> }>) {
  const [mode, setMode] = useState(readMode);
  const [systemDark, setSystemDark] = useState(
    () => typeof window !== "undefined" && Boolean(window.matchMedia?.(darkPreference).matches),
  );

  useEffect(() => {
    const query = window.matchMedia?.(darkPreference);
    if (!query) return;
    const update = () => setSystemDark(query.matches);
    query.addEventListener("change", update);
    update();
    return () => query.removeEventListener("change", update);
  }, []);

  const resolved = mode === "system" ? (systemDark ? "dark" : "light") : mode;
  useLayoutEffect(() => {
    document.documentElement.dataset.rdTheme = resolved;
    window.dispatchEvent(new CustomEvent("rd-theme-change", { detail: resolved }));
  }, [resolved]);

  function changeMode(next: ThemeMode) {
    setMode(next);
    try {
      window.localStorage.setItem(storageKey, next);
    } catch {
      // A blocked storage preference still applies to this visit.
    }
  }

  return (
    <ThemeModeContext.Provider value={{ mode, setMode: changeMode }}>
      <ThemeProvider mode={resolved} brandColors={brandColors}>
        {children}
      </ThemeProvider>
    </ThemeModeContext.Provider>
  );
}

export function useThemeMode() {
  const context = useContext(ThemeModeContext);
  if (!context) throw new Error("ThemeModeProvider is missing.");
  return context;
}

export function ThemeModeSwitch() {
  const { mode, setMode } = useThemeMode();
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  const id = useId();
  return (
    <>
      <IconButton
        id={id}
        aria-label={`Theme: ${labels[mode]}`}
        aria-haspopup="menu"
        aria-expanded={Boolean(anchor)}
        onClick={(event) => setAnchor(event.currentTarget)}
        color="inherit"
      >
        <ContrastOutlined fontSize="small" />
      </IconButton>
      <Menu
        anchorEl={anchor}
        open={Boolean(anchor)}
        onClose={() => setAnchor(null)}
        MenuListProps={{ "aria-labelledby": id }}
        disableScrollLock
      >
        {(Object.keys(labels) as ThemeMode[]).map((option) => (
          <MenuItem
            key={option}
            role="menuitemradio"
            aria-checked={mode === option}
            selected={mode === option}
            onClick={() => {
              setMode(option);
              setAnchor(null);
            }}
          >
            {labels[option]}
          </MenuItem>
        ))}
      </Menu>
    </>
  );
}
