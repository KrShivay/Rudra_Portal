import { test } from "node:test";
import assert from "node:assert/strict";
import { generate } from "../gen-app-client.mjs";

const requestRef = "#/components/schemas/Request";
const fixture = {
  security: [{ appBearer: [] }],
  paths: {
    "/app/last": { get: { operationId: "appZ", security: [] } },
    "/app/money": { post: { operationId: "appMoney", "x-requires-integrity": true } },
    "/v1/ignore": { get: { operationId: "ignore" } },
    "/app/things/{thingId}/{part}": {
      parameters: [{ in: "query", name: "filter" }],
      post: {
        operationId: "appA",
        parameters: [{ in: "query", name: "limit" }],
        requestBody: { content: { "application/json": { schema: { $ref: requestRef } } } },
        responses: {
          200: {
            content: {
              "application/json": {
                schema: { type: "object", properties: { ok: { type: "boolean" } } },
              },
            },
          },
          400: {
            content: {
              "application/problem+json": {
                schema: {
                  type: "object",
                  properties: { status: { type: "integer" }, detail: { type: "string" } },
                  required: ["status"],
                },
              },
            },
          },
        },
      },
    },
  },
  components: {
    schemas: {
      Request: {
        type: "object",
        required: ["count", "mode", "nullable", "union", "object"],
        additionalProperties: false,
        properties: {
          count: { type: "integer", minimum: 1, maximum: 10 },
          nickname: { type: "string", minLength: 1, maxLength: 20, pattern: "^a[*/]*/$" },
          nullable: { type: "boolean", nullable: true },
          union: { anyOf: [{ type: "null" }, { type: "number" }] },
          typeUnion: { type: ["string", "null"] },
          mode: { type: "string", enum: ["sms_otp", "simBinding", "a$"] },
          status: { type: "string", enum: ["ok"] },
          fixed: { const: "ready" },
          node: {
            type: "object",
            properties: { name: { type: "string" } },
            required: ["name"],
          },
          sub_node: {
            type: "object",
            properties: { name: { type: "string" } },
          },
          nodes: {
            type: "array",
            items: { type: "object", properties: { name: { type: "string" } } },
          },
          choice: { oneOf: [{ type: "integer" }, { type: "string" }] },
          map: { type: "object", additionalProperties: { type: "string" } },
          object: { type: "string" },
          in: { type: "string" },
          "label-$": { type: "string" },
        },
      },
    },
  },
};

