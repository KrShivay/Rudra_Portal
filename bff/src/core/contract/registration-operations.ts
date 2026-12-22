import { z } from "zod";
import {
  registrationInputSchema,
  registrationListSchema,
  registrationOption,
  registrationStepSchema,
} from "./registration.js";
import { agentParamsSchema, coreProblemSchema } from "./schemas.js";

const root = "/v1/agents/:agentId/registration";
const params = agentParamsSchema.extend({ option: registrationOption });
const errors = { 404: coreProblemSchema, 422: coreProblemSchema, 503: coreProblemSchema };

export const registrationOperations = {
  listRegistrations: {
    method: "GET",
    path: root,
    summary: "List server-selected registration options and optional session redirect",
    params: agentParamsSchema,
    responses: { 200: registrationListSchema, ...errors },
  },
  getRegistrationStep: {
    method: "GET",
    path: `${root}/:option`,
    summary: "Get the current registration step",
    params,
    responses: { 200: registrationStepSchema, ...errors },
  },
  submitRegistrationStep: {
    method: "POST",
    path: `${root}/:option`,
    summary: "Submit a registration step without logging or retaining the request payload",
    params,
    body: registrationInputSchema.extend({ clientRef: z.uuid() }),
    requiresIdempotencyKey: true,
    responses: { 200: registrationStepSchema, ...errors, 409: coreProblemSchema },
  },
} as const;
