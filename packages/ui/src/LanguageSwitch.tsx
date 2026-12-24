import { useId, useState } from "react";
import { Button, Menu, MenuItem } from "@mui/material";
import TranslateOutlined from "@mui/icons-material/TranslateOutlined";
import { useLanguage } from "./language";
import { useLocale } from "./locale";

const switchLabels = {
  en: { label: "Language", shortEn: "EN", shortHi: "HI", nameEn: "English", nameHi: "हिंदी" },
  hi: { label: "भाषा", shortEn: "EN", shortHi: "हिं", nameEn: "English", nameHi: "हिंदी" },
} as const;

export function LanguageSwitch({ testId = "language-switch" }: { testId?: string }) {
  const { language } = useLanguage();
  const { locale, locales, setLocale } = useLocale();
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  const id = useId();
  const labels = switchLabels[language];
  const shortName =
    locale === "en"
      ? labels.shortEn
      : locale === "hi"
        ? labels.shortHi
        : locale.toUpperCase();

  return (
    <>
      <Button
        color="inherit"
        aria-label={`${labels.label}, ${shortName}`}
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
        MenuListProps={{ id, "aria-label": labels.label }}
        PaperProps={{ sx: { bgcolor: "var(--rd-fx-surface)" } }}
      >
        {locales.map(({ tag, nativeName }) => (
          <MenuItem
            key={tag}
            role="menuitemradio"
            aria-checked={locale === tag}
            selected={locale === tag}
            lang={tag}
            data-testid={`${testId}-${tag}`}
            onClick={() => {
              setLocale(tag);
              setAnchor(null);
            }}
          >
            {tag === "en" ? labels.nameEn : tag === "hi" ? labels.nameHi : nativeName}
          </MenuItem>
        ))}
      </Menu>
    </>
  );
}
