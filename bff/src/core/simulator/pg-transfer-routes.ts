import type { FastifyReply, FastifyRequest } from "fastify";
import type postgres from "postgres";
import { ApplicationError } from "../../platform/errors.js";
import {
  pgTransferOperations as operations,
  type PgTransferConfig,
  type PgTransferOperation,
} from "../contract/pg-transfers.js";
import * as imps from "./pg-imps.js";
import { lookupPincode } from "./onboarding-checks.js";
import * as funds from "./pg-fund-transfers.js";

export function isPgTransferOperation(id: string): id is PgTransferOperation {
  return Object.hasOwn(operations, id);
}

export async function runPgTransferOperation(
  sql: postgres.Sql,
  operation: PgTransferOperation,
  request: FastifyRequest,
  reply: FastifyReply,
  config: PgTransferConfig,
  origin: string,
): Promise<unknown> {
  const { agentId: inputAgentId, id } = request.params as { agentId: string; id: string };
  const agentId = inputAgentId.toLowerCase();
  const body = request.body;
  const entry = operations[operation];
  if ("requiresIdempotencyKey" in entry) {
    const clientRef = (body as { clientRef: string }).clientRef;
    if (request.headers["idempotency-key"] !== clientRef)
      throw new ApplicationError(422, "VALIDATION_ERROR", "Idempotency-Key must equal clientRef", {
        reason: "SIM_PG_TRANSFER_ROUTE_IDEMPOTENCY_KEY_MISMATCH",
      });
  }
  const created = async (result: Promise<{ value: unknown; replayed: boolean }>) => {
    const { value, replayed } = await result;
    return reply.code(replayed ? 200 : 201).send(value);
  };
  switch (operation) {
    case "getPgTransferConfig":
      return config;
    case "lookupPgImpsSender":
      return imps.lookupPgImpsSender(sql, agentId, operations[operation].body.parse(body), config);
    case "lookupPgImpsPincode": {
      try {
        return lookupPincode(operations[operation].body.parse(body).pincode);
      } catch (error) {
        if (error instanceof ApplicationError && error.status === 404)
          throw new ApplicationError(422, "PG_PINCODE_NOT_FOUND", "Postal code not found", {
            reason: "SIM_PG_SENDER_PINCODE_DIRECTORY_MISS",
          });
        throw error;
      }
    }
    case "registerPgImpsSender":
      return imps.registerPgImpsSender(
        sql,
        agentId,
        operations[operation].body.parse(body),
        config,
      );
    case "sendPgImpsOtp":
      return imps.sendPgImpsOtp(sql, agentId, operations[operation].body.parse(body), config);
    case "verifyPgImpsOtp":
      return imps.verifyPgImpsOtp(sql, agentId, operations[operation].body.parse(body));
    case "listPgImpsBanks":
      return imps.pgImpsBanks();
    case "quotePgImpsPennyDrop":
      return imps.quotePgImpsPennyDrop(
        sql,
        agentId,
        operations[operation].body.parse(body),
        config,
      );
    case "verifyPgImpsBeneficiary":
      return created(
        imps.verifyPgImpsBeneficiary(sql, agentId, operations[operation].body.parse(body), config),
      );
    case "confirmPgImpsBeneficiary":
      return imps.confirmPgImpsBeneficiary(sql, agentId, operations[operation].body.parse(body));
    case "deactivatePgImpsBeneficiary":
      return imps.deactivatePgImpsBeneficiary(sql, agentId, operations[operation].body.parse(body));
    case "quotePgImpsTransfer":
      return imps.quotePgImpsTransfer(sql, agentId, operations[operation].body.parse(body), config);
    case "createPgImpsTransfer":
      return created(
        imps.createPgImpsTransfer(sql, agentId, operations[operation].body.parse(body), config),
      );
    case "listPgImpsTransfers":
      return imps.listPgImpsTransfers(
        sql,
        agentId,
        operations[operation].query.parse(request.query).service,
      );
    case "getPgImpsTransfer":
      return imps.getPgImpsTransfer(sql, agentId, id);
    case "lookupPgIntraRecipient":
      return funds.lookupPgIntraRecipient(
        sql,
        agentId,
        operations[operation].body.parse(body).mobile,
      );
    case "quotePgIntraTransfer":
      return funds.quotePgIntraTransfer(
        sql,
        agentId,
        operations[operation].body.parse(body),
        config,
      );
    case "createPgIntraTransfer":
      return created(
        funds.createPgIntraTransfer(sql, agentId, operations[operation].body.parse(body), config),
      );
    case "listPgInterAgents":
      return funds.listPgInterAgents(sql, agentId);
    case "searchPgInterAgent":
      return funds.searchPgInterAgent(sql, agentId, operations[operation].body.parse(body).mobile);
    case "createPgInterTransfer":
      return created(
        funds.createPgInterTransfer(sql, agentId, operations[operation].body.parse(body), config),
      );
    case "createPgTopUp":
      return created(
        funds.createPgTopUp(sql, agentId, operations[operation].body.parse(body), origin, config),
      );
    case "getPgTopUp":
      return funds.getPgTopUp(sql, agentId, id, origin);
  }
}
