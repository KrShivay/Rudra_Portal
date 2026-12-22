import { conditionSchema } from "@rd/server-kit/sdk-config";
import { registrationFieldSchema, registrationStepSchema } from "../core/contract/registration.js";
import { z } from "zod";
import {
  createJsonSchemaTransform,
  createJsonSchemaTransformObject,
} from "fastify-type-provider-zod";
import { fieldErrorsSchema, problemSchema } from "./errors.js";
import { onboardingContextSchema } from "../modules/onboarding/device-context.js";
import { applicationSchema, onboardingForbidden } from "../modules/onboarding/schemas.js";

// Schemas given an id here are emitted once under components.schemas and
// referenced with $ref. Add large, widely reused schemas only. The global
// registry is used so field descriptions are kept.
function register(schema: z.ZodType, id: string) {
  z.globalRegistry.add(schema, { ...z.globalRegistry.get(schema), id });
}
register(problemSchema, "Problem");
z.globalRegistry.add(fieldErrorsSchema, {
  id: "FieldErrors",
  description:
    "Field path to message code for schema validation. Use dot notation for nested fields and brackets for array indexes. The $ key denotes a request-level error. Endpoint-specific errors may return their existing field messages.",
});
register(applicationSchema, "OnboardingApplication");
register(onboardingContextSchema, "OnboardingContext");
register(onboardingForbidden, "OnboardingForbidden");
register(registrationStepSchema, "RegistrationStep");
register(registrationFieldSchema, "RegistrationFieldV1");
register(conditionSchema, "RegistrationFieldConditionV1");

const zodToJsonConfig = { target: "openapi-3.0" } as const;
export const openapiTransform = createJsonSchemaTransform({ zodToJsonConfig });
const withInputAndOutput = createJsonSchemaTransformObject({ zodToJsonConfig });

function collectRefs(node: unknown, found: Set<string>) {
  if (Array.isArray(node)) return node.forEach((item) => collectRefs(item, found));
  if (!node || typeof node !== "object") return;
  for (const [key, value] of Object.entries(node)) {
    if (key === "$ref" && typeof value === "string") found.add(value.split("/").pop()!);
    else collectRefs(value, found);
  }
}

// Emits registered schemas, then drops the ones no operation refers to
// (every registered schema is generated for input and output).
export const openapiTransformObject: typeof withInputAndOutput = (input) => {
  const document = withInputAndOutput(input) as { components?: { schemas?: object } };
  const schemas = (document.components?.schemas ?? {}) as Record<string, unknown>;
  const { components, ...rest } = document;
  const used = new Set<string>();
  collectRefs(rest, used);
  for (const name of used) collectRefs(schemas[name], used);
  document.components = {
    ...components,
    schemas: Object.fromEntries(Object.entries(schemas).filter(([name]) => used.has(name))),
  };
  return document as ReturnType<typeof withInputAndOutput>;
};
