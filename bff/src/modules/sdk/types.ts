import type { FastifyBaseLogger } from "fastify";
import type { Redis } from "ioredis";
import type { CoreClient } from "../../core/contract/client.js";
import type { AuditWriter } from "../auth/service.js";
import type { Database } from "../../platform/db.js";
import type { Config } from "../../platform/config.js";
import type { createKeyring } from "../../platform/keyring.js";

type Keyring = ReturnType<typeof createKeyring>;

export interface SdkClientRecord {
  id: string;
  tenant: string;
  name: string;
  clientId: string;
  secretHash: string;
  allowedJourneys: string[];
  allowedOrigins: string[];
  status: "active" | "disabled";
}

export interface SdkSession {
  field?: { sessionId: string; deviceId: string; generation: number };
  clientDbId: string;
  clientId: string;
  tenant: string;
  subject: string;
  journeys: string[];
  origins: string[];
  expiresAt: number;
}

export interface SdkDependencies {
  config: Config;
  db?: Database["db"];
  redis: Redis;
  core: CoreClient;
  keyring: Keyring;
  audit: AuditWriter;
  logger: FastifyBaseLogger;
}
