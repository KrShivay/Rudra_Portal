import { z } from "zod";

export const captureGeoSchema = z.strictObject({
  latitude: z.number().min(-90).max(90),
  longitude: z.number().min(-180).max(180),
  accuracyM: z.number().int().nonnegative(),
  fixAt: z.iso.datetime(),
  mock: z.boolean(),
  precision: z.enum(["precise", "approximate"]),
});

export const captureGeocodeSchema = z.strictObject({
  line: z.string().max(500).nullable(),
  subLocality: z.string().max(500).nullable(),
  locality: z.string().max(500).nullable(),
  district: z.string().max(500).nullable(),
  state: z.string().max(500).nullable(),
  pincode: z.string().max(500).nullable(),
  country: z.string().max(500).nullable(),
});

export const captureContextSchema = z.strictObject({
  device: z.strictObject({
    manufacturer: z.string().max(200).nullable(),
    model: z.string().max(200).nullable(),
    os: z.string().max(200).nullable(),
    appVersion: z.string().max(200).nullable(),
    installId: z.uuid().nullable(),
  }),
  geo: captureGeoSchema.nullable(),
  geocode: captureGeocodeSchema.nullable(),
  serverIp: z.union([z.ipv4(), z.ipv6()]),
});

export type CaptureContext = z.infer<typeof captureContextSchema>;
