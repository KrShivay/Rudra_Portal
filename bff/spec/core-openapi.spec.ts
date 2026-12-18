import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { buildCoreOpenApi } from "../scripts/core-openapi.js";
import { coreOperations } from "../src/core/contract/paths.js";
import {
  bcDetailsSchema,
  bcResultSchema,
  dmtAddBeneficiarySchema,
} from "../src/core/contract/schemas.js";

it("accepts exactly one BC verification target and limits verification references", () => {
  const verify = { kind: "verify", senderMobile: "9000000001" };
  const beneficiaryId = "00000000-0000-4000-8000-000000000001";
  const account = { accountNumber: "123456789042", ifsc: "FICT0000001", name: "Entered" };
  const validRef = "x".repeat(64);
  const result = { bankRef: "BANK-01", verifiedName: "ASHA FICTIONAL" };
  expect(bcDetailsSchema.safeParse({ ...verify, beneficiaryId }).success).toBe(true);
  expect(bcDetailsSchema.safeParse({ ...verify, account }).success).toBe(true);
  expect(bcDetailsSchema.safeParse({ ...verify, account, beneficiaryId }).success).toBe(false);
  expect(bcDetailsSchema.safeParse(verify).success).toBe(false);
  expect(dmtAddBeneficiarySchema.safeParse({ ...account, verificationRef: validRef }).success).toBe(
    true,
  );
  expect(bcResultSchema.safeParse({ ...result, verificationRef: validRef }).success).toBe(true);
  expect(bcResultSchema.safeParse({ ...result, verificationRef: validRef + "x" }).success).toBe(
    false,
  );
});

