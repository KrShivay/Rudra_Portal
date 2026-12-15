import type { Redis } from "ioredis";
import { createCatalogueCache } from "../../platform/catalogue-cache.js";
import type { CoreClient, CoreCallContext } from "../../core/contract/client.js";
import {
  rechargeCirclesSchema,
  rechargeOperatorsSchema,
  rechargePlansSchema,
} from "../../core/contract/schemas.js";

const hour = 3600;

export function createRechargeCatalogue(redis: Redis, core: CoreClient, now = Date.now) {
  const cached = createCatalogueCache(redis, "recharge", now);

  return {
    operators: (
      query: Parameters<CoreClient["listRechargeOperators"]>[0],
      context: CoreCallContext,
    ) =>
      cached(`operators:${query.kind}`, rechargeOperatorsSchema, 24 * hour, () =>
        core.listRechargeOperators(query, context),
      ),
    circles: (context: CoreCallContext) =>
      cached("circles", rechargeCirclesSchema, 24 * hour, () => core.listRechargeCircles(context)),
    lookup: (query: Parameters<CoreClient["lookupRechargeNumber"]>[0], context: CoreCallContext) =>
      core.lookupRechargeNumber(query, context),
    plans: (query: Parameters<CoreClient["listRechargePlans"]>[0], context: CoreCallContext) =>
      cached(`plans:${query.operatorCode}:${query.circleCode}`, rechargePlansSchema, hour, () =>
        core.listRechargePlans(query, context),
      ),
    ottPlans: (query: Parameters<CoreClient["listOttPlans"]>[0], context: CoreCallContext) =>
      cached(`ott-plans:${query.operatorCode}`, rechargePlansSchema, hour, () =>
        core.listOttPlans(query, context),
      ),
    dthCustomerInfo: (
      body: Parameters<CoreClient["getDthCustomerInfo"]>[0],
      context: CoreCallContext,
    ) => core.getDthCustomerInfo(body, context),
  };
}
export type RechargeCatalogue = ReturnType<typeof createRechargeCatalogue>;
