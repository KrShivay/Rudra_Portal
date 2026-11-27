import { z } from "zod";
import { CREDIT_SLIP_MAX_BYTES, slipContentTypes, slipSignatures } from "../credit/types.js";

// IIBF uploads share the credit slip size limit, allowed types and magic bytes.
export const IIBF_MAX_BYTES = CREDIT_SLIP_MAX_BYTES;
export const iibfContentTypes = slipContentTypes;
export const iibfSignatures = slipSignatures;

// Bump a version to ask every agent to accept the document again.
export const termsVersions = { terms: "2026-11", referral_terms: "2026-11" } as const;
export const termsDocumentSchema = z.enum(["terms", "referral_terms"]);

const timestamp = z.iso.datetime();
const pinCode = z.string().regex(/^[1-9][0-9]{5}$/);
const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .nullish()
    .transform((value) => value || null);

export const detailsBodySchema = z.strictObject({
  businessName: z.string().trim().min(2).max(80),
  email: z.email().max(120).nullish(),
  line1: z.string().trim().min(3).max(100),
  line2: optionalText(100),
  pinCode,
  postOffice: z.string().trim().min(1).max(80),
});
export type DetailsBody = z.infer<typeof detailsBodySchema>;

export const detailsViewSchema = z.object({
  ownerName: z.string(),
  mobileLast4: z.string().length(4),
  businessName: z.string().nullable(),
  email: z.string().nullable(),
  address: z
    .object({
      line1: z.string(),
      line2: z.string().nullable(),
      pinCode,
      postOffice: z.string(),
      district: z.string(),
      state: z.string(),
    })
    .nullable(),
  updatedAt: timestamp.nullable(),
});
export type DetailsView = z.infer<typeof detailsViewSchema>;

export const postalParamsSchema = z.object({ pinCode });
export const postalViewSchema = z.object({
  pinCode,
  offices: z
    .array(z.object({ postOffice: z.string(), district: z.string(), state: z.string() }))
    .min(1),
});

export const iibfViewSchema = z.object({
  status: z.enum(["not_uploaded", "pending_review", "approved", "rejected"]),
  contentType: z.enum(iibfContentTypes).nullable(),
  size: z.number().int().nullable(),
  uploadedAt: timestamp.nullable(),
  reviewReason: z.string().nullable(),
});
export type IibfView = z.infer<typeof iibfViewSchema>;

export const referralQuerySchema = z.strictObject({
  page: z.coerce.number<number>().int().min(1).max(1000).default(1),
});
export const referralViewSchema = z.object({
  code: z.string(),
  total: z.number().int(),
  items: z.array(
    z.object({
      name: z.string(),
      mobileLast4: z.string().length(4),
      status: z.string(),
      joinedAt: timestamp,
    }),
  ),
  hasMore: z.boolean(),
});

export const termsViewSchema = z.object({
  documents: z.array(
    z.object({
      document: termsDocumentSchema,
      currentVersion: z.string(),
      acceptedVersion: z.string().nullable(),
      acceptedAt: timestamp.nullable(),
    }),
  ),
});
export const acceptTermsBodySchema = z.strictObject({
  document: termsDocumentSchema,
  version: z.string().min(1).max(20),
});
export type AcceptTermsBody = z.infer<typeof acceptTermsBodySchema>;
