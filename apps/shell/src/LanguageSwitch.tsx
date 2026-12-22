import { useId, useState } from "react";
import { Button, Menu, MenuItem } from "@mui/material";
import TranslateOutlined from "@mui/icons-material/TranslateOutlined";
import { setLanguage, useLanguage, type Language } from "@rd/ui";
import { languageSwitchMessages } from "./messages";

const languages: readonly Language[] = ["en", "hi"];

/** Language choices as radio menu items, for placing inside another menu. */
export function languageMenuItems(testId: string, language: Language, onSelect?: () => void) {
  return languages.map((code) => (
    <MenuItem
      key={code}
      role="menuitemradio"
      aria-checked={language === code}
      selected={language === code}
      lang={code}
      data-testid={`${testId}-${code}`}
      onClick={() => {
        setLanguage(code);
        onSelect?.();
      }}
    >
      {languageSwitchMessages[code]}
    </MenuItem>
  ));
}

export function LanguageSwitch({ testId }: { testId: string }) {
  const { language } = useLanguage();
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  const id = useId();
  const label = languageSwitchMessages.label[language];
  return (
    <>
      <Button
        color="inherit"
        aria-label={`${label}, ${languageSwitchMessages.short[language]}`}
        aria-haspopup="menu"
        aria-expanded={Boolean(anchor)}
        aria-controls={anchor ? id : undefined}
        data-testid={testId}
        startIcon={<TranslateOutlined fontSize="small" />}
        onClick={(event) => setAnchor(event.currentTarget)}
        sx={{
          minWidth: 0,
          minHeight: 40,
          px: 1,
          flexShrink: 0,
          border: "1px solid color-mix(in srgb, currentColor 30%, transparent)",
          "& .MuiButton-startIcon": { mr: 0.5 },
        }}
      >
        {languageSwitchMessages.short[language]}
      </Button>
      <Menu
        anchorEl={anchor}
        open={Boolean(anchor)}
        onClose={() => setAnchor(null)}
        disableScrollLock
        MenuListProps={{ id, "aria-label": label }}
        PaperProps={{ sx: { bgcolor: "var(--rd-fx-surface)" } }}
      >
        {languageMenuItems(testId, language, () => setAnchor(null))}
      </Menu>
    </>
  );
}
