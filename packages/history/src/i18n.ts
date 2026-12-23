import { lazyMessages, useLanguage, type Language } from "@rd/ui";
import * as english from "./messages";
import * as pagination from "./pagination-messages";

type English = typeof english & typeof pagination;

/** English literals widened so the Hindi pack fits the same shape. */
type HistoryCopy = {
  [Key in keyof English]: English[Key] extends string ? string : English[Key];
};

export type HistoryMessages = HistoryCopy & { language?: Language };

export const englishMessages: HistoryMessages = { ...english, ...pagination, language: "en" };

export const historyMessages = lazyMessages<HistoryMessages>(
  englishMessages,
  async () => {
    const { historyHindi } = await import("./messages.hi");
    return { ...historyHindi, language: "hi" };
  },
  "history",
);

export const useHistoryMessages = () => historyMessages.use(useLanguage().language);
