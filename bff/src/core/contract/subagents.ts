import { z } from "zod";
import { serviceCodeSchema } from "./schemas.js";

// FOS / sub-agent management: a distributor (the manager) creates field-officer sub-agents and
// controls their status, services and limit. Core owns the rules; mobiles come back masked.
const date = z.iso.datetime();
const paise = z.number().int().nonnegative().max(100_000_000);
const name = z.string().trim().min(1).max(50);

export const subAgentStatusSchema = z.enum(["active", "inactive", "pending"]);
export const subAgentIdSchema = z.uuid();
export const subAgentStateSchema = z.object({
  code: z.string().regex(/^[A-Z]{2}$/),
  name: z.string().min(1).max(60),
});
export const subAgentStatesSchema = z.object({ items: z.array(subAgentStateSchema).max(60) });

export const subAgentServiceSchema = z.object({
  code: serviceCodeSchema,
  name: z.string().min(1).max(60),
  enabled: z.boolean(),
});
export const subAgentSummarySchema = z.object({
  id: subAgentIdSchema,
  name: z.string().min(1).max(100),
  mobileMasked: z.string().regex(/^X{6}[0-9]{4}$/),
  status: subAgentStatusSchema,
  createdAt: date,
  enabledServices: z.array(serviceCodeSchema).max(10),
});
export const subAgentDetailSchema = subAgentSummarySchema.extend({
  firstName: name,
  lastName: name,
  address: z.string().min(1).max(200),
  state: subAgentStateSchema,
  pinCode: z.string().regex(/^[1-9][0-9]{5}$/),
  // Per-transaction limit in paise. The manager's own limit is the ceiling.
  limit: paise,
  managerLimit: paise,
  // Every service the manager has, with this sub-agent's switch.
  services: z.array(subAgentServiceSchema).max(10),
});

export const subAgentInputSchema = z.strictObject({
  mobile: z.string().regex(/^[6-9][0-9]{9}$/),
  firstName: name,
  lastName: name,
  address: z.string().trim().min(1).max(200),
  state: z.string().regex(/^[A-Z]{2}$/),
  pinCode: z.string().regex(/^[1-9][0-9]{5}$/),
});
export const createSubAgentSchema = subAgentInputSchema.extend({ clientRef: z.uuid() });
export const subAgentStatusInputSchema = z.strictObject({
  status: z.enum(["active", "inactive"]),
  reason: z.string().trim().min(1).max(200).optional(),
});
export const subAgentServicesInputSchema = z.strictObject({
  services: z
    .array(z.strictObject({ code: serviceCodeSchema, enabled: z.boolean() }))
    .min(1)
    .max(10)
    .refine((items) => new Set(items.map(({ code }) => code)).size === items.length, {
      message: "Duplicate service",
    }),
  limit: paise.optional(),
});
export const subAgentQuerySchema = z.strictObject({
  search: z.string().trim().min(1).max(50).optional(),
  status: subAgentStatusSchema.optional(),
  cursor: z.string().min(1).max(200).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(25),
});
export const subAgentParamsSchema = z.object({ id: subAgentIdSchema });
export const coreSubAgentParamsSchema = z.object({
  agentId: z.uuid(),
  subAgentId: subAgentIdSchema,
});
export const subAgentPageSchema = z.object({
  items: z.array(subAgentSummarySchema),
  nextCursor: z.string().max(200).nullable(),
});

export type CreateSubAgent = z.infer<typeof createSubAgentSchema>;
export type SubAgentDetail = z.infer<typeof subAgentDetailSchema>;
export type SubAgentPage = z.infer<typeof subAgentPageSchema>;
export type SubAgentQuery = z.output<typeof subAgentQuerySchema>;
export type SubAgentStatusInput = z.infer<typeof subAgentStatusInputSchema>;
export type SubAgentServicesInput = z.infer<typeof subAgentServicesInputSchema>;
export type SubAgentStates = z.infer<typeof subAgentStatesSchema>;
