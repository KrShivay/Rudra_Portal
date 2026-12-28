import { pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";

// Columns used by the back office. The BFF owns the app-auth tables and migrations.
export const appDevices = pgTable("app_devices", {
  id: uuid().primaryKey(),
  agentId: uuid("agent_id").notNull(),
  model: text().notNull(),
  appVersion: text("app_version").notNull(),
  biometricPublicKey: text("biometric_public_key"),
  status: text().notNull(),
  boundAt: timestamp("bound_at", { withTimezone: true }).notNull(),
  lastSeenAt: timestamp("last_seen_at", { withTimezone: true }).notNull(),
  revokedAt: timestamp("revoked_at", { withTimezone: true }),
  revokedReason: text("revoked_reason"),
});

export const appRefreshTokens = pgTable("app_refresh_tokens", {
  agentId: uuid("agent_id").notNull(),
  deviceId: uuid("device_id").notNull(),
  status: text().notNull(),
  revokedAt: timestamp("revoked_at", { withTimezone: true }),
  revokedReason: text("revoked_reason"),
});
