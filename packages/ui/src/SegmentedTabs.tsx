import { Tab, Tabs } from "@mui/material";
import type { ReactElement, ReactNode } from "react";

export type SegmentedTabsProps<Value extends string = string> = {
  label: string;
  /** `false` selects none, for a choice split over two tab strips. */
  value: Value | false;
  onChange: (value: Value) => void;
  /** Reveal overflow controls and wrap labels without changing existing callers. */
  revealOptions?: boolean;
  /** Show every option at once, on as many rows as needed. */
  wrap?: boolean;
  /** Opt-in larger touch targets with tinted selected background and distinct border. */
  prominent?: boolean;
  testId?: string;
  tabs: readonly {
    value: Value;
    label: ReactNode;
    icon?: ReactElement;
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
  wrap = false,
  prominent = false,
  testId,
}: SegmentedTabsProps<Value>) {
  const fullLabels = revealOptions || wrap || prominent;
  return (
    <Tabs
      aria-label={label}
      className={
        fullLabels
          ? prominent
            ? "rd-segmented-tabs rd-segmented-tabs--reveal rd-segmented-tabs--prominent"
            : "rd-segmented-tabs rd-segmented-tabs--reveal"
          : "rd-segmented-tabs"
      }
      data-testid={testId}
      value={value}
      onChange={(_event, next: Value) => onChange(next)}
      variant={wrap ? "standard" : "scrollable"}
      scrollButtons={revealOptions && !wrap ? "auto" : false}
      {...(revealOptions && !wrap
        ? {
            allowScrollButtonsMobile: true,
            // Mouse-only scroll arrows (non-focusable divs); keyboard users move with arrow keys.
            TabScrollButtonProps: { "aria-hidden": true },
          }
        : {})}
      sx={{
        display: "inline-flex",
        ...(fullLabels && {
          maxWidth: "100%",
          minWidth: 0,
        }),
        ...(wrap && { "& .MuiTabs-flexContainer": { flexWrap: "wrap" } }),
        ...(prominent && {
          "&.rd-segmented-tabs": {
            p: 0,
            border: "none",
            borderRadius: 0,
            backgroundColor: "transparent",
          },
          width: { xs: "100%", sm: "auto" },
          "& .MuiTabs-flexContainer": {
            display: { xs: "grid", sm: "flex" },
            gridTemplateColumns: "repeat(2, minmax(0, 1fr))",
            ...(wrap && { flexWrap: "wrap" }),
            gap: 1,
          },
        }),
      }}
    >
      {tabs.map((tab) => (
        <Tab
          {...(fullLabels
            ? {
                wrapped: true,
                sx: {
                  whiteSpace: "nowrap",
                  flexShrink: 0,
                  minWidth: "max-content",
                  px: 1.5,
                  // Repeated "&" outranks the theme's segmented tab rules.
                  ...(prominent && {
                    "&&&&": {
                      minHeight: 44,
                      px: 2,
                      py: 1,
                      gap: 1,
                      fontWeight: 600,
                      backgroundColor: "var(--rd-fx-surface)",
                      border: "1px solid var(--rd-fx-border)",
                      color: "var(--rd-fx-foreground)",
                      "&:hover": { borderColor: "var(--rd-fx-border-strong)" },
                      "&.Mui-selected": {
                        backgroundColor: "var(--rd-fx-brand-soft)",
                        borderColor: "var(--rd-fx-primary)",
                        color: "var(--rd-fx-brand-text)",
                        fontWeight: 700,
                        boxShadow: "none",
                      },
                      "&.Mui-focusVisible": { outlineOffset: 2 },
                    },
                  }),
                },
              }
            : {})}
          key={tab.value}
          value={tab.value}
          label={tab.label}
          icon={tab.icon}
          iconPosition={tab.icon ? "start" : undefined}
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
