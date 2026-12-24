import { write } from "./subagents";
import type {
  SubmitRegistrationStepApiArg,
  SubmitRegistrationStepApiResponse,
} from "./generated-api";

export type RegistrationSubmitResult = SubmitRegistrationStepApiResponse;

// Registration bodies can hold Aadhaar, OTP and PID data. This thunk keeps them out of Redux
// mutation actions and state (and so out of DevTools) while using the shared transport:
// CSRF and client headers, X-Geo, credentials and 401 handling.
export const submitRegistrationStep = ({
  option,
  "idempotency-key": key,
  body,
}: SubmitRegistrationStepApiArg) =>
  write<RegistrationSubmitResult>(
    "submitRegistrationStep",
    `/portal/registration/v1/${encodeURIComponent(option)}`,
    "POST",
    key,
    body,
  );
