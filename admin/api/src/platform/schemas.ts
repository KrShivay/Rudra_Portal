import { z } from "zod";
import { kycGrants, staffRoles } from "./db-schema.js";
import { problemSchema } from "./errors.js";

export const roleSchema = z.enum(staffRoles);
export const grantSchema = z.enum(kycGrants);
export const grantsSchema = z.array(grantSchema).max(kycGrants.length);
export const hasKycAccess = ({ role, grants }: { role: string; grants?: readonly string[] }) =>
  role === "kyc_officer" || role === "kyc_manager" || Boolean(grants?.length);
export const emailSchema = z.email().max(254).toLowerCase();
export const nameSchema = z.string().trim().min(1).max(120);
export const idParams = z.object({ id: z.uuid() });
export const presentedPassword = z.string().min(1).max(1024);
export const okSchema = z.object({ ok: z.literal(true) });
const effectivePermissionSchema = z.object({
  permission: z.string(),
  scopes: z.array(z.string()).nullable(),
});
export const staffProfile = z.object({
  id: z.uuid(),
  email: z.email(),
  name: z.string(),
  role: roleSchema,
  grants: grantsSchema.optional(),
  permissions: z.array(effectivePermissionSchema).optional(),
  mustChange: z.boolean(),
});
export const authenticatedErrors = {
  401: problemSchema,
  403: problemSchema,
};
export const targetErrors = { ...authenticatedErrors, 404: problemSchema, 422: problemSchema };
