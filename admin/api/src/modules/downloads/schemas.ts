import { z } from "zod";
import { ApplicationError } from "../../platform/errors.js";

export const maxFileSize = 750 * 1024;
// Base64, JSON metadata and JSON escaping fit under the edge's 1 MiB request limit.
export const uploadBodyLimit = 1024 * 1024;

const contentType = z.enum(["application/pdf", "image/png", "image/jpeg", "application/zip"]);
const signatures = {
  "application/pdf": Buffer.from("%PDF-"),
  "image/png": Buffer.from("89504e470d0a1a0a", "hex"),
  "image/jpeg": Buffer.from("ffd8ff", "hex"),
  "application/zip": Buffer.from("504b0304", "hex"),
} satisfies Record<z.infer<typeof contentType>, Buffer>;

const metadata = z.object({
  title: z.string().trim().min(1).max(120),
  category: z.string().trim().min(1).max(60),
  service: z.string().trim().min(1).max(80).nullable(),
  description: z.string().trim().max(500),
  active: z.boolean(),
  sortOrder: z.int32(),
});

const file = z.object({
  contentType,
  data: z.base64().min(1).describe("Base64-encoded file bytes, up to 750 KiB decoded"),
});

export const downloadView = metadata.extend({
  id: z.uuid(),
  contentType,
  size: z.int().min(1).max(maxFileSize),
});

export const createDownloadBody = metadata.extend({ file });
export const updateDownloadBody = createDownloadBody
  .partial()
  .refine((values) => Object.keys(values).length > 0);

export function decodeDownloadFile(input: z.infer<typeof file>) {
  const data = Buffer.from(input.data, "base64");
  if (data.length > maxFileSize)
    throw new ApplicationError(413, "PAYLOAD_TOO_LARGE", "File exceeds 750 KiB", ["file"], {
      reason: "STAFF_DOWNLOAD_FILE_SIZE_LIMIT_EXCEEDED",
    });
  const signature = signatures[input.contentType];
  if (!data.subarray(0, signature.length).equals(signature))
    throw new ApplicationError(422, "VALIDATION_ERROR", "File does not match its type", ["file"], {
      reason: "STAFF_DOWNLOAD_FILE_SIGNATURE_MISMATCH",
    });
  return { contentType: input.contentType, size: data.length, data };
}
