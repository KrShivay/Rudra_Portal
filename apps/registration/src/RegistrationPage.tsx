import { useCallback, useEffect, useRef, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import {
  useGetRegistrationStepQuery,
  useListRegistrationsQuery,
  useSubmitRegistrationStepMutation,
} from "@rd/api-client";
import { describeApiError } from "@rd/platform";
import {
  Alert,
  Box,
  Button,
  EmptyState,
  ErrorState,
  PageHeader,
  Paper,
  Skeleton,
  Stack,
  StatusBadge,
  Typography,
  useLanguage,
} from "@rd/ui";
import { RegistrationFormStep } from "./RegistrationFormStep";
import { BiometricStepView, DoneStepView, InfoStepView, OtpStepView } from "./RegistrationSteps";
import { isAllowedRegistrationOption, useRegistrationRedirect } from "./redirect";
import { registrationMessages, resolveRegistrationCode, type RegistrationStatus } from "./messages";

const statusTone: Record<
  RegistrationStatus,
  "neutral" | "info" | "pending" | "success" | "failed"
> = {
  not_started: "neutral",
  in_progress: "info",
  pending_review: "pending",
  active: "success",
  rejected: "failed",
};

function apiErrorCode(error: unknown): string | undefined {
  if (!error || typeof error !== "object") return undefined;
  const data = (error as { data?: unknown }).data;
  if (!data || typeof data !== "object") return undefined;
  const code = (data as { code?: unknown }).code;
  return typeof code === "string" ? code : undefined;
}

function isUncertainSubmitError(error: unknown): boolean {
  if (!error || typeof error !== "object") return true;
  const status = (error as { status?: unknown }).status;
  return (
    status === "FETCH_ERROR" ||
    status === "TIMEOUT_ERROR" ||
    (typeof status === "number" && status >= 500)
  );
}

function RegistrationList() {
  const navigate = useNavigate();
  const { language } = useLanguage();
  const msg = registrationMessages[language];
  const listQuery = useListRegistrationsQuery(undefined, { refetchOnMountOrArgChange: true });

  if (listQuery.isLoading) {
    return (
      <Stack spacing={2} data-testid="registration-list-loading">
        <Skeleton sx={{ height: 88 }} />
        <Skeleton sx={{ height: 88 }} />
      </Stack>
    );
  }

  if (listQuery.isError || !listQuery.data) {
    return (
      <Box data-testid="registration-list-error">
        <ErrorState title={msg.loadError} onRetry={() => void listQuery.refetch()} />
      </Box>
    );
  }

  const { items } = listQuery.data;

  if (!items.length) {
    return (
      <Paper variant="outlined" data-testid="registration-list">
        <EmptyState testId="registration-list-empty" title={msg.emptyList} />
      </Paper>
    );
  }

  return (
    <Stack spacing={2} data-testid="registration-list">
      {items.map((item) => {
        const title =
          item.title?.[language] ??
          resolveRegistrationCode(item.titleCode, language) ??
          item.option;
        const reason = item.reasonCode
          ? resolveRegistrationCode(item.reasonCode, language)
          : undefined;
        const showRetry = item.status === "rejected" && item.retryAllowed;
        const showContinue = item.status === "not_started" || item.status === "in_progress";

        return (
          <Paper
            key={item.option}
            variant="outlined"
            sx={{ p: 2 }}
            data-testid={`registration-option-${item.option}`}
          >
            <Stack
              direction={{ xs: "column", sm: "row" }}
              justifyContent="space-between"
              alignItems={{ xs: "flex-start", sm: "center" }}
              spacing={1.5}
            >
              <Stack spacing={0.5}>
                <Stack direction="row" spacing={1} alignItems="center" flexWrap="wrap">
                  <Typography variant="h6" component="h2">
                    {title}
                  </Typography>
                  <StatusBadge status={statusTone[item.status]} label={msg.statuses[item.status]} />
                </Stack>
                {reason && (
                  <Typography variant="body2" color="text.secondary">
                    {reason}
                  </Typography>
                )}
              </Stack>
              {showRetry && (
                <Button
                  variant="contained"
                  data-testid={`registration-${item.option}-retry`}
                  onClick={() => navigate(`/registration/${item.option}`)}
                >
                  {msg.retry}
                </Button>
              )}
              {showContinue && (
                <Button
                  variant="contained"
                  data-testid={`registration-${item.option}-continue`}
                  onClick={() => navigate(`/registration/${item.option}`)}
                >
                  {msg.continue}
                </Button>
              )}
            </Stack>
          </Paper>
        );
      })}
    </Stack>
  );
}

function RegistrationFlow({ option }: { option: string }) {
  const navigate = useNavigate();
  const { language } = useLanguage();
  const msg = registrationMessages[language];
  const stepQuery = useGetRegistrationStepQuery({ option }, { refetchOnMountOrArgChange: true });
  const [submitStep, submitState] = useSubmitRegistrationStepMutation();
  const [latestStep, setLatestStep] = useState<typeof stepQuery.data>(undefined);
  const [staleNotice, setStaleNotice] = useState(false);
  const [submitError, setSubmitError] = useState<unknown>(undefined);
  const idempotencyRef = useRef<{ stepId: string; key: string } | null>(null);

  useEffect(() => {
    setLatestStep(undefined);
  }, [option, stepQuery.fulfilledTimeStamp]);

  const currentStep = latestStep ?? stepQuery.data;
  useRegistrationRedirect(currentStep?.redirect);

  const handleSubmit = useCallback(
    async (payload: Record<string, unknown>) => {
      if (!currentStep) return;
      setStaleNotice(false);
      setSubmitError(undefined);
      const key =
        idempotencyRef.current?.stepId === currentStep.stepId
          ? idempotencyRef.current.key
          : crypto.randomUUID();
      idempotencyRef.current = { stepId: currentStep.stepId, key };

      try {
        const nextStep = await submitStep({
          option,
          "idempotency-key": key,
          body: { stepId: currentStep.stepId, payload },
        }).unwrap();
        setLatestStep(nextStep);
        if (nextStep.stepId !== currentStep.stepId) {
          idempotencyRef.current = null;
        }
      } catch (err) {
        const code = apiErrorCode(err);
        if (code === "REGISTRATION_STEP_STALE") {
          idempotencyRef.current = null;
          setLatestStep(undefined);
          setStaleNotice(true);
          void stepQuery.refetch();
          return;
        }
        if (!isUncertainSubmitError(err)) {
          // Validation / deterministic rejection errors require a fresh key on the next edit.
          idempotencyRef.current = null;
        }
        setSubmitError(err);
      }
    },
    [currentStep, option, stepQuery, submitStep],
  );

  if (stepQuery.isLoading) {
    return <Skeleton sx={{ height: 200 }} />;
  }

  if (stepQuery.isError || !currentStep) {
    return (
      <Box data-testid={`registration-${option}-error`}>
        <ErrorState title={msg.loadError} onRetry={() => void stepQuery.refetch()} />
      </Box>
    );
  }

  const errorCode = apiErrorCode(submitError);
  const resolvedCodeMessage = errorCode ? resolveRegistrationCode(errorCode, language) : undefined;
  const errorDescription = submitError
    ? (resolvedCodeMessage ?? describeApiError(submitError, language).message)
    : undefined;
  const isFieldError = errorCode === "REGISTRATION_FORM_INVALID";

  return (
    <Stack spacing={2}>
      <Button
        variant="text"
        data-testid={`registration-${option}-back`}
        onClick={() => navigate("/registration")}
        sx={{ alignSelf: "flex-start" }}
      >
        {msg.backToList}
      </Button>
      {staleNotice && (
        <Alert severity="info" data-testid={`registration-${option}-stale`}>
          {msg.staleStepNotice}
        </Alert>
      )}
      {errorDescription && !isFieldError && currentStep.kind !== "otp" && (
        <Alert severity="error" data-testid={`registration-${option}-error`}>
          {errorDescription}
        </Alert>
      )}
      <Paper variant="outlined" sx={{ p: { xs: 2, sm: 3 } }}>
        {currentStep.kind === "form" && (
          <RegistrationFormStep
            option={option}
            step={currentStep}
            busy={submitState.isLoading}
            submitError={submitError}
            onSubmit={handleSubmit}
          />
        )}
        {currentStep.kind === "otp" && (
          <OtpStepView
            option={option}
            step={currentStep}
            busy={submitState.isLoading}
            inlineError={errorDescription}
            onSubmit={handleSubmit}
          />
        )}
        {currentStep.kind === "biometric" && (
          <BiometricStepView
            option={option}
            step={currentStep}
            busy={submitState.isLoading}
            hasSubmitError={Boolean(submitError)}
            onSubmit={handleSubmit}
          />
        )}
        {currentStep.kind === "info" && (
          <InfoStepView
            option={option}
            step={currentStep}
            busy={submitState.isLoading}
            onSubmit={handleSubmit}
          />
        )}
        {currentStep.kind === "done" && (
          <DoneStepView step={currentStep} onBack={() => navigate("/registration")} />
        )}
      </Paper>
    </Stack>
  );
}

export function Component() {
  const { option } = useParams<{ option?: string }>();
  const navigate = useNavigate();
  const { language } = useLanguage();
  const msg = registrationMessages[language];

  if (option !== undefined && !isAllowedRegistrationOption(option)) {
    return (
      <Stack spacing={2}>
        <PageHeader title={msg.pageTitle} subtitle={msg.pageSubtitle} />
        <Alert severity="error" data-testid="registration-invalid-option">
          {msg.optionNotFound}
        </Alert>
        <Button
          variant="outlined"
          data-testid="registration-back"
          onClick={() => navigate("/registration")}
          sx={{ alignSelf: "flex-start" }}
        >
          {msg.backToList}
        </Button>
      </Stack>
    );
  }

  return (
    <Stack spacing={3}>
      <PageHeader title={msg.pageTitle} subtitle={msg.pageSubtitle} />
      {option ? <RegistrationFlow option={option} /> : <RegistrationList />}
    </Stack>
  );
}
