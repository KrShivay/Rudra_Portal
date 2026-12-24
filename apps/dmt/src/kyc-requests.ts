import {
  portalBaseQuery,
  type ClientOptions,
  type StartDmtKycOtpApiArg,
  type StartDmtKycOtpApiResponse,
  type SubmitDmtKycBiometricApiArg,
  type SubmitDmtKycBiometricApiResponse,
} from "@rd/api-client";

type QueryContext = Parameters<typeof portalBaseQuery>[1];

// Thunks keep the Aadhaar number and PID data out of Redux actions and mutation state.
function post<T>(url: string, endpoint: string, body: unknown) {
  return async (
    dispatch: QueryContext["dispatch"],
    getState: QueryContext["getState"],
    extra: ClientOptions,
  ): Promise<T> => {
    const controller = new AbortController();
    const result = await portalBaseQuery(
      { url, method: "POST", body },
      {
        dispatch,
        getState,
        extra,
        signal: controller.signal,
        abort: (reason) => controller.abort(reason),
        endpoint,
        type: "mutation",
      },
      {},
    );
    if (result.error) throw { ...result.error, meta: { response: result.meta?.response } };
    return result.data as T;
  };
}

export const startKycOtp = ({ body }: StartDmtKycOtpApiArg) =>
  post<StartDmtKycOtpApiResponse>("/portal/dmt/v1/senders/kyc/otp", "startDmtKycOtp", body);

export const submitKycBiometric = ({ body }: SubmitDmtKycBiometricApiArg) =>
  post<SubmitDmtKycBiometricApiResponse>(
    "/portal/dmt/v1/senders/kyc/biometric",
    "submitDmtKycBiometric",
    body,
  );
