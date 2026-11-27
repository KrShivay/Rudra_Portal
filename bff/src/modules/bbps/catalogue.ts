import type { Redis } from "ioredis";
import { z } from "zod";
import { allowedBbpsAmount, validBbpsParams } from "../../core/contract/bbps.js";
import type { CoreCallContext, CoreClient } from "../../core/contract/client.js";
import {
  bbpsBillerSchema,
  bbpsBillersSchema,
  bbpsCategoriesSchema,
  bbpsFetchSchema,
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

export function createBbpsCatalogue(redis: Redis, core: CoreClient, now = Date.now) {
  const cached = createCatalogueCache(redis, "bbps", now);
  const ttl = 24 * 3600;
  const key = (agentId: string, fetchRef: string) => `bbps:fetch:${agentId}:${fetchRef}`;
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
        fieldErrors: { "details.billerId": "Choose a valid biller" },
      });
    return biller;
  }
  function validateParams(
    biller: z.infer<typeof bbpsBillerSchema>,
    params: Record<string, string>,
  ) {
    if (!validBbpsParams(biller, params))
      throw new ApplicationError(422, "VALIDATION_ERROR", "Invalid account details", {
        fieldErrors: { "details.params": "Check the biller's account details" },
      });
  }

  return {
    categories: (context: CoreCallContext) =>
      cached("categories", bbpsCategoriesSchema, ttl, () => core.listBbpsCategories(context)),
    listBillers,
    async fetchBill(agentId: string, input: BbpsFetchRequest, context: CoreCallContext) {
      const biller = await findBiller(input.billerId, context);
      validateParams(biller, input.params);
      if (!biller.fetchRequired)
        throw new ApplicationError(422, "VALIDATION_ERROR", "This biller supports quick pay");
      const bill = await core.fetchBbpsBill(input, context);
      const remaining = Date.parse(bill.expiresAt) - now();
      if (remaining > 0) {
        const snapshot = { biller, bill, paramsHash: requestHash(input.params) };
        await redis.set(key(agentId, bill.fetchRef), JSON.stringify(snapshot), "PX", remaining);
      }
      return bill;
    },
    async validatePayment(
      agentId: string,
      { billerId, params, fetchRef }: z.infer<typeof bbpsDetailsSchema>,
      amount: number,
      context: CoreCallContext,
    ) {
      const fetchError = () =>
        new ApplicationError(422, "VALIDATION_ERROR", "Fetch the current bill before paying", {
          fieldErrors: { "details.fetchRef": "Fetch the current bill before paying" },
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
        throw fetchError();

      const biller = snapshot?.biller ?? (await findBiller(billerId, context));
      validateParams(biller, params);
      const bill = snapshot?.bill;
      if (biller.fetchRequired && !bill) throw fetchError();
      if (!allowedBbpsAmount(biller, amount, bill))
        throw new ApplicationError(
          422,
          "AMOUNT_NOT_ALLOWED",
          "Amount does not follow the biller's payment rule",
          {
            fieldErrors: { amount: "Enter an amount allowed by the biller" },
          },
        );
      return { biller, bill };
    },
  };
}

export type BbpsCatalogue = ReturnType<typeof createBbpsCatalogue>;
