import { jsonSchemaTransform } from "fastify-type-provider-zod";
import type { z } from "zod";
import type { fileSchema } from "../agents/kyc.js";

type Document = z.infer<typeof fileSchema>;

// Match the Core KYC record viewer's checks on type, length and signature.
const signatures: Record<Document["contentType"], (bytes: Buffer) => boolean> = {
  "application/pdf": (bytes) => bytes.subarray(0, 5).toString("latin1") === "%PDF-",
  "image/png": (bytes) => bytes.subarray(0, 8).equals(Buffer.from("89504e470d0a1a0a", "hex")),
  "image/jpeg": (bytes) => bytes[0] === 0xff && bytes[1] === 0xd8,
  "image/webp": (bytes) =>
    bytes.subarray(0, 4).toString("latin1") === "RIFF" &&
    bytes.subarray(8, 12).toString("latin1") === "WEBP",
};
export function verifiedDocument(file: Document) {
  const bytes = Buffer.from(file.contentBase64, "base64");
  if (
    bytes.length > 0 &&
    bytes.length <= 5 * 1024 * 1024 &&
    bytes.length === file.sizeBytes &&
    signatures[file.contentType]?.(bytes)
  )
    return bytes;
}

export const documentExtensions = {
  "application/pdf": "pdf",
  "image/png": "png",
  "image/jpeg": "jpg",
  "image/webp": "webp",
} as const;

// Fastify streams bypass JSON serialization. Describe their media types in OpenAPI.
export function contentResponse(mediaTypes: readonly string[]) {
  return (input: unknown) => {
    const result = jsonSchemaTransform(input as Parameters<typeof jsonSchemaTransform>[0]);
    return {
      ...result,
      schema: {
        ...result.schema,
        response: {
          ...(result.schema.response as object),
          200: {
            content: Object.fromEntries(
              mediaTypes.map((type) => [type, { schema: { type: "string", format: "binary" } }]),
            ),
          },
        },
      },
    };
  };
}

export const exportLimit = 10_000;
export function reportCsv(rows: readonly (readonly (string | null)[])[]) {
  const header = [
    "review_ref",
    "agent_mobile",
    "status",
    "officer",
    "submitted",
    "decided",
    "reason_codes",
  ];
  return (
    [header, ...rows]
      .map((row) =>
        row
          .map((cell) => {
            const text = cell ?? "";
            const safe = /^[\s\uFEFF]*[=+\-@]|^[\t\r\n]/u.test(text) ? `'${text}` : text;
            return `"${safe.replaceAll('"', '""')}"`;
          })
          .join(","),
      )
      .join("\r\n") + "\r\n"
  );
}
