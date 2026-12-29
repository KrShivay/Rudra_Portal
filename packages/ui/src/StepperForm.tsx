import { useId, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { Box, Button, CircularProgress, Stack, Typography } from "@mui/material";
import { formColumnSx } from "./FormColumn";
import { FlowStepper } from "./FlowStepper";

export type StepperFormProps = {
  steps: Array<{ label: string; content: ReactNode; validate?: () => boolean | Promise<boolean> }>;
  activeStep: number;
  onStepChange: (next: number) => void;
  onSubmit: () => void;
  submitLabel: string;
  submitDisabled?: boolean;
  backDisabled?: boolean;
  nextLabel?: string;
  busy: boolean;
  busyLabel?: string;
  hideActions?: boolean;
  progress?: ReactNode;
  completedSteps?: ReactNode;
  headingAction?: ReactNode;
  actionHint?: ReactNode;
  keyboardShortcuts?: boolean;
  /** Use the whole card for content and actions, for a form that sits in a narrow column. */
  fill?: boolean;
  testId?: string;
};

export function StepperForm({
  steps,
  activeStep,
  onStepChange,
  onSubmit,
  submitLabel,
  submitDisabled,
  backDisabled,
  nextLabel = "Next",
  busy,
  busyLabel,
  hideActions,
  progress,
  completedSteps,
  headingAction,
  actionHint,
  keyboardShortcuts,
  fill,
  testId,
}: StepperFormProps) {
  const titleId = useId();
  const heading = useRef<HTMLHeadingElement>(null);
  const previous = useRef(activeStep);
  const validation = useRef<symbol>();
  const [validating, setValidating] = useState(false);
  const step = steps[activeStep];
  const last = activeStep === steps.length - 1;
  const isBusy = busy || validating;
  const showBusy = validating || (busy && busyLabel !== undefined);
  const effectiveBusyLabel = busyLabel ?? "Checking…";
  const idleLabel = last ? submitLabel : nextLabel;

  useLayoutEffect(() => {
    if (previous.current !== activeStep) {
      previous.current = activeStep;
      heading.current?.focus();
      setValidating(false);
    }
    return () => {
      validation.current = undefined;
    };
  }, [activeStep]);

  async function advance() {
    if (busy || validation.current || (last && submitDisabled)) return;
    const current = Symbol();
    validation.current = current;
    setValidating(true);
    let valid = false;
    try {
      valid = step.validate ? await step.validate() : true;
    } catch {
      // The caller controls field feedback and the current step.
    }
    if (validation.current !== current) return;
    validation.current = undefined;
    setValidating(false);
    if (!valid) return;
    if (last) onSubmit();
    else onStepChange(activeStep + 1);
  }

  if (!step) return null;
  return (
    <Stack className="rd-stepper-form" data-testid={testId} spacing={{ xs: 1.5, sm: 2 }}>
      {progress ?? <FlowStepper steps={steps.map(({ label }) => label)} activeStep={activeStep} />}
      {completedSteps}
      <Stack
        key={activeStep}
        component="section"
        aria-labelledby={titleId}
        // The Stack spacing separates the parts; the grid gap would add to it.
        sx={{ ...formColumnSx, display: "flex", gap: 0, ...(fill && { maxWidth: "none" }) }}
        spacing={{ xs: 1.5, sm: 2 }}
      >
        {headingAction ? (
          <Stack
            direction="row"
            justifyContent="space-between"
            alignItems="center"
            flexWrap="wrap"
            gap={1}
            sx={{ width: "100%" }}
          >
            <Typography
              id={titleId}
              ref={heading}
              tabIndex={-1}
              component="h2"
              variant="h3"
              data-testid={testId ? `${testId}-heading` : undefined}
            >
              {step.label}
            </Typography>
            {headingAction}
          </Stack>
        ) : (
          <Typography
            id={titleId}
            ref={heading}
            tabIndex={-1}
            component="h2"
            variant="h3"
            data-testid={testId ? `${testId}-heading` : undefined}
          >
            {step.label}
          </Typography>
        )}
        {step.content}
      </Stack>
      {!hideActions && (
        <Stack
          direction="row"
          justifyContent="flex-end"
          alignItems={actionHint ? "center" : undefined}
          flexWrap={keyboardShortcuts ? "wrap" : undefined}
          gap={1}
          sx={(theme) => ({
            width: "100%",
            maxWidth: fill ? "none" : formColumnSx.maxWidth,
            "& > .MuiButton-root": { flexShrink: 0 },
            [theme.breakpoints.down("sm")]: {
              flexDirection: "column-reverse",
              alignItems: "stretch",
              "& > .MuiButton-root": { width: "100%" },
            },
          })}
        >
          {actionHint && (
            <Box
              sx={{
                display: { xs: "none", sm: "block" },
                mr: { sm: "auto" },
                "@media (hover: none) and (pointer: coarse)": { display: "none" },
              }}
            >
              {actionHint}
            </Box>
          )}
          {activeStep > 0 && (
            <Button
              aria-keyshortcuts={keyboardShortcuts ? "Escape" : undefined}
              disabled={backDisabled ?? (busy || validating)}
              data-testid={testId ? `${testId}-back` : undefined}
              onClick={() => onStepChange(activeStep - 1)}
            >
              Back
            </Button>
          )}
          <Button
            aria-keyshortcuts={keyboardShortcuts ? "Enter" : undefined}
            aria-busy={showBusy || undefined}
            variant="contained"
            data-testid={testId ? `${testId}-${last ? "submit" : "next"}` : undefined}
            disabled={isBusy || (last && submitDisabled)}
            onClick={() => void advance()}
          >
            <Box component="span" sx={{ display: "inline-grid", placeItems: "center" }}>
              <Box
                component="span"
                aria-hidden={showBusy || undefined}
                sx={{ gridArea: "1 / 1", visibility: showBusy ? "hidden" : "visible" }}
              >
                {idleLabel}
              </Box>
              {showBusy && (
                <Box
                  component="span"
                  sx={{
                    gridArea: "1 / 1",
                    display: "inline-flex",
                    alignItems: "center",
                    gap: 0.75,
                  }}
                >
                  <CircularProgress size={16} color="inherit" aria-hidden="true" />
                  {effectiveBusyLabel}
                </Box>
              )}
            </Box>
          </Button>
        </Stack>
      )}
    </Stack>
  );
}
