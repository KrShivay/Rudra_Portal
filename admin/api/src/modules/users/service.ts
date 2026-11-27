import type { AuditContext, Role } from "../../platform/audit.js";
import type { grantSchema } from "../../platform/schemas.js";
import type { z } from "zod";
import type { Config } from "../../platform/config.js";
import { createTemporaryCredential } from "@rd/server-kit/password";
import type { createUserRepository } from "./repository.js";

export function createUserService(
  repository: ReturnType<typeof createUserRepository>,
  config: Config,
) {
  return {
    list: repository.list,
    update: repository.update,
    async create(
      context: AuditContext,
      values: { email: string; name: string; role: Role; grants?: z.infer<typeof grantSchema>[] },
    ) {
      const { temporaryPassword, ...credential } = await createTemporaryCredential(
        config.TEMP_CREDENTIAL_TTL_HOURS,
      );
      const user = await repository.create(context, { ...values, ...credential });
      return { user, temporaryPassword };
    },
  };
}
