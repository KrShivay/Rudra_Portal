import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import { compareCoreOpenApi } from "./compare-core-openapi.js";

const path = "/v1/widgets/{id}";
const operation = `PUT ${path}`;
const media = "application/json";
const string = { type: "string" };

function shape(
  required = ["id"],
  properties: Record<string, unknown> = { id: string, name: string },
) {
  return { type: "object", required, properties, additionalProperties: false };
}

function document(input: unknown, output: unknown, model = "Widget") {
  const ref = { $ref: `#/components/schemas/${model}` };
  return {
    openapi: "3.1.0",
    paths: {
      [path]: {
        parameters: [{ in: "path", name: "id", required: true, schema: string }],
        put: {
          requestBody: { required: true, content: { [media]: { schema: input } } },
          responses: {
            "200": { content: { [media]: { schema: ref } } },
            "204": { description: "No content" },
          },
        },
      },
    },
    components: { schemas: { [model]: output } },
  };
}

function change(part: string, compatible: boolean) {
  return { operation, part, compatible };
}

it("reports missing and extra operations by HTTP method and path", () => {
  const published = document(shape(), shape());
  const served = { ...published, paths: { [path]: { post: {}, parameters: [] } } };
  expect(compareCoreOpenApi(published, served)).toEqual({
    missing: [operation],
    extra: [`POST ${path}`],
    changed: [],
  });
});

it("ignores documentation, ordering and component names and resolves request and response references", () => {
  const published = document(
    { anyOf: [{ enum: ["a", "b"] }, { type: "null" }] },
    shape(["name", "id"]),
  );
  const served = document(
    { anyOf: [{ type: "null" }, { enum: ["b", "a"], example: "b" }] },
    { ...shape(["id", "name"], { name: string, id: string }), description: "Java model" },
    "JavaWidget",
  );
  const inlineBody = served.paths[path]!.put.requestBody;
  const components = { ...served.components, requestBodies: { JavaBody: inlineBody } };
  const { parameters, put } = served.paths[path]!;
  expect(
    compareCoreOpenApi(published, {
      ...served,
      components,
      paths: {
        [path]: {
          put: { ...put, parameters, requestBody: { $ref: "#/components/requestBodies/JavaBody" } },
        },
      },
    }),
  ).toEqual({ missing: [], extra: [], changed: [] });
});

it("reports compatible request widening and response narrowing", () => {
  const published = document(shape(["id", "name"]), {
    type: "object",
    properties: { state: { enum: ["open", "closed"] } },
    additionalProperties: false,
  });
  const served = document(shape(["id"], { id: string, name: string, label: string }), {
    type: "object",
    required: ["state"],
    properties: { state: { const: "open" } },
    additionalProperties: false,
  });

  expect(compareCoreOpenApi(published, served).changed).toEqual([
    change(`request body ${media}`, true),
    change(`response 200 ${media}`, true),
  ]);
});

it("reports incompatible request narrowing and response widening", () => {
  const published = document({ type: "integer", minimum: 1 }, shape(["id"]));
  const served = document({ type: "integer", minimum: 2 }, shape([]));
  expect(compareCoreOpenApi(published, served).changed).toEqual([
    change(`request body ${media}`, false),
    change(`response 200 ${media}`, false),
  ]);
});

it("compares OpenAPI 3.0 nullable schemas and single-reference wrappers with OpenAPI 3.1", () => {
  const published = document({ type: ["string", "null"] }, shape());
  const served = document(
    { type: "string", nullable: true, "x-java-type": "String" },
    { allOf: [{ $ref: "#/components/schemas/Model" }] },
  );
  expect(
    compareCoreOpenApi(published, {
      ...served,
      openapi: "3.0.3",
      components: { schemas: { ...served.components.schemas, Model: shape() } },
    }),
  ).toEqual({ missing: [], extra: [], changed: [] });
});

it("reports changed parameters, body requiredness, response codes and media types", () => {
  const published = document(shape(), shape());
  const served = document(shape(), shape());
  const { put } = served.paths[path]!;
  put.requestBody.required = false;
  const response = put.responses["200"];
  const edited = {
    ...served,
    paths: {
      [path]: {
        put: {
          ...put,
          parameters: [
            { in: "path", name: "id", required: true, schema: string },
            { in: "query", name: "region", required: true, schema: string },
          ],
          responses: { "200": { content: { "text/plain": response.content[media] } } },
        },
      },
    },
  };
  expect(compareCoreOpenApi(published, edited).changed).toEqual([
    change("request body requiredness", true),
    change("request query parameter region", false),
    change(`response 200 ${media}`, false),
    change("response 200 text/plain", false),
    change("response 204 without a body", false),
  ]);
});

it("identifies the operation when a referenced schema cannot be compared", () => {
  const published = document(shape(), shape());
  const served = document(shape(), { $ref: "#/components/schemas/Unknown" });
  expect(() => compareCoreOpenApi(published, served)).toThrow(
    `Cannot compare schemas for ${operation}: Unresolved OpenAPI reference`,
  );
});

it("compares every schema in the published Core contract", () => {
  const published = JSON.parse(
    readFileSync(new URL("../../contracts/core-api/openapi.json", import.meta.url), "utf8"),
  );
  expect(compareCoreOpenApi(published, published)).toEqual({ missing: [], extra: [], changed: [] });
});
