import { z } from "zod";
import { reasonSchema, transactionStateSchema } from "./schemas.js";

const date = z.iso.datetime();
const amount = z.number().int().nonnegative().max(100_000_000);
const modelId = z.string().regex(/^[a-zA-Z0-9_-]{1,64}$/);
const orderId = z.string().regex(/^[a-zA-Z0-9_-]{1,64}$/);
export const deviceQuantitySchema = z.number().int().min(1).max(10);
export const deviceAddressSchema = z.strictObject({
  recipient: z.string().trim().min(1).max(100),
  line1: z.string().trim().min(1).max(160),
  line2: z.string().trim().max(160).optional(),
  city: z.string().trim().min(1).max(80),
  state: z.string().trim().min(1).max(80),
  postalCode: z
    .string()
    .trim()
    .regex(/^[1-9][0-9]{5}$/),
});
export const deviceSubscriptionSchema = z.object({
  name: z.string().min(1).max(100),
  durationMonths: z.number().int().positive(),
  price: amount,
});
export const deviceModelSchema = z.object({
  id: modelId,
  name: z.string().min(1).max(100),
  kind: z.enum(["rd", "matm"]),
  price: amount,
  deposit: amount,
  subscription: deviceSubscriptionSchema.nullable(),
  gst: amount,
  total: amount.positive(),
  available: z.boolean(),
});
export const deviceCatalogueSchema = z.object({ items: z.array(deviceModelSchema) });
export const deviceBookingInputSchema = z.strictObject({
  modelId,
  quantity: deviceQuantitySchema,
  address: deviceAddressSchema,
  total: amount.positive(),
});
export const createDeviceBookingSchema = deviceBookingInputSchema.extend({
  agentId: z.uuid(),
  clientRef: z.uuid(),
  deadline: date,
});
export const deviceBookingStatusSchema = z.enum([
  "pending",
  "failed",
  "booked",
  "dispatched",
  "delivered",
  "cancelled",
  "refunded",
]);
export const deviceBookingEventSchema = z.object({ status: deviceBookingStatusSchema, at: date });
export const deviceBookingPaymentSchema = z.object({
  id: z.string().max(64),
  state: transactionStateSchema,
  reason: reasonSchema.nullable(),
});
export const deviceBookingSummarySchema = z.object({
  id: orderId,
  model: deviceModelSchema,
  quantity: deviceQuantitySchema,
  total: amount.positive(),
  remainingQuantity: z.number().int().nonnegative().max(10).optional(),
  status: deviceBookingStatusSchema,
  createdAt: date,
  courier: z.string().max(100).nullable(),
  trackingNumber: z.string().max(64).nullable(),
  dispatchedAt: date.nullable(),
  deliveredAt: date.nullable(),
  payment: deviceBookingPaymentSchema,
});
export const deviceBookingDetailSchema = deviceBookingSummarySchema.extend({
  address: deviceAddressSchema,
  events: z.array(deviceBookingEventSchema),
});
export const deviceBookingQuerySchema = z.strictObject({
  cursor: z.string().min(1).max(200).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(25),
});
export const deviceBookingParamsSchema = z.object({ id: orderId });
export const coreDeviceBookingParamsSchema = deviceBookingParamsSchema.extend({
  agentId: z.uuid(),
});
export const deviceBookingPageSchema = z.object({
  items: z.array(deviceBookingSummarySchema),
  nextCursor: z.string().max(200).nullable(),
});

export type CreateDeviceBooking = z.infer<typeof createDeviceBookingSchema>;
export type DeviceModel = z.infer<typeof deviceModelSchema>;
export type DeviceBookingDetail = z.infer<typeof deviceBookingDetailSchema>;
export type DeviceBookingQuery = z.output<typeof deviceBookingQuerySchema>;
