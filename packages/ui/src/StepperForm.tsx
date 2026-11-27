import { useId, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { Button, Stack, Typography } from "@mui/material";
import { formColumnSx } from "./FormColumn";
import { FlowStepper } from "./FlowStepper";

export type StepperFormProps = {
  steps: Array<{ label: string; content: ReactNode; validate?: () => boolean | Promise<boolean> }>;
  activeStep: number;
  onStepChange: (next: number) => void;
  onSubmit: () => void;
  submitLabel: string;
  submitDisabled?: boolean;
  nextLabel?: string;
  busy: boolean;
  hideActions?: boolean;
  progress?: ReactNode;
  completedSteps?: ReactNode;
  actionHint?: ReactNode;
  keyboardShortcuts?: boolean;
};

export function StepperForm({
  steps,
  activeStep,
  onStepChange,
  onSubmit,
  submitLabel,
  submitDisabled,
  nextLabel = "Next",
  busy,
  hideActions,
  progress,
  completedSteps,
  actionHint,
  keyboardShortcuts,
}: StepperFormProps) {
  const titleId = useId();
  const heading = useRef<HTMLHeadingElement>(null);
  const previous = useRef(activeStep);
  const validation = useRef<symbol>();
  const [validating, setValidating] = useState(false);
  const step = steps[activeStep];
  const last = activeStep === steps.length - 1;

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
    <Stack className="rd-stepper-form" spacing={{ xs: 1.5, sm: 2 }}>
      {progress ?? <FlowStepper steps={steps.map(({ label }) => label)} activeStep={activeStep} />}
      {completedSteps}
      <Stack
        key={activeStep}
        component="section"
        aria-labelledby={titleId}
        sx={{ ...formColumnSx, display: "flex" }}
        spacing={{ xs: 1.5, sm: 2 }}
      >
        <Typography id={titleId} ref={heading} tabIndex={-1} component="h2" variant="h3">
          {step.label}
        </Typography>
        {step.content}
      </Stack>
      {!hideActions && (
        <Stack
          direction="row"
          justifyContent="flex-end"
          alignItems={actionHint ? "center" : undefined}
          flexWrap={keyboardShortcuts ? "wrap" : undefined}
          gap={1}
        >
          {actionHint}
          {activeStep > 0 && (
            <Button
              aria-keyshortcuts={keyboardShortcuts ? "Escape" : undefined}
              disabled={busy || validating}
              onClick={() => onStepChange(activeStep - 1)}
            >
              Back
            </Button>
          )}
          <Button
            aria-keyshortcuts={keyboardShortcuts ? "Enter" : undefined}
            variant="contained"
            disabled={busy || validating || (last && submitDisabled)}
            onClick={() => void advance()}
          >
            {last ? submitLabel : nextLabel}
          </Button>
        </Stack>
      )}
    </Stack>
  );
}
