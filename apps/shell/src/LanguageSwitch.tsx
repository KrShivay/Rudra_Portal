import { useId, useState } from "react";
import { Button, Menu, MenuItem } from "@mui/material";
import TranslateOutlined from "@mui/icons-material/TranslateOutlined";
import { useLanguage } from "@rd/ui";
import { useLocale } from "@rd/platform";
import { languageSwitchMessages } from "./messages";

type Choices = ReturnType<typeof useLanguageChoices>;

/** The chosen locale plus the locales on offer (server list, else EN/HI). */
export function useLanguageChoices() {
  const { locale, locales, setLocale } = useLocale();
  return { locale, locales, setLocale };
}

function nameOf(tag: string, nativeName: string) {
  return tag === "en" || tag === "hi" ? languageSwitchMessages[tag] : nativeName;
}

/** Language choices as radio menu items, for placing inside another menu. */
export function languageMenuItems(testId: string, choices: Choices, onSelect?: () => void) {
  return choices.locales.map(({ tag, nativeName }) => (
    <MenuItem
      key={tag}
      role="menuitemradio"
      aria-checked={choices.locale === tag}
      selected={choices.locale === tag}
      lang={tag}
      data-testid={`${testId}-${tag}`}
      onClick={() => {
        choices.setLocale(tag);
        onSelect?.();
      }}
    >
      {nameOf(tag, nativeName)}
    </MenuItem>
  ));
}

export function LanguageSwitch({ testId }: { testId: string }) {
  const { language } = useLanguage();
  const choices = useLanguageChoices();
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  const id = useId();
  const label = languageSwitchMessages.label[language];
  const shortName =
    choices.locale === "en" || choices.locale === "hi"
      ? languageSwitchMessages.short[choices.locale]
      : choices.locale.toUpperCase();
  return (
    <>
      <Button
        color="inherit"
        aria-label={`${label}, ${shortName}`}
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
        {shortName}
      </Button>
      <Menu
        anchorEl={anchor}
        open={Boolean(anchor)}
        onClose={() => setAnchor(null)}
        disableScrollLock
        MenuListProps={{ id, "aria-label": label }}
        PaperProps={{ sx: { bgcolor: "var(--rd-fx-surface)" } }}
      >
        {languageMenuItems(testId, choices, () => setAnchor(null))}
      </Menu>
    </>
  );
}
