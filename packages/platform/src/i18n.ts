import { lazyMessages, useLanguage as useUiLanguage } from "@rd/ui";
import * as english from "./messages";

/** English literals widened so the Hindi pack fits the same shape. */
export type PlatformMessages = {
  [Key in keyof typeof english]: (typeof english)[Key] extends string
    ? string
    : (typeof english)[Key];
};

const englishMessages: PlatformMessages = { ...english };

export const platformMessages = lazyMessages<PlatformMessages>(
  englishMessages,
  async () => {
    const { platformHindi } = await import("./messages.hi");
    return platformHindi;
  },
  "platform",
);

export const usePlatformMessages = () => platformMessages.use(useUiLanguage().language);

/** App callers also re-render when a lazy pack used by platform helpers arrives. */
export function useLanguage() {
  const active = useUiLanguage();
  platformMessages.use(active.language);
  return active;
}
