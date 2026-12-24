import {
  api,
  portalBaseQuery,
  type AuthenticateAepsAgentApiArg,
  type AuthenticateAepsAgentApiResponse,
  type ClientOptions,
  type GetTransactionApiResponse,
  type ListAepsBanksApiResponse,
  type ProveAepsIntentApiArg,
} from "@rd/api-client";

export type AepsBank = ListAepsBanksApiResponse["items"][number];
type AepsReceipt = NonNullable<GetTransactionApiResponse["aepsReceipt"]>;
export type AepsKind = AepsReceipt["kind"];
export type MiniStatementRow = NonNullable<AepsReceipt["miniStatement"]>[number];
export type BiometricProof = AuthenticateAepsAgentApiArg["body"];

type QueryContext = Parameters<typeof portalBaseQuery>[1];

// This thunk keeps the agent's PID out of Redux actions and mutation state.
export const authenticateAgent =
  (body: BiometricProof) =>
  async (
    dispatch: QueryContext["dispatch"],
    getState: QueryContext["getState"],
    extra: ClientOptions,
  ): Promise<AuthenticateAepsAgentApiResponse> => {
    const controller = new AbortController();
    const result = await portalBaseQuery(
      { url: "/portal/aeps/v1/authenticate", method: "POST", body },
      {
        dispatch,
        getState,
        extra,
        signal: controller.signal,
        abort: (reason) => controller.abort(reason),
        endpoint: "authenticateAepsAgent",
        type: "mutation",
      },
      {},
    );
    if (result.error) throw { ...result.error, meta: { response: result.meta?.response } };
    const authenticated = result.data as AuthenticateAepsAgentApiResponse;
    await dispatch(
      api.util.upsertQueryData("getAepsAuthentication", undefined, {
        authenticated: true,
        validUntil: authenticated.validUntil,
      }),
    );
    return authenticated;
  };

export function getAepsReceipt(view: GetTransactionApiResponse | undefined) {
  return view?.service === "aeps" && view.state === "success" ? view.aepsReceipt : undefined;
}

// The biometric proof and customer OTP stay out of Redux mutation actions.
export const proveIntent =
  ({ intentId, body }: ProveAepsIntentApiArg) =>
  async (
    dispatch: QueryContext["dispatch"],
    getState: QueryContext["getState"],
    extra: ClientOptions,
  ) => {
    const controller = new AbortController();
    const result = await portalBaseQuery(
      {
        url: `/portal/aeps/v1/intents/${encodeURIComponent(intentId)}/proofs`,
        method: "POST",
        body,
      },
      {
        dispatch,
        getState,
        extra,
        signal: controller.signal,
        abort: (reason) => controller.abort(reason),
        endpoint: "proveAepsIntent",
        type: "mutation",
      },
      {},
    );
    if (result.error) throw { ...result.error, meta: { response: result.meta?.response } };
  };
