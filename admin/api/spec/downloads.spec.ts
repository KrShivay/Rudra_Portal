import { afterAll, beforeAll, beforeEach, expect, it, vi } from "vitest";
import { buildApp } from "../src/app.js";
import { maxFileSize } from "../src/modules/downloads/schemas.js";
import { createDatabase } from "../src/platform/db.js";
import { createRedis } from "../src/platform/redis.js";
import { sessionCookie } from "../src/platform/session.js";
import { testConfig } from "./helpers.js";

const config = testConfig();
const staff = {
  id: "96f7b8d3-9319-449e-9704-6bb79d82b7f5",
  name: "Fictional Staff",
  email: "staff@backoffice.example",
  role: "manager",
  generation: 1,
  mustChange: false,
};
const id = "8294e146-77f0-4432-a041-e1abf3e21bb3";
const pdf = Buffer.from("%PDF-1.4\n%%EOF");
const fields = {
  title: "Deposit form",
  category: "Forms",
  service: "credit",
  description: "Blank form",
  active: true,
  sortOrder: 3,
};
const file = { contentType: "application/pdf", data: pdf.toString("base64") };
const item = { id, ...fields, contentType: file.contentType, size: pdf.length };
const repository = {
  list: vi.fn(async () => [{ ...item, data: pdf }]),
  create: vi.fn(async () => ({ ...item, data: pdf })),
  update: vi.fn(async () => ({ ...item, active: false })),
  remove: vi.fn(async () => {}),
};
vi.mock("../src/modules/auth/repository.js", () => ({
  createAuthRepository: () => ({ findUser: async () => staff }),
}));
vi.mock("../src/modules/downloads/repository.js", () => ({
  createDownloadRepository: () => repository,
}));

const database = createDatabase(config);
const redis = createRedis(config);
let app: Awaited<ReturnType<typeof buildApp>>;
const url = "/admin/downloads/v1";
const headers = {
  origin: config.ADMIN_WEB_ORIGIN,
  "x-requested-with": "admin",
  cookie: `${sessionCookie}=${"a".repeat(43)}`,
};

beforeAll(async () => {
  redis.eval = vi.fn(async () =>
    JSON.stringify({
      userId: staff.id,
      generation: staff.generation,
      expiresAt: Date.now() + 60_000,
    }),
  ) as typeof redis.eval;
  app = await buildApp(config, { database, redis });
});

beforeEach(() => {
  vi.clearAllMocks();
  staff.role = "manager";
  staff.mustChange = false;
});

afterAll(async () => {
  await app?.close();
  redis.disconnect();
  await database.close();
});

it("requires a staff session and permits only managers and admins to manage downloads", async () => {
  expect((await app.inject({ url })).statusCode).toBe(401);
  expect(
    (await app.inject({ method: "POST", url, headers: { cookie: headers.cookie }, payload: {} }))
      .statusCode,
  ).toBe(403);
  for (const role of ["support", "officer"]) {
    staff.role = role;
    expect((await app.inject({ url, headers })).statusCode).toBe(403);
    expect((await app.inject({ method: "POST", url, headers, payload: {} })).statusCode).toBe(403);
  }
  expect(repository.list).not.toHaveBeenCalled();
  expect(repository.create).not.toHaveBeenCalled();
  staff.role = "admin";
  expect((await app.inject({ url, headers })).json()).toEqual([item]);
  staff.mustChange = true;
  expect((await app.inject({ url, headers })).statusCode).toBe(403);
});

it("validates uploads before writing, including mismatched signatures and both size limits", async () => {
  const post = (value: object) =>
    app.inject({ method: "POST", url, headers, payload: { ...fields, file: value } });
  expect((await post({ ...file, contentType: "image/png" })).statusCode).toBe(422);
  expect((await post({ ...file, data: "!" })).statusCode).toBe(422);
  expect((await post({ ...file, contentType: "text/html" })).statusCode).toBe(422);

  const oversized = Buffer.alloc(maxFileSize + 1);
  pdf.copy(oversized);
  expect((await post({ ...file, data: oversized.toString("base64") })).statusCode).toBe(413);
  expect((await post({ ...file, data: "A".repeat(1024 * 1024) })).statusCode).toBe(413);
  expect(repository.create).not.toHaveBeenCalled();
});

it("stores checked bytes and returns metadata, allows metadata-only updates, and deletes items", async () => {
  const added = await app.inject({ method: "POST", url, headers, payload: { ...fields, file } });
  expect(added.statusCode).toBe(201);
  expect(added.json()).toEqual(item);
  expect(repository.create).toHaveBeenCalledWith(
    expect.objectContaining({ actor: expect.objectContaining({ id: staff.id, role: "manager" }) }),
    { ...fields, data: pdf, contentType: file.contentType, size: pdf.length },
  );

  const target = `${url}/${id}`;
  const patched = await app.inject({
    url: target,
    method: "PATCH",
    headers,
    payload: { active: false, service: null },
  });
  expect(patched.statusCode).toBe(200);
  expect(repository.update).toHaveBeenCalledWith(expect.any(Object), id, {
    active: false,
    service: null,
  });
  expect((await app.inject({ url: target, method: "DELETE", headers })).json()).toEqual({
    ok: true,
  });
  expect(repository.remove).toHaveBeenCalledWith(expect.any(Object), id);
});
