import type { AuditContext } from "../../platform/audit.js";
import type { createContentRepository } from "./repository.js";

type Repository = ReturnType<typeof createContentRepository>;
type Fields = Omit<Parameters<Repository["create"]>[1], "startsAt" | "endsAt">;
type ContentInput = Fields & { startsAt: string; endsAt?: string | null };

function dates<T extends Partial<ContentInput>>({ startsAt, endsAt, ...fields }: T) {
  return {
    ...fields,
    startsAt: startsAt === undefined ? undefined : new Date(startsAt),
    endsAt: endsAt == null ? endsAt : new Date(endsAt),
  };
}

function serialize<T extends { startsAt: Date; endsAt: Date | null; updatedAt: Date }>(row: T) {
  return {
    ...row,
    startsAt: row.startsAt.toISOString(),
    endsAt: row.endsAt?.toISOString() ?? null,
    updatedAt: row.updatedAt.toISOString(),
  };
}

export function createContentService(repository: Repository) {
  return {
    async list() {
      return (await repository.list()).map(serialize);
    },
    async create(context: AuditContext, values: ContentInput) {
      return serialize(
        await repository.create(context, { ...dates(values), startsAt: new Date(values.startsAt) }),
      );
    },
    async update(context: AuditContext, id: string, values: Partial<ContentInput>) {
      return serialize(await repository.update(context, id, dates(values)));
    },
    remove: repository.remove,
  };
}
