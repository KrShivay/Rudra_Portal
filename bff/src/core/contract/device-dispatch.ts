import { z } from "zod";
import { deviceBookingParamsSchema, deviceQuantitySchema } from "./devices.js";

export const deviceDispatchMobileSchema = z.object({ mobile: z.string().regex(/^[6-9]\d{9}$/) });
export const deviceDispatchRecipientSchema = z.object({ id: z.uuid(), name: z.string().min(1) });
export const deviceDispatchInputSchema = z.strictObject({
  bookingId: deviceBookingParamsSchema.shape.id,
  recipientId: z.uuid(),
  shippingDetails: z
    .string()
    .trim()
    .min(1)
    .max(500)
    .regex(/^[ -~]+$/),
  quantity: deviceQuantitySchema,
});
export const createDeviceDispatchSchema = deviceDispatchInputSchema.extend({
  clientRef: z.uuid(),
});
export const deviceDispatchSummarySchema = deviceDispatchInputSchema
  .omit({ shippingDetails: true })
  .extend({
    id: z.uuid(),
    device: z.string(),
    recipientName: z.string(),
    status: z.literal("recorded"),
    createdAt: z.iso.datetime(),
  });
export const deviceDispatchSchema = deviceDispatchSummarySchema.extend({
  shippingDetails: deviceDispatchInputSchema.shape.shippingDetails,
});
export const deviceSubscriptionStatusSchema = z.object({
  id: z.uuid(),
  device: z.string(),
  serial: z.string().nullable(),
  plan: z.string(),
  startsOn: z.iso.date(),
  endsOn: z.iso.date().nullable(),
  renewsOn: z.iso.date().nullable(),
  status: z.enum(["active", "expired", "pending", "cancelled"]),
});
const nextCursor = z.string().max(200).nullable();
export const deviceSubscriptionPageSchema = z.object({
  items: z.array(deviceSubscriptionStatusSchema),
  nextCursor,
});
export const deviceDispatchPageSchema = z.object({
  items: z.array(deviceDispatchSummarySchema),
  nextCursor,
});
export type CreateDeviceDispatch = z.infer<typeof createDeviceDispatchSchema>;
