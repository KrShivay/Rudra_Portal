import { Chip, Stack, Step, StepLabel, Stepper } from "@mui/material";

export function FlowStepper({
  steps,
  activeStep,
  testId,
}: {
  steps: readonly string[];
  activeStep: number;
  testId?: string;
}) {
  return (
    <Stack component="section" aria-label="Progress" data-testid={testId}>
      <Chip
        label={`Step ${activeStep + 1} of ${steps.length}`}
        sx={{
          display: { xs: "inline-flex", md: "none" },
          alignSelf: "flex-start",
          bgcolor: "var(--rd-primary-tint)",
          color: "text.primary",
        }}
      />
      <Stepper
        activeStep={activeStep}
        alternativeLabel
        sx={{
          display: { xs: "none", md: "flex" },
          "& .MuiStepLabel-label.MuiStepLabel-alternativeLabel": { mt: 1 },
          "& .MuiStepIcon-root:not(.Mui-active):not(.Mui-completed)": {
            color: "text.secondary",
            "& .MuiStepIcon-text": { fill: (theme) => theme.palette.background.paper },
          },
        }}
      >
        {steps.map((label, index) => (
          <Step
            key={label}
            aria-current={index === activeStep ? "step" : undefined}
            data-testid={testId ? `${testId}-step-${index}` : undefined}
          >
            <StepLabel>{label}</StepLabel>
          </Step>
        ))}
      </Stepper>
    </Stack>
  );
}
