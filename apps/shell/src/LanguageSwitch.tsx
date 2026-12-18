import { Box, setLanguage, useLanguage } from "@rd/ui";
import { languageSwitchMessages } from "./messages";

export function LanguageSwitch({ testId }: { testId: string }) {
  const { language } = useLanguage();
  return (
    <Box
      component="select"
      aria-label={languageSwitchMessages.label[language]}
      data-testid={testId}
      value={language}
      onChange={(event) => setLanguage(event.currentTarget.value === "hi" ? "hi" : "en")}
      sx={{
        minHeight: 40,
        px: 0.75,
        flexShrink: 0,
        border: 1,
        borderColor: "divider",
        borderRadius: 1,
        color: "text.primary",
        bgcolor: "background.paper",
        font: "inherit",
        fontSize: "0.8125rem",
      }}
    >
      <option value="en" lang="en">
        {languageSwitchMessages.en}
      </option>
      <option value="hi" lang="hi">
        {languageSwitchMessages.hi}
      </option>
    </Box>
  );
}
