import type { JourneyConfig } from "@rd/server-kit/sdk-config";
import { buildPayload, resolveNext, validateStep } from "@rd/server-kit/sdk-config-eval";
import { ApplicationError } from "../../platform/errors.js";
import type { SdkFileRecord } from "./repository.js";

function allowedFileKeysForJourney(journey: JourneyConfig): Set<string> {
  const keys = new Set<string>();
  for (const step of journey.steps) {
    if (step.kind === "capture") {
      keys.add(step.outputKey ?? step.id);
    } else if (step.kind === "form") {
      for (const page of step.pages) {
        for (const field of page.fields) {
          if (field.type === "photo" || field.type === "document") {
            keys.add(field.key);
          }
        }
      }
    }
  }
  return keys;
}

function collectClientFileItems(raw: unknown): Array<Record<string, unknown>> {
  if (Array.isArray(raw)) {
    return raw.filter((item): item is Record<string, unknown> =>
      Boolean(item && typeof item === "object"),
    );
  }
  if (raw && typeof raw === "object") {
    return [raw as Record<string, unknown>];
  }
  return [];
}

export function resolveAndValidateSubmissionFiles(params: {
  journey: JourneyConfig;
  values: Record<string, unknown>;
  files: Record<string, string[]>;
  loadedFiles: SdkFileRecord[];
  clientId: string;
  subject: string;
}): Record<string, unknown> {
  const { journey, values, files, loadedFiles, clientId, subject } = params;
  const allowedKeys = allowedFileKeysForJourney(journey);

  for (const key of Object.keys(files)) {
    if (!allowedKeys.has(key)) {
      throw new ApplicationError(
        422,
        "SDK_FILE_INVALID",
        "File key does not match a capture or file field",
        { reason: "SDK_SUBMISSION_FILE_KEY_UNKNOWN" },
      );
    }
  }

  for (const [key, raw] of Object.entries(values)) {
    const allowedSet = new Set(files[key] ?? []);
    for (const item of collectClientFileItems(raw)) {
      if ("fileRef" in item && item.fileRef !== undefined) {
        if (typeof item.fileRef !== "string" || !allowedSet.has(item.fileRef)) {
          throw new ApplicationError(
            422,
            "SDK_FILE_INVALID",
            "Client values contain an unlisted fileRef",
            { reason: "SDK_SUBMISSION_VALUE_FILE_REF_UNLISTED" },
          );
        }
      }
    }
  }

  const byId = new Map(loadedFiles.map((row) => [row.id, row]));
  const resolvedValues: Record<string, unknown> = { ...values };

  // Strip untrusted client file objects for capture/file keys when no refs are provided.
  for (const key of allowedKeys) {
    if (!(key in files) || files[key]!.length === 0) {
      delete resolvedValues[key];
    }
  }

  for (const [key, refs] of Object.entries(files)) {
    if (refs.length === 0) continue;
    const clientItems = collectClientFileItems(values[key]);
    const clientByRef = new Map<string, Record<string, unknown>>();
    for (const item of clientItems) {
      if (typeof item.fileRef === "string") {
        clientByRef.set(item.fileRef, item);
      }
    }

    resolvedValues[key] = refs.map((fileRef) => {
      const row = byId.get(fileRef);
      if (
        !row ||
        row.clientId !== clientId ||
        row.subject !== subject ||
        row.status !== "uploaded"
      ) {
        throw new ApplicationError(
          422,
          "SDK_FILE_INVALID",
          "Attached file reference is invalid or already used",
          { reason: "SDK_SUBMISSION_FILE_VALIDATION_FAILED" },
        );
      }
      const clientItem = clientByRef.get(fileRef);
      const resolved: {
        fileRef: string;
        sizeBytes: number;
        mimeType: string;
        faceCount?: number;
        livenessPassed?: boolean;
      } = {
        fileRef,
        sizeBytes: row.size,
        mimeType: row.mime,
      };
      if (clientItem && typeof clientItem.faceCount === "number") {
        resolved.faceCount = clientItem.faceCount;
      }
      if (clientItem && typeof clientItem.livenessPassed === "boolean") {
        resolved.livenessPassed = clientItem.livenessPassed;
      }
      return resolved;
    });
  }

  return resolvedValues;
}

export function evaluateJourneySubmission(
  journey: JourneyConfig,
  values: Record<string, unknown>,
  nowIso: string,
): {
  fieldErrors: Record<string, string[]>;
  payload: Record<string, unknown>;
} {
  const ctx = { now: nowIso, timeZone: "Asia/Kolkata" };
  const stepsById = new Map(journey.steps.map((s) => [s.id, s]));
  const fieldErrors: Record<string, string[]> = {};
  const visited = new Set<string>();

  let currentId: string | null = journey.startStep;
  let submitTargetId: string | undefined;

  while (currentId && !visited.has(currentId) && visited.size <= journey.steps.length) {
    visited.add(currentId);
    const step = stepsById.get(currentId);
    if (!step) break;

    if (step.kind === "form" || step.kind === "schedule" || step.kind === "capture") {
      const stepErrors = validateStep(step, values, ctx);
      for (const [key, codes] of Object.entries(stepErrors)) {
        if (codes.length > 0) {
          fieldErrors[key] = codes;
        }
      }
    }

    if (step.kind === "submit") {
      submitTargetId = step.targetId;
    }

    if (step.kind === "result" || step.kind === "hostAction") {
      break;
    }

    currentId = resolveNext(step, values);
  }

  if (Object.keys(fieldErrors).length > 0) {
    return { fieldErrors, payload: {} };
  }

  const targetId =
    submitTargetId ??
    journey.steps.find((s) => s.kind === "submit")?.targetId ??
    Object.keys(journey.submitTargets)[0];

  const payload = targetId ? buildPayload(journey, targetId, values, ctx) : { ...values };
  return { fieldErrors: {}, payload };
}
