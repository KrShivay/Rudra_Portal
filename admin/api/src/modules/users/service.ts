import type { AuditContext, Role } from "../../platform/audit.js";
import type { grantSchema } from "../../platform/schemas.js";
import type { z } from "zod";
import type { Config } from "../../platform/config.js";
import type { OutboxDispatcher } from "../../platform/outbox.js";
import type { Sealer } from "../../platform/sealed.js";
import { createTemporaryCredential } from "@rd/server-kit/password";
import type { createUserRepository } from "./repository.js";

export function createUserService(
  repository: ReturnType<typeof createUserRepository>,
  config: Config,
  sealer: Sealer,
  dispatchOutbox: OutboxDispatcher,
) {
  return {
    list: repository.list,
    update: repository.update,
    async create(
      context: AuditContext,
      values: { email: string; name: string; role: Role; grants?: z.infer<typeof grantSchema>[] },
    ) {
      const { temporaryPassword, passwordHash, temporaryExpiresAt } =
        await createTemporaryCredential(config.TEMP_CREDENTIAL_TTL_HOURS);
      const { user, outboxId, emailMasked, smsMasked } = await repository.create(
        context,
        { ...values, temporaryPassword, passwordHash, temporaryExpiresAt },
        sealer,
      );
      const result = await dispatchOutbox(outboxId, {
        hasEmail: Boolean(emailMasked),
        hasMobile: Boolean(smsMasked),
      });
      return { user, delivery: { ...result, emailMasked, smsMasked } };
    },
    async resetPassword(context: AuditContext, id: string) {
      const { temporaryPassword, passwordHash, temporaryExpiresAt } =
        await createTemporaryCredential(config.TEMP_CREDENTIAL_TTL_HOURS);
      const { outboxId, emailMasked, smsMasked } = await repository.resetPassword(
        context,
        id,
        { temporaryPassword, passwordHash, temporaryExpiresAt },
        sealer,
      );
      const result = await dispatchOutbox(outboxId, {
        hasEmail: Boolean(emailMasked),
        hasMobile: Boolean(smsMasked),
      });
      return { delivery: { ...result, emailMasked, smsMasked } };
    },
  };
}
