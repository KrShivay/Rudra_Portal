import type { Redis } from "ioredis";
import { z } from "zod";
import { allowedBbpsAmount, validBbpsParams } from "../../core/contract/bbps.js";
import {
  CoreUnavailableError,
  type CoreCallContext,
  type CoreClient,
} from "../../core/contract/client.js";
import {
  bbpsBillerSchema,
  bbpsBillersSchema,
  bbpsCategoriesSchema,
  bbpsComplaintReasonsSchema,
  bbpsConsentStatusSchema,
  bbpsFetchSchema,
  bbpsQuoteSchema,
  type bbpsComplaintsQuerySchema,
  type bbpsConsentSubmitSchema,
  type bbpsRaiseComplaintRequestSchema,
  type BbpsQuoteRequest,
  type BbpsBillersQuery,
  type BbpsFetchRequest,
  type bbpsDetailsSchema,
} from "../../core/contract/schemas.js";
import { createCatalogueCache } from "../../platform/catalogue-cache.js";
import { ApplicationError } from "../../platform/errors.js";
import { requestHash } from "../../platform/idempotency.js";

const snapshotSchema = z.object({
  biller: bbpsBillerSchema,
  bill: bbpsFetchSchema,
  paramsHash: z.string(),
});

const quoteSnapshotSchema = snapshotSchema.omit({ bill: true }).extend({
  bill: bbpsFetchSchema.optional(),
  quote: bbpsQuoteSchema,
});

