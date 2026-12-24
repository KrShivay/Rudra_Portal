import { portalBaseQuery, readResponseHeaders, type ClientOptions } from "./base-api";
import type {
  CreateSubAgentApiArg,
  CreateSubAgentApiResponse,
  SetSubAgentStatusApiArg,
  SetSubAgentStatusApiResponse,
  UpdateSubAgentServicesApiArg,
  UpdateSubAgentServicesApiResponse,
} from "./generated-api";

type QueryContext = Parameters<typeof portalBaseQuery>[1];
export type SubAgent = CreateSubAgentApiResponse;

// Sub-agent writes carry the manager's TPIN. These thunks keep it out of Redux mutation actions
// and state, as with transaction creation and device booking.
export function write<T>(
  endpoint: string,
  url: string,
  method: "POST" | "PUT",
  key: string,
  body: unknown,
) {
  return async (
    dispatch: QueryContext["dispatch"],
    getState: QueryContext["getState"],
    extra: ClientOptions,
  ): Promise<T> => {
    const controller = new AbortController();
    const result = await portalBaseQuery(
      { url, method, body, headers: { "Idempotency-Key": key } },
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
    if (result.error) {
      const response = result.meta?.response;
      throw { ...result.error, ...(response && { headers: readResponseHeaders(response) }) };
    }
    return result.data as T;
  };
}

export const createSubAgent = ({ "idempotency-key": key, body }: CreateSubAgentApiArg) =>
  write<CreateSubAgentApiResponse>("createSubAgent", "/portal/subagents/v1", "POST", key, body);

export const setSubAgentStatus = ({ id, "idempotency-key": key, body }: SetSubAgentStatusApiArg) =>
  write<SetSubAgentStatusApiResponse>(
    "setSubAgentStatus",
    `/portal/subagents/v1/${encodeURIComponent(id)}/status`,
    "PUT",
    key,
    body,
  );

export const updateSubAgentServices = ({
  id,
  "idempotency-key": key,
  body,
}: UpdateSubAgentServicesApiArg) =>
  write<UpdateSubAgentServicesApiResponse>(
    "updateSubAgentServices",
    `/portal/subagents/v1/${encodeURIComponent(id)}/services`,
    "PUT",
    key,
    body,
  );
