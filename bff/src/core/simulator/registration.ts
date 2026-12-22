import { randomUUID } from "node:crypto";
import type postgres from "postgres";
import { z } from "zod";
import { ApplicationError } from "../../platform/errors.js";
import { requestGeoJson } from "../../platform/request-geo.js";
import { registrationFieldErrors } from "../contract/registration-fields.js";
import {
  registrationStepSchema,
  unsupportedRegistrationFieldTypes,
  type RegistrationInput,
  type RegistrationList,
  type RegistrationStep,
} from "../contract/registration.js";

type Stage =
  | "form"
  | "otp"
  | "biometric"
  | "rd_missing"
  | "capture_failed"
  | "pending_review"
  | "active"
  | "rejected_retry"
  | "rejected";
type State = {
  revision: number;
  stage: Stage;
  scenario?: "reject_retry" | "reject" | "expired";
  challengeId?: string;
  resendAfter?: string;
  expiresAt?: string;
};
type Option = {
  option: string;
  title_code: string;
  title: RegistrationList["items"][number]["title"] | null;
  flow: "bank" | "form";
  fields: unknown;
  hi: Record<string, string>;
  mandatory_agent_id: string | null;
};
const initial: State = { revision: 0, stage: "form" };

function status(state: State) {
  if (state.stage === "active" || state.stage === "pending_review") return state.stage;
  if (state.stage === "rejected" || state.stage === "rejected_retry") return "rejected";
  return state.revision === 0 ? "not_started" : "in_progress";
}

function redirect(option: Option, state: State, agentId: string) {
  if (
    option.mandatory_agent_id === agentId.toLowerCase() &&
    !["pending_review", "active", "rejected"].includes(status(state))
  )
    return { target: `/registration/${option.option}`, reason: "REGISTRATION_REQUIRED" };
}

function stepId(state: State) {
  return `step-${state.revision}`;
}

function present(option: Option, state: State, agentId: string): RegistrationStep {
  const base = { stepId: stepId(state), redirect: redirect(option, state, agentId) };
  switch (state.stage) {
    case "form":
      return registrationStepSchema.parse({
        ...base,
        kind: "form",
        fieldSchemaVersion: 1,
        fields: option.fields,
        hi: option.hi,
      });
    case "otp":
      return registrationStepSchema.parse({ ...state, ...base, kind: "otp" });
    case "biometric":
      return {
        ...base,
        kind: "biometric",
        capture: {
          provider: "rd",
          modality: "finger",
          pidOptions:
            '<PidOptions ver="1.0"><Opts fCount="1" fType="0" format="0" pidVer="2.0" timeout="10000"/></PidOptions>',
        },
      };
    case "rd_missing":
    case "capture_failed":
    case "rejected_retry":
      return {
        ...base,
        kind: "info",
        action: "retry",
        messageCode:
          state.stage === "rd_missing"
            ? "REGISTRATION_RD_MISSING"
            : state.stage === "capture_failed"
              ? "REGISTRATION_CAPTURE_FAILED"
              : "REGISTRATION_REJECTED",
      };
    default:
      return {
        ...base,
        kind: "done",
        status: state.stage,
        ...(state.stage === "rejected" && { reasonCode: "REGISTRATION_REJECTED" }),
      };
  }
}

function otp(state: State, now: number, expired = false): State {
  return {
    revision: state.revision + 1,
    stage: "otp",
    scenario: state.scenario,
    challengeId: randomUUID(),
    resendAfter: new Date(now + (expired ? 0 : 15_000)).toISOString(),
    expiresAt: new Date(now + (expired ? 0 : 300_000)).toISOString(),
  };
}

function invalid(): never {
  throw new ApplicationError(422, "REGISTRATION_INPUT_INVALID", "Invalid registration input", {
    reason: "SIM_REGISTRATION_PAYLOAD_INVALID",
  });
}

