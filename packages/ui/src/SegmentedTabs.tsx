import { Tab, Tabs } from "@mui/material";
import type { ReactNode } from "react";

export type SegmentedTabsProps<Value extends string = string> = {
  label: string;
  value: Value;
  onChange: (value: Value) => void;
  /** Reveal overflow controls and wrap labels without changing existing callers. */
  revealOptions?: boolean;
  testId?: string;
  tabs: readonly {
    value: Value;
    label: ReactNode;
    ariaLabel?: string;
    id?: string;
    panelId?: string;
    disabled?: boolean;
  }[];
};

/** Render a controlled tablist. Pair each tab ID with its corresponding tabpanel. */
export function SegmentedTabs<Value extends string>({
  label,
  value,
  onChange,
  tabs,
  revealOptions = false,
  testId,
}: SegmentedTabsProps<Value>) {
  return (
    <Tabs
      aria-label={label}
      className={
        revealOptions ? "rd-segmented-tabs rd-segmented-tabs--reveal" : "rd-segmented-tabs"
      }
      data-testid={testId}
      value={value}
      onChange={(_event, next: Value) => onChange(next)}
      variant="scrollable"
      scrollButtons={revealOptions ? "auto" : false}
      {...(revealOptions
        ? {
            allowScrollButtonsMobile: true,
            // Mouse-only scroll arrows (non-focusable divs); keyboard users move with arrow keys.
            TabScrollButtonProps: { "aria-hidden": true },
          }
        : {})}
      sx={{
        display: "inline-flex",
        ...(revealOptions && {
          maxWidth: "100%",
          minWidth: 0,
        }),
      }}
    >
      {tabs.map((tab) => (
        <Tab
          {...(revealOptions
            ? {
                wrapped: true,
                sx: { whiteSpace: "nowrap", flexShrink: 0, minWidth: "max-content", px: 1.5 },
              }
            : {})}
          key={tab.value}
          value={tab.value}
          label={tab.label}
          aria-label={tab.ariaLabel}
          id={tab.id}
          aria-controls={tab.panelId}
          disabled={tab.disabled}
          data-testid={testId ? `${testId}-tab-${tab.value}` : undefined}
        />
      ))}
    </Tabs>
  );
}