test("maps schema properties and problem fields to Kotlin", () => {
  const { models } = generate(fixture);
  assert.match(models, /data class AppARequest\(/);
  assert.match(models, /data class AppAResponse\(/);
  assert.match(models, /val ok: Boolean\? = null,/);
  assert.match(models, /\/\*\* value 1\.\.10 \*\/\n    val count: Long,\n/);
  assert.match(models, /pattern \^a\[\*&#47;\]\*&#47;\$, length 1\.\.20/);
  assert.match(models, /val nickname: String\? = null,/);
  assert.match(models, /val nullable: Boolean\?,/);
  assert.match(models, /val union: Double\?,/);
  assert.match(models, /val typeUnion: String\? = null,/);
  assert.match(models, /val mode: AppARequestMode,/);
  assert.match(models, /enum class AppARequestMode \{\n    @SerialName\("sms_otp"\)\n    SMS_OTP,/);
  assert.match(models, /@SerialName\("simBinding"\)\n    SIM_BINDING,/);
  assert.match(models, /@SerialName\("a\\\$"\)/);
  assert.match(models, /\/\*\* Always "ok" \*\/\n    val status: String\? = null,/);
  assert.match(models, /\/\*\* Always "ready" \*\/\n    val fixed: String\? = null,/);
  assert.match(models, /val node: AppARequestNode\? = null,/);
  assert.match(models, /data class AppARequestNode\(\n    val name: String,/);
  assert.match(models, /val sub_node: AppARequestSubNode\? = null,/);
  assert.match(models, /val nodes: List<AppARequestNodesItem>\? = null,/);
  assert.match(models, /data class AppARequestNodesItem\(\n    val name: String\? = null,/);
  assert.match(
    models,
    /\/\/ fallback: oneOf\n    val choice: kotlinx\.serialization\.json\.JsonElement\? = null,/,
  );
  assert.match(
    models,
    /\/\/ fallback: additionalProperties map\n    val map: kotlinx\.serialization\.json\.JsonElement\? = null,/,
  );
  assert.match(models, /@SerialName\("object"\)\n    val objectValue: String,/);
  assert.match(models, /@SerialName\("in"\)\n    val inValue: String\? = null,/);
  assert.match(models, /@SerialName\("label-\\\$"\)\n    val label: String\? = null,/);
  assert.match(
    models,
    /data class AppProblem\(\n    val status: Long\? = null,\n    val detail: String\? = null,/,
  );
  assert.doesNotMatch(models, /AppZ|Ignore/);
});

test("orders app routes, encodes parameters, and uses operation or default security", () => {
  const generated = generate(fixture);
  const { routes } = generated;
  assert.deepEqual(generated, generate(fixture));
  assert.deepEqual(
    generated,
    generate({ ...fixture, paths: Object.fromEntries(Object.entries(fixture.paths).reverse()) }),
  );
  assert.match(routes, /fun appA\(thingId: String, part: String\): AppRoute =/);
  assert.match(
    routes,
    /AppHttpMethod\.POST, "\/app\/things\/\$\{pathSegment\(thingId\)\}\/\$\{pathSegment\(part\)\}", requiresAuth = true, requiresIntegrity = false/,
  );
  assert.match(routes, /\/\/ query: filter, limit/);
  assert.match(
    routes,
    /fun appZ\(\): AppRoute = AppRoute\(AppHttpMethod\.GET, "\/app\/last", requiresAuth = false, requiresIntegrity = false\)/,
  );
  assert.match(
    routes,
    /fun appMoney\(\): AppRoute = AppRoute\(AppHttpMethod\.POST, "\/app\/money", requiresAuth = true, requiresIntegrity = true\)/,
  );
  assert.ok(routes.indexOf("fun appA") < routes.indexOf("fun appZ"));
  assert.doesNotMatch(routes, /ignore/);
});

test("rejects unresolved and recursive references", () => {
  const withRequest = (request) => ({
    ...fixture,
    components: { schemas: { Request: request } },
  });
  assert.throws(
    () => generate(withRequest({ $ref: "#/components/schemas/Missing" })),
    /Unresolvable \$ref #\/components\/schemas\/Missing/,
  );
  assert.throws(
    () => generate(withRequest({ type: "object", properties: { self: { $ref: requestRef } } })),
    /Recursive \$ref #\/components\/schemas\/Request/,
  );
});

test("generates separate Field routes and models for /field/ paths", () => {
  const fieldFixture = {
    paths: {
      "/app/only": { get: { operationId: "appOnly", security: [{ appBearer: [] }] } },
      "/field/auth/v1/captcha": {
        get: {
          operationId: "fieldAuthCaptcha",
          responses: {
            200: {
              content: {
                "application/json": {
                  schema: {
                    type: "object",
                    properties: { id: { type: "string" } },
                    required: ["id"],
                  },
                },
              },
            },
          },
        },
      },
      "/field/me/v1/": {
        get: {
          operationId: "fieldMe",
          security: [{ fieldBearer: [] }],
          responses: {
            200: {
              content: {
                "application/json": {
                  schema: {
                    type: "object",
                    properties: { name: { type: "string" } },
                    required: ["name"],
                  },
                },
              },
            },
            401: {
              content: {
                "application/problem+json": {
                  schema: { type: "object", properties: { code: { type: "string" } } },
                },
              },
            },
          },
        },
      },
    },
  };
  const { models, routes } = generate(fieldFixture, {
    prefix: "/field/",
    bearerScheme: "fieldBearer",
    packageName: "com.application.rdsales.api.generated",
    classPrefix: "Field",
  });
  assert.match(models, /package com\.application\.rdsales\.api\.generated/);
  assert.match(models, /data class FieldProblem\(/);
  assert.match(models, /data class FieldMeResponse\(/);
  assert.doesNotMatch(models, /AppOnly/);
  assert.match(routes, /object FieldRoutes/);
  assert.match(
    routes,
    /fun fieldAuthCaptcha\(\): FieldRoute = FieldRoute\(FieldHttpMethod\.GET, "\/field\/auth\/v1\/captcha", requiresAuth = false, requiresIntegrity = false\)/,
  );
  assert.match(
    routes,
    /fun fieldMe\(\): FieldRoute = FieldRoute\(FieldHttpMethod\.GET, "\/field\/me\/v1\/", requiresAuth = true, requiresIntegrity = false\)/,
  );
  assert.doesNotMatch(routes, /appOnly/);
});
