import {
  parseSdkInvalidation,
  sdkInvalidationChannel,
} from "@rd/server-kit/sdk-config-invalidation";
import type { FastifyBaseLogger } from "fastify";
import type { Redis } from "ioredis";
import type { SdkConfigStore } from "./config-store.js";
import type { SdkI18nStore } from "./i18n/store.js";

export async function startSdkInvalidationSubscriber(options: {
  redis: Redis;
  deployEnv?: string;
  configStore: SdkConfigStore;
  i18nStore: SdkI18nStore;
  logger: FastifyBaseLogger;
}) {
  const { redis, deployEnv = "development", configStore, i18nStore, logger } = options;
  if (typeof redis.duplicate !== "function") {
    return { close: async () => {} };
  }

  const channel = sdkInvalidationChannel(deployEnv);
  const subscriber = redis.duplicate();
  subscriber.on("error", () => {});
  subscriber.on("message", (msgChannel, raw) => {
    if (msgChannel !== channel) return;
    const event = parseSdkInvalidation(raw);
    if (!event) return;
    if (event.kind === "brand" || event.kind === "journey") {
      void configStore.invalidate(event.kind, event.key).catch((err) => {
        logger.warn({ err, event }, "SDK config cache invalidation failed");
      });
    } else if (event.kind === "i18n-pack") {
      void i18nStore.invalidatePack(event.locale).catch((err) => {
        logger.warn({ err, event }, "SDK i18n pack cache invalidation failed");
      });
    } else if (event.kind === "i18n-locale") {
      void i18nStore.invalidateLocales().catch((err) => {
        logger.warn({ err, event }, "SDK i18n locales cache invalidation failed");
      });
      void i18nStore.invalidatePack(event.locale).catch((err) => {
        logger.warn({ err, event }, "SDK i18n pack cache invalidation failed");
      });
    }
  });

  if (subscriber.status === "wait") {
    await subscriber.connect();
  }
  await subscriber.subscribe(channel);

  return {
    close: async () => {
      await subscriber.unsubscribe(channel).catch(() => {});
      await subscriber.quit().catch(() => {
        subscriber.disconnect();
      });
    },
  };
}