export function createBbpsCatalogue(redis: Redis, core: CoreClient, now = Date.now) {
  const cached = createCatalogueCache(redis, "bbps", now);
  const ttl = 24 * 3600;
  const key = (agentId: string, fetchRef: string) => `bbps:fetch:${agentId}:${fetchRef}`;
  const quoteKey = (agentId: string, quoteRef: string) => `bbps:quote:${agentId}:${quoteRef}`;
  const consentKey = (agentId: string) => `bbps:consent:${agentId}`;

  async function getConsent(agentId: string, context: CoreCallContext) {
    const raw = await redis.get(consentKey(agentId)).catch(() => null);
    if (raw) {
      const parsed = bbpsConsentStatusSchema.safeParse(JSON.parse(raw));
      if (parsed.success && parsed.data.status === "accepted") return parsed.data;
    }
    const consent = await core.getBbpsConsent(agentId, context);
    if (consent.status === "accepted") {
      await redis
        .set(consentKey(agentId), JSON.stringify(consent), "EX", 24 * 3600)
        .catch(() => undefined);
    }
    return consent;
  }

  async function requireConsent(agentId: string, context: CoreCallContext) {
    if (typeof core.getBbpsConsent !== "function") return;
    const consent = await getConsent(agentId, context);
    if (consent.status !== "accepted") {
      throw new ApplicationError(
        403,
        "BBPS_CONSENT_REQUIRED",
        "Accept BBPS terms before making bill payments",
        { reason: "BBPS_TERMS_NOT_ACCEPTED" },
      );
    }
  }
  const listBillers = (query: BbpsBillersQuery, context: CoreCallContext) => {
    const normalized = { ...query, q: query.q?.trim().toLowerCase() };
    return cached(`billers:${requestHash(normalized)}`, bbpsBillersSchema, ttl, () =>
      core.listBbpsBillers(query, context),
    );
  };
  async function findBiller(id: string, context: CoreCallContext) {
    const page = await listBillers({ q: id }, context);
    const biller = page.items.find((item) => item.id === id);
    if (!biller)
      throw new ApplicationError(422, "VALIDATION_ERROR", "Choose a valid biller", {
        reason: "BBPS_BILLER_NOT_IN_CATALOGUE",
        fieldErrors: { "details.billerId": "FIELD_BILLER" },
      });
    return biller;
  }
  function validateParams(
    biller: z.infer<typeof bbpsBillerSchema>,
    params: Record<string, string>,
  ) {
    if (!validBbpsParams(biller, params))
      throw new ApplicationError(422, "VALIDATION_ERROR", "Invalid account details", {
        reason: "BBPS_ACCOUNT_PARAMS_INVALID",
        fieldErrors: { "details.params": "FIELD_BILLER_DETAILS" },
      });
  }

  return {
    categories: (context: CoreCallContext) =>
      cached("categories", bbpsCategoriesSchema, ttl, () => core.listBbpsCategories(context)),
    listBillers,
    getConsent,
    async submitConsent(
      agentId: string,
      body: z.infer<typeof bbpsConsentSubmitSchema>,
      context: CoreCallContext,
    ) {
      const consent = await core.submitBbpsConsent(agentId, body, context);
      await redis
        .set(consentKey(agentId), JSON.stringify(consent), "EX", 24 * 3600)
        .catch(() => undefined);
      return consent;
    },
    complaintReasons: (context: CoreCallContext) =>
      cached("complaint-reasons", bbpsComplaintReasonsSchema, ttl, () =>
        core.listBbpsComplaintReasons(context),
      ),
    raiseComplaint: (
      agentId: string,
      body: z.infer<typeof bbpsRaiseComplaintRequestSchema>,
      context: CoreCallContext,
    ) => core.raiseBbpsComplaint(agentId, body, context),
    listComplaints: (
      agentId: string,
      query: z.input<typeof bbpsComplaintsQuerySchema>,
      context: CoreCallContext,
    ) => core.listBbpsComplaints(agentId, query, context),
    async fetchBill(agentId: string, input: BbpsFetchRequest, context: CoreCallContext) {
      await requireConsent(agentId, context);
      const biller = await findBiller(input.billerId, context);
      validateParams(biller, input.params);
      if (!biller.fetchRequired)
        throw new ApplicationError(422, "VALIDATION_ERROR", "This biller supports quick pay", {
          reason: "BBPS_FETCH_FOR_QUICK_PAY_BILLER",
        });
      const bill = await core.fetchBbpsBill(input, context);
      const remaining = Date.parse(bill.expiresAt) - now();
      if (remaining > 0) {
        const snapshot = { biller, bill, paramsHash: requestHash(input.params) };
        await redis.set(key(agentId, bill.fetchRef), JSON.stringify(snapshot), "PX", remaining);
      }
      return bill;
    },
    async quotePayment(agentId: string, input: BbpsQuoteRequest, context: CoreCallContext) {
      await requireConsent(agentId, context);
      const { billerId, params, fetchRef, billAmount } = input;
      const fetchError = (reason: string) =>
        new ApplicationError(422, "VALIDATION_ERROR", "Fetch the current bill before paying", {
          reason,
          fieldErrors: { "details.fetchRef": "FIELD_CURRENT_BILL" },
        });
      const raw = fetchRef ? await redis.get(key(agentId, fetchRef)) : null;
      const snapshot = raw ? snapshotSchema.parse(JSON.parse(raw)) : undefined;
      if (
        fetchRef &&
        (!snapshot ||
          snapshot.biller.id !== billerId ||
          snapshot.paramsHash !== requestHash(params) ||
          Date.parse(snapshot.bill.expiresAt) <= now())
      )
        throw fetchError("BBPS_FETCH_SNAPSHOT_UNUSABLE");

      const biller = snapshot?.biller ?? (await findBiller(billerId, context));
      validateParams(biller, params);
      const bill = snapshot?.bill;
      if (biller.fetchRequired && !bill) throw fetchError("BBPS_FETCH_REQUIRED_FOR_BILLER");
      if (!allowedBbpsAmount(biller, billAmount, bill))
        throw new ApplicationError(
          422,
          "AMOUNT_NOT_ALLOWED",
          "Amount does not follow the biller's payment rule",
          {
            reason: "BBPS_BILL_AMOUNT_RULE_VIOLATED",
            fieldErrors: { billAmount: "FIELD_BILL_AMOUNT" },
          },
        );
      const quote = await core.quoteBbpsPayment({ ...input, agentId }, context);
      const remaining =
        Math.min(Date.parse(quote.expiresAt), bill ? Date.parse(bill.expiresAt) : Infinity) - now();
      if (
        quote.billAmount !== billAmount ||
        quote.total - billAmount !== quote.fee ||
        remaining <= 0
      )
        throw new CoreUnavailableError("connect_failed");
      await redis.set(
        quoteKey(agentId, quote.quoteRef),
        JSON.stringify({
          biller,
          bill,
          paramsHash: requestHash({ billerId, params, fetchRef }),
          quote,
        }),
        "PX",
        remaining,
      );
      return quote;
    },
    async validatePayment(
      agentId: string,
      { billerId, params, fetchRef, quoteRef, payer }: z.infer<typeof bbpsDetailsSchema>,
      amount: number,
      context: CoreCallContext = { requestId: "bbps-validate" },
    ) {
      await requireConsent(agentId, context);
      const raw = quoteRef ? await redis.get(quoteKey(agentId, quoteRef)) : null;
      const snapshot = raw ? quoteSnapshotSchema.parse(JSON.parse(raw)) : undefined;
      if (
        !snapshot ||
        snapshot.paramsHash !== requestHash({ billerId, params, fetchRef }) ||
        Math.min(
          Date.parse(snapshot.quote.expiresAt),
          snapshot.bill ? Date.parse(snapshot.bill.expiresAt) : Infinity,
        ) <= now()
      )
        throw new ApplicationError(422, "VALIDATION_ERROR", "Get a current payment quote", {
          reason: "BBPS_PAYMENT_QUOTE_UNUSABLE",
          fieldErrors: { "details.quoteRef": "FIELD_CURRENT_QUOTE" },
        });
      if (amount !== snapshot.quote.total)
        throw new ApplicationError(422, "AMOUNT_NOT_ALLOWED", "Pay the quoted total", {
          reason: "BBPS_PAYMENT_QUOTED_TOTAL_MISMATCH",
          fieldErrors: { "details.quoteRef": "FIELD_CORRECT_TOTAL" },
        });
      if (Boolean(payer) !== snapshot.quote.payerRequired) {
        const message = snapshot.quote.payerRequired
          ? "Enter the payer details required for this payment"
          : "Remove payer details for this payment";
        throw new ApplicationError(422, "VALIDATION_ERROR", message, {
          reason: "BBPS_PAYER_DETAILS_MISMATCH",
          fieldErrors: {
            "details.payer": snapshot.quote.payerRequired
              ? "FIELD_PAYER_REQUIRED"
              : "FIELD_PAYER_REMOVE",
          },
        });
      }
      return snapshot;
    },
  };
}

export type BbpsCatalogue = ReturnType<typeof createBbpsCatalogue>;
