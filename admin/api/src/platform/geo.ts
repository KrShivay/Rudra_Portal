import { z } from "zod";

export const storedGeo = z.object({
  latitude: z.number().min(-90).max(90),
  longitude: z.number().min(-180).max(180),
  accuracyM: z.number().int().nonnegative(),
  fixAt: z.iso.datetime(),
  precision: z.enum(["precise", "approximate"]),
  mock: z.boolean(),
});

export type StoredGeo = z.infer<typeof storedGeo>;
