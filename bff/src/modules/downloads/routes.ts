import { Readable } from "node:stream";
import type { FastifyInstance, FastifyRequest } from "fastify";
import { jsonSchemaTransform, type ZodTypeProvider } from "fastify-type-provider-zod";
import { z } from "zod";
import { ApplicationError, problemSchema } from "../../platform/errors.js";
import { resolveCurrentFor } from "../auth/factors.js";
import type { createDownloadRepository } from "./repository.js";
import { downloadList, fileExtensions, type downloadItem } from "./schemas.js";

const errors = { 401: problemSchema, 403: problemSchema, 429: problemSchema, 503: problemSchema };

export async function registerDownloadRoutes(
  app: FastifyInstance,
  {
    current,
    currentFor: currentFromRequest,
    repository,
  }: {
    current: (id: string | undefined) => Promise<{ profile: { id: string } }>;
    currentFor?: (request: FastifyRequest) => Promise<{ profile: { id: string } }>;
    repository: ReturnType<typeof createDownloadRepository>;
  },
) {
  const api = app.withTypeProvider<ZodTypeProvider>();
  const currentFor = resolveCurrentFor(current, currentFromRequest);

  api.get(
    "/",
    {
      prefixTrailingSlash: "no-slash",
      schema: { operationId: "listDownloads", response: { 200: downloadList, ...errors } },
    },
    async (request) => {
      const { profile } = await currentFor(request);
      const groups = new Map<string, z.infer<typeof downloadItem>[]>();
      for (const { category, ...item } of await repository.list(profile.id)) {
        if (!groups.has(category)) groups.set(category, []);
        groups.get(category)!.push(item);
      }
      return { groups: Array.from(groups, ([category, items]) => ({ category, items })) };
    },
  );

  api.post(
    "/:id/file",
    {
      schema: {
        operationId: "downloadFile",
        params: z.object({ id: z.uuid() }),
        response: { 200: z.unknown(), 404: problemSchema, 422: problemSchema, ...errors },
      },
      config: {
        swaggerTransform: (input) => {
          const result = jsonSchemaTransform(input as Parameters<typeof jsonSchemaTransform>[0]);
          return {
            ...result,
            schema: {
              ...result.schema,
              response: {
                ...(result.schema.response as object),
                200: {
                  headers: {
                    "Content-Disposition": { type: "string" },
                    "X-Content-Type-Options": { type: "string", enum: ["nosniff"] },
                  },
                  content: Object.fromEntries(
                    Object.keys(fileExtensions).map((type) => [
                      type,
                      { schema: { type: "string", format: "binary" } },
                    ]),
                  ),
                },
              },
            },
          };
        },
      },
    },
    async (request, reply) => {
      const { profile } = await currentFor(request);
      const file = await repository.file(profile.id, request.params.id);
      if (!file)
        throw new ApplicationError(404, "NOT_FOUND", "Download not found", {
          reason: "DOWNLOADS_FILE_NOT_AVAILABLE",
        });
      return reply
        .type(file.contentType)
        .header("Content-Length", file.data.length)
        .header(
          "Content-Disposition",
          `attachment; filename="download.${fileExtensions[file.contentType]}"`,
        )
        .header("X-Content-Type-Options", "nosniff")
        .header("Content-Security-Policy", "default-src 'none'; sandbox")
        .send(Readable.from([file.data]));
    },
  );
}
