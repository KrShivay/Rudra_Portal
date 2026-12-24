import cookie from "@fastify/cookie";
import Fastify, { type FastifyInstance } from "fastify";
import { serializerCompiler, validatorCompiler } from "fastify-type-provider-zod";
import { afterEach, expect, it, vi } from "vitest";
import { registerDownloadRoutes } from "../src/modules/downloads/routes.js";
import { ApplicationError, mapError } from "../src/platform/errors.js";
import { sessionCookie } from "../src/platform/session.js";
import { registerResponseSecurityHeaders } from "../src/platform/security.js";

const url = "/portal/downloads/v1";
const headers = { cookie: `${sessionCookie}=fixture-agent` };
const pdf = Buffer.from("%PDF-1.4\n%%EOF");
const contentType = "application/pdf" as const;
const items = [
  {
    id: "fc29b726-33cf-479a-8011-fa57f6f2de76",
    title: "Deposit form",
    category: "Forms",
    service: null,
  },
  {
    id: "cbd84e7a-91d0-4b41-bcd0-5e7a7bac1474",
    title: "Cash deposit form",
    category: "Forms",
    service: "credit",
  },
  {
    id: "86beebd5-8201-4cf7-9ea1-b44056332b75",
    title: "Recharge guide",
    category: "Guides",
    service: "recharge",
  },
].map((item) => ({ ...item, contentType, size: pdf.length, description: "" }));
const fileUrl = `${url}/${items[0]!.id}/file`;
let app: FastifyInstance;

async function fixture() {
  const repository = {
    list: vi.fn(async () => items),
    file: vi.fn(
      async () =>
        ({ contentType, data: pdf }) as
          { contentType: typeof contentType; data: Buffer } | undefined,
    ),
  };
  app = Fastify({ exposeHeadRoutes: false });
  app.setValidatorCompiler(validatorCompiler);
  app.setSerializerCompiler(serializerCompiler);
  app.setErrorHandler((error, request, reply) => {
    const problem = mapError(error, request.id);
    void reply.code(problem.status).send(problem);
  });
  await app.register(cookie);
  registerResponseSecurityHeaders(app);
  await app.register(
    (api) =>
      registerDownloadRoutes(api, {
        current: async (id) => {
          if (!id)
            throw new ApplicationError(401, "SESSION_EXPIRED", "Session expired", {
              reason: "TEST_SESSION_EXPIRED",
            });
          return { profile: { id } };
        },
        repository,
      }),
    { prefix: "/portal/downloads/v1" },
  );
  return repository;
}

afterEach(() => app?.close());

it("requires an active session and groups the scoped list in repository order", async () => {
  const repository = await fixture();
  expect((await app.inject({ url })).statusCode).toBe(401);
  expect((await app.inject({ url: fileUrl, method: "POST" })).statusCode).toBe(401);
  expect(repository.list).not.toHaveBeenCalled();
  expect(repository.file).not.toHaveBeenCalled();

  const list = await app.inject({ url, headers });
  expect(list.statusCode).toBe(200);
  const metadata = items.map((item) => ({
    id: item.id,
    title: item.title,
    service: item.service,
    contentType: item.contentType,
    size: item.size,
    description: item.description,
  }));
  expect(list.json()).toEqual({
    groups: [
      { category: "Forms", items: metadata.slice(0, 2) },
      { category: "Guides", items: metadata.slice(2) },
    ],
  });
  expect(list.headers["cache-control"]).toBe("no-store");
  expect(repository.list).toHaveBeenCalledWith("fixture-agent");
});

it("returns binary attachments only by POST and hides an unavailable file", async () => {
  const repository = await fixture();
  expect((await app.inject({ url: fileUrl, headers })).statusCode).toBe(404);
  expect(
    (await app.inject({ url: `${url}/invalid/file`, headers, method: "POST" })).statusCode,
  ).toBe(422);
  expect(repository.file).not.toHaveBeenCalled();

  const response = await app.inject({ url: fileUrl, headers, method: "POST" });
  expect(response.rawPayload).toEqual(pdf);
  expect(response.headers).toMatchObject({
    "content-type": contentType,
    "content-length": String(pdf.length),
    "content-disposition": 'attachment; filename="download.pdf"',
    "x-content-type-options": "nosniff",
    "cache-control": "no-store",
  });
  expect(repository.file).toHaveBeenCalledWith("fixture-agent", items[0]!.id);
  repository.file.mockResolvedValueOnce(undefined);
  expect((await app.inject({ url: fileUrl, headers, method: "POST" })).statusCode).toBe(404);
});