describe("Core OpenAPI", () => {
  const doc = buildCoreOpenApi();
  it("matches the generated file byte for byte", () => {
    const file = readFileSync(
      new URL("../../contracts/core-api/openapi.json", import.meta.url),
      "utf8",
    );
    expect(file).toBe(`${JSON.stringify(doc, null, 2)}\n`);
  });
  it("documents optional captureContext on shared submit and KYC review detail", () => {
    const schemas = doc.components.schemas;
    const captureFields = {
      properties: {
        device: expect.objectContaining({
          properties: expect.objectContaining({ installId: expect.any(Object) }),
        }),
        geo: expect.any(Object),
        geocode: expect.any(Object),
        serverIp: expect.any(Object),
      },
    };
    for (const name of ["OnboardingSubmit", "KycReviewDetail"] as const) {
      expect(schemas[name]).toMatchObject({ properties: { captureContext: captureFields } });
      expect(schemas[name]).not.toMatchObject({
        required: expect.arrayContaining(["captureContext"]),
      });
    }
    expect(schemas.OnboardingWrite).not.toHaveProperty("properties.captureContext");
  });
  it("documents every operation and its parameters", () => {
    for (const [id, operation] of Object.entries(coreOperations)) {
      const path = operation.path.replace(/:([^/]+)/g, "{$1}");
      expect(doc.paths[path]?.[operation.method.toLowerCase()]).toMatchObject({ operationId: id });
    }
  });
  it("documents headers, query defaults, response media and reusable schemas", () => {
    for (const [id, entry] of Object.entries(coreOperations)) {
      const operation = entry as import("../src/core/contract/paths.js").CoreOperation;
      const path = operation.path.replace(/:([^/]+)/g, "{$1}");
      const rendered = doc.paths[path]?.[operation.method.toLowerCase()] as {
        parameters: Array<{
          name: string;
          in: string;
          required: boolean;
          schema: Record<string, unknown>;
        }>;
        responses: Record<
          string,
          { headers?: Record<string, unknown>; content: Record<string, unknown> }
        >;
      };
      expect(rendered.parameters).toEqual(
        expect.arrayContaining([
          expect.objectContaining({ name: "X-Request-ID", in: "header", required: true }),
          expect.objectContaining({ name: "traceparent", in: "header", required: false }),
        ]),
      );
      if (operation.requiresIdempotencyKey)
        expect(rendered.parameters).toContainEqual(
          expect.objectContaining({
            name: "Idempotency-Key",
            required: true,
            schema: { type: "string", format: "uuid" },
          }),
        );
      for (const [status, response] of Object.entries(rendered.responses)) {
        if (status === "204") {
          expect(response.content).toBeUndefined();
          continue;
        }
        expect(response.content).toHaveProperty(
          Number(status) >= 400 ? "application/problem+json" : "application/json",
        );
        if (status === "503") expect(response.headers).toHaveProperty("Retry-After");
      }
      if (id === "getStatement" || id === "listTransactionChanges" || id === "listTransactions")
        expect(rendered.parameters).toContainEqual(
          expect.objectContaining({
            name: "limit",
            in: "query",
            required: false,
            schema: expect.objectContaining({ default: id === "getStatement" ? 50 : 100 }),
          }),
        );
    }
    expect(doc.components.schemas).toHaveProperty("TransactionReason");
    expect(doc.components.schemas).toHaveProperty("StatementEntry");
    expect(doc.components.schemas).toHaveProperty("CreditDetails");
    expect(doc.components.schemas).toHaveProperty("DecideTransaction");
  });
  it("documents AePS authentication, amount zero and the specific create conflict", () => {
    expect(doc.paths["/v1/aeps/agents/{agentId}/authenticate"]?.post).toMatchObject({
      requestBody: {
        content: {
          "application/json": { schema: { $ref: "#/components/schemas/AepsAuthenticate" } },
        },
      },
    });
    expect(doc.paths["/v1/aeps/agents/{agentId}/authentication"]?.get).toBeDefined();
    expect(doc.paths["/v1/aeps/banks"]?.get).toBeDefined();
    expect(doc.paths["/v1/transactions"]?.post).toMatchObject({
      responses: { "409": expect.any(Object) },
    });
    expect(doc.components.schemas.CreateTransaction).toMatchObject({
      anyOf: expect.arrayContaining([
        expect.objectContaining({
          properties: expect.objectContaining({ amount: expect.objectContaining({ const: 0 }) }),
        }),
      ]),
    });
    expect(doc.components.schemas.Problem).toMatchObject({
      properties: { code: { enum: expect.arrayContaining(["AGENT_AUTH_REQUIRED"]) } },
    });
  });
  it("resolves every local reference", () => {
    function visit(value: unknown): void {
      if (!value || typeof value !== "object") return;
      if (Array.isArray(value)) {
        value.forEach(visit);
        return;
      }
      for (const [key, child] of Object.entries(value)) {
        if (key === "$ref") {
          expect(child).toEqual(expect.stringMatching(/^#\//));
          let target: unknown = doc;
          for (const part of (child as string).slice(2).split("/")) {
            target = (target as Record<string, unknown> | undefined)?.[
              part.replace(/~1/g, "/").replace(/~0/g, "~")
            ];
          }
          expect(target).toBeDefined();
        } else visit(child);
      }
    }
    visit(doc);
  });
  it("documents the settlement routes, errors and payout amount exception", () => {
    expect(doc.paths["/v1/settlement/accounts"]).toMatchObject({
      get: {
        parameters: expect.arrayContaining([
          expect.objectContaining({
            name: "agentId",
            in: "query",
            required: true,
            schema: expect.objectContaining({ type: "string", format: "uuid" }),
          }),
        ]),
      },
      post: {
        requestBody: {
          content: {
            "application/json": { schema: { $ref: "#/components/schemas/SettlementAddAccount" } },
          },
        },
        responses: {
          "201": expect.any(Object),
          "409": expect.any(Object),
          "422": expect.any(Object),
        },
      },
    });
    expect(doc.paths["/v1/settlement/accounts/{id}"]?.delete).toMatchObject({
      responses: { "204": expect.any(Object), "404": expect.any(Object) },
    });
    expect(doc.paths["/v1/settlement/quote"]?.post).toMatchObject({
      responses: {
        "200": {
          content: {
            "application/json": { schema: { $ref: "#/components/schemas/SettlementQuote" } },
          },
        },
        "404": expect.any(Object),
        "409": expect.any(Object),
        "422": expect.any(Object),
      },
    });
    expect(doc.components.schemas.Problem).toMatchObject({
      properties: {
        code: {
          enum: expect.arrayContaining([
            "ACCOUNT_NOT_FOUND",
            "ACCOUNT_NOT_READY",
            "ACCOUNT_EXISTS",
            "ACCOUNT_LIMIT",
            "AMOUNT_OUT_OF_RANGE",
            "QUOTE_INVALID",
            "VERIFICATION_INVALID",
          ]),
        },
      },
    });
    expect(doc.components.schemas.CreateTransaction).toMatchObject({
      anyOf: expect.arrayContaining([
        expect.objectContaining({
          oneOf: expect.arrayContaining([
            expect.objectContaining({
              properties: expect.objectContaining({
                service: expect.objectContaining({ const: "settlement" }),
                amount: expect.objectContaining({
                  maximum: Number.MAX_SAFE_INTEGER,
                  description: expect.stringContaining("quoted fee and GST"),
                }),
                details: { $ref: "#/components/schemas/SettlementDetails" },
              }),
            }),
            expect.objectContaining({
              properties: expect.objectContaining({
                service: expect.objectContaining({ const: "recharge" }),
                amount: expect.objectContaining({ maximum: 100_000_000 }),
              }),
            }),
          ]),
        }),
      ]),
    });
  });
  it("has the required OpenAPI structure and response content", () => {
    expect(doc).toMatchObject({
      openapi: "3.1.0",
      info: { title: "Core API", version: "1.0.0-draft.40" },
      paths: expect.any(Object),
      components: {
        schemas: expect.any(Object),
        securitySchemes: { serviceAuth: { type: "mutualTLS" } },
      },
    });
    for (const methods of Object.values(doc.paths)) {
      for (const value of Object.values(methods)) {
        const operation = value as { responses: Record<string, { content?: unknown }> };
        expect(Object.keys(operation.responses).length).toBeGreaterThan(0);
        for (const [status, response] of Object.entries(operation.responses)) {
          if (status !== "204") expect(response.content).toBeDefined();
        }
      }
    }
  });
});