const otpSubmission = z.discriminatedUnion("action", [
  z.strictObject({ action: z.literal("resend"), challengeId: z.uuid() }),
  z.strictObject({
    action: z.literal("verify"),
    challengeId: z.uuid(),
    otp: z.string().regex(/^\d{6}$/),
  }),
]);
const biometricSubmission = z.discriminatedUnion("outcome", [
  z.strictObject({ outcome: z.literal("captured"), pidData: z.string().min(1).max(196_608) }),
  z.strictObject({ outcome: z.literal("rd_missing") }),
  z.strictObject({ outcome: z.literal("capture_failed") }),
]);

function advance(
  option: Option,
  state: State,
  step: RegistrationStep,
  payload: RegistrationInput["payload"],
  now: number,
): State {
  const next = (stage: Stage): State => ({
    revision: state.revision + 1,
    stage,
    scenario: state.scenario,
  });
  switch (step.kind) {
    case "form": {
      if (Object.keys(registrationFieldErrors(step, payload, new Date(now).toISOString())).length)
        invalid();
      if (option.flow === "form") return next("pending_review");
      const suffix = String(payload.aadhaar).slice(-1);
      const scenario =
        suffix === "1"
          ? "reject_retry"
          : suffix === "2"
            ? "reject"
            : suffix === "3"
              ? "expired"
              : undefined;
      return otp({ ...state, scenario }, now, scenario === "expired");
    }
    case "otp": {
      const parsed = otpSubmission.safeParse(payload);
      if (!parsed.success || parsed.data.challengeId !== step.challengeId) invalid();
      if (parsed.data.action === "resend") {
        if (now < Date.parse(step.resendAfter))
          throw new ApplicationError(409, "REGISTRATION_OTP_COOLDOWN", "Wait before resending", {
            reason: "SIM_REGISTRATION_OTP_RESEND_EARLY",
          });
        return otp(state, now);
      }
      if (now >= Date.parse(step.expiresAt))
        throw new ApplicationError(409, "REGISTRATION_OTP_EXPIRED", "Registration OTP expired", {
          reason: "SIM_REGISTRATION_OTP_CHALLENGE_EXPIRED",
        });
      if (parsed.data.otp !== "123456")
        throw new ApplicationError(422, "REGISTRATION_OTP_INVALID", "Incorrect registration OTP", {
          reason: "SIM_REGISTRATION_OTP_CODE_MISMATCH",
        });
      return next("biometric");
    }
    case "biometric": {
      const parsed = biometricSubmission.safeParse(payload);
      if (!parsed.success) invalid();
      if (parsed.data.outcome !== "captured") return next(parsed.data.outcome);
      return next(
        state.scenario === "reject_retry"
          ? "rejected_retry"
          : state.scenario === "reject"
            ? "rejected"
            : "active",
      );
    }
    case "info":
      if (payload.action !== step.action || Object.keys(payload).length !== 1) invalid();
      return state.stage === "rejected_retry"
        ? { revision: state.revision + 1, stage: "form" }
        : next("biometric");
    case "done":
      throw new ApplicationError(
        409,
        "REGISTRATION_RETRY_REFUSED",
        "Registration cannot be retried",
        {
          reason: "SIM_REGISTRATION_TERMINAL_STEP",
        },
      );
  }
}

const loggedUnsupportedOptions = new Set<string>();

function isOptionSupported(row: Pick<Option, "option" | "fields">) {
  const unsupported = unsupportedRegistrationFieldTypes(row.fields);
  if (!unsupported.length) return true;
  if (!loggedUnsupportedOptions.has(row.option)) {
    loggedUnsupportedOptions.add(row.option);
    console.warn(
      JSON.stringify({
        msg: "Skipping registration option with unsupported field types",
        option: row.option,
        types: unsupported,
      }),
    );
  }
  return false;
}

