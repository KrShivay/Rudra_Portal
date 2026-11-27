import { z } from "zod";

export const fileExtensions = {
  "application/pdf": "pdf",
  "image/png": "png",
  "image/jpeg": "jpg",
  "application/zip": "zip",
} as const;

export const downloadItem = z.object({
  id: z.uuid(),
  title: z.string(),
  service: z.string().nullable(),
  description: z.string(),
  contentType: z.enum(Object.keys(fileExtensions) as (keyof typeof fileExtensions)[]),
  size: z.int().positive(),
});

export const downloadList = z.object({
  groups: z.array(z.object({ category: z.string(), items: z.array(downloadItem) })),
});