async function load(sql: postgres.Sql | postgres.TransactionSql, agentId: string, option: string) {
  const [row] = await sql<(Option & { state: State | null })[]>`
    SELECT o.*, s.state FROM registration_options o
    LEFT JOIN registration_state s ON s.option = o.option AND s.agent_id = ${agentId}
    WHERE o.option = ${option}
  `;
  if (!row)
    throw new ApplicationError(404, "REGISTRATION_NOT_FOUND", "Registration option unavailable", {
      reason: "SIM_REGISTRATION_OPTION_MISSING",
    });
  if (!isOptionSupported(row))
    throw new ApplicationError(404, "REGISTRATION_NOT_FOUND", "Registration option unavailable", {
      reason: "SIM_REGISTRATION_OPTION_UNSUPPORTED",
    });
  return { option: row, state: row.state ?? initial };
}

export async function listRegistrations(
  sql: postgres.Sql,
  agentId: string,
): Promise<RegistrationList> {
  const allRows = await sql<(Option & { state: State | null })[]>`
    SELECT o.*, s.state FROM registration_options o
    LEFT JOIN registration_state s ON s.option = o.option AND s.agent_id = ${agentId}
    ORDER BY o.option
  `;
  const rows = allRows.filter(isOptionSupported);
  return {
    items: rows.map((row) => {
      const state = row.state ?? initial;
      return {
        option: row.option,
        titleCode: row.title_code,
        title: row.title ?? undefined,
        status: status(state),
        retryAllowed: ["rejected_retry", "rd_missing", "capture_failed"].includes(state.stage),
        currentStepId: stepId(state),
        ...(status(state) === "rejected" && { reasonCode: "REGISTRATION_REJECTED" }),
      };
    }),
    redirect: rows.map((row) => redirect(row, row.state ?? initial, agentId)).find(Boolean),
  };
}

export async function getRegistrationStep(sql: postgres.Sql, agentId: string, name: string) {
  const { option, state } = await load(sql, agentId, name);
  return present(option, state, agentId);
}

export async function submitRegistrationStep(
  sql: postgres.Sql,
  agentId: string,
  name: string,
  input: RegistrationInput & { clientRef: string },
  key: unknown,
) {
  if (typeof key !== "string" || key.toLowerCase() !== input.clientRef.toLowerCase())
    throw new ApplicationError(422, "REGISTRATION_INPUT_INVALID", "Invalid idempotency key", {
      reason: "SIM_REGISTRATION_KEY_MISMATCH",
    });
  return sql.begin(async (tx) => {
    await tx`SELECT pg_advisory_xact_lock(hashtextextended(${`registration:${agentId.toLowerCase()}:${name}`}, 0))`;
    const [previous] = await tx<{ result: RegistrationStep }[]>`
      SELECT result FROM registration_writes WHERE agent_id = ${agentId}
      AND option = ${name} AND step_id = ${input.stepId} AND key = ${input.clientRef}
    `;
    if (previous) return previous.result;
    const { option, state } = await load(tx, agentId, name);
    if (input.stepId !== stepId(state))
      throw new ApplicationError(409, "REGISTRATION_STEP_STALE", "Registration step changed", {
        reason: "SIM_REGISTRATION_REVISION_CHANGED",
      });
    const updated = advance(
      option,
      state,
      present(option, state, agentId),
      input.payload,
      Date.now(),
    );
    const result = present(option, updated, agentId);
    await tx`
      INSERT INTO registration_state (agent_id, option, state, geo)
      VALUES (${agentId}, ${name}, ${tx.json(updated)}, ${requestGeoJson(tx)})
      ON CONFLICT (agent_id, option) DO UPDATE SET state = EXCLUDED.state, geo = EXCLUDED.geo
    `;
    await tx`
      INSERT INTO registration_writes (agent_id, option, step_id, key, result)
      VALUES (${agentId}, ${name}, ${input.stepId}, ${input.clientRef}, ${tx.json(JSON.parse(JSON.stringify(result)))})
    `;
    return result;
  });
}
