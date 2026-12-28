import { readFileSync, readdirSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript";

const reasonPattern = /^[A-Z][A-Z0-9]*(?:_[A-Z0-9]+)*$/;
const subclassArgs = new Map<string, { index: number; code?: string; codeIndex?: number }>([
  ["KycRetryError", { index: 4 }],
  ["OtpRetryError", { index: 2 }],
  ["SmsDeliveryError", { index: 1, codeIndex: 0 }],
  ["SettlementAccountNotReady", { index: 1, code: "ACCOUNT_NOT_READY" }],
]);

// Factories that take the check identifier at their call site.
const helperCodes = new Map([
  ["outcomeUnknown", "OUTCOME_UNKNOWN"],
  ["sessionExpired", "SESSION_EXPIRED"],
  ["proofInvalid", "APP_DEVICE_PROOF_INVALID"],
  ["unauthenticated", "UNAUTHENTICATED"],
  ["incomplete", "ONBOARDING_INCOMPLETE"],
  ["coreUnavailable", "SERVICE_UNAVAILABLE"],
  ["reportUnavailable", "SERVICE_UNAVAILABLE"],
  ["assertServiceEnabled", "SERVICE_NOT_ENABLED"],
]);

const bffHelpers: Record<string, Record<string, string | null>> = {
  "modules/auth/factors.ts": {
    weakPassword: "WEAK_PASSWORD",
    sameAsOther: "TPIN_SAME_AS_PIN",
    expiredReset: "OTP_EXPIRED",
    exhausted: "OTP_LIMIT_REACHED",
  },
  "modules/onboarding/auth.ts": {
    applicantRequired: "APPLICANT_REQUIRED",
    forbidden: "ONBOARDING_NOT_ELIGIBLE",
    panInUse: "ONBOARDING_PAN_IN_USE",
    expired: "OTP_EXPIRED",
    stepUnavailable: "ONBOARDING_STEP_UNAVAILABLE",
  },
  "modules/onboarding/flow.ts": {
    stepUnavailable: "ONBOARDING_STEP_UNAVAILABLE",
  },
  "modules/onboarding/routes.ts": {
    stepUnavailable: "ONBOARDING_STEP_UNAVAILABLE",
    unsupportedFile: "UNSUPPORTED_FILE",
  },
  "modules/onboarding/device-context.ts": {
    invalid: "VALIDATION_ERROR",
  },
  "modules/sdk/routes.ts": {
    unsupportedFile: "SDK_FILE_UNSUPPORTED",
  },
  "modules/credit/decisions.ts": {
    notCancellable: "NOT_CANCELLABLE",
  },
  "modules/credit/edits.ts": {
    pending: "CREDIT_EDIT_PENDING",
    notPending: "CREDIT_EDIT_NOT_PENDING",
    duplicateUtr: "DUPLICATE_UTR",
  },
  "modules/credit/repository.ts": {
    invalidSlip: "INVALID_SLIP",
    duplicateUtr: "DUPLICATE_UTR",
  },
  "modules/credit/service.ts": {
    invalidSlip: "INVALID_SLIP",
    duplicateUtr: "DUPLICATE_UTR",
    invalid: "VALIDATION_ERROR",
  },
  "modules/credit/slip-upload.ts": {
    unsupported: null,
  },
  "modules/bbps/catalogue.ts": {
    fetchError: "VALIDATION_ERROR",
  },
  "modules/app-auth/service.ts": {
    badChallenge: "APP_CHALLENGE_INVALID",
  },
  "modules/settlement/quotes.ts": {
    invalidSettlementQuote: "QUOTE_INVALID",
  },
  "modules/settlement/receipts.ts": {
    invalidSettlementQuote: "QUOTE_INVALID",
  },
  "modules/profile/routes.ts": {
    unsupportedFile: "UNSUPPORTED_FILE",
  },
  "modules/refunds/routes.ts": {
    notFound: "NOT_FOUND",
  },
};

const simulatorHelpers: Record<string, Record<string, string>> = {
  "kyc-review.ts": { reviewNotFound: "KYC_REVIEW_NOT_FOUND", invalid: "VALIDATION_ERROR" },
  "onboarding-checks.ts": { invalid: "VALIDATION_ERROR" },
  "onboarding-store.ts": { invalid: "VALIDATION_ERROR", missingFile: "KYC_DOCUMENT_NOT_FOUND" },
  "onboarding.ts": { invalid: "VALIDATION_ERROR", missingFile: "KYC_DOCUMENT_NOT_FOUND" },
  "pg-customers.ts": { invalidCustomerState: "PG_CUSTOMER_STATE" },
  "pg-imps.ts": { beneficiaryMissing: "BENEFICIARY_NOT_FOUND" },
  "pg-wallet.ts": { insufficientPgBalance: "INSUFFICIENT_BALANCE" },
  "pg.ts": { accountMissing: "PG_ACCOUNT_NOT_FOUND", paymentMissing: "PG_PAYMENT_NOT_FOUND" },
};
const simulatorFailFiles = new Set([
  "bc.ts",
  "kyc.ts",
  "settlement.ts",
  "store.ts",
  "subagents.ts",
  "upi.ts",
]);

const adminHelpers: Record<string, Record<string, string>> = {
  "agents/repository.ts": { notFound: "NOT_FOUND" },
  "content/repository.ts": { notFound: "NOT_FOUND" },
  "credit/routes.ts": { slipNotFound: "NOT_FOUND" },
  "downloads/repository.ts": { notFound: "NOT_FOUND" },
  "i18n/repository.ts": { notFound: "NOT_FOUND", conflict: "CONFLICT" },
  "iibf/repository.ts": { notFound: "NOT_FOUND" },
  "incidents/repository.ts": { notFound: "NOT_FOUND" },
  "kyc/repository.ts": { closedReview: "KYC_REVIEW_CLOSED" },
  "kyc/service.ts": { noReview: "KYC_REVIEW_NOT_FOUND" },
  "onboarding-config/repository.ts": { conflict: "CONFIG_CONFLICT" },
  "support/repository.ts": { notFound: "NOT_FOUND" },
};

interface Site {
  code?: string;
  reason?: string;
  location: string;
  module: string;
}

function literal(node?: ts.Node): string | undefined {
  return node && ts.isStringLiteral(node) ? node.text : undefined;
}

function scanErrorReasons(service: URL, admin = false) {
  const root = fileURLToPath(new URL("src/", service));
  const sites: Site[] = [];
  for (const entry of readdirSync(root, { recursive: true, encoding: "utf8" })) {
    if (!entry.endsWith(".ts")) continue;
    const path: string = entry;
    const source = ts.createSourceFile(
      path,
      readFileSync(join(root, path), "utf8"),
      ts.ScriptTarget.Latest,
      true,
    );
    const pieces = relative(root, join(root, path)).split("/");
    const module =
      pieces[0] === "modules"
        ? pieces[1]!
        : pieces.length > 1
          ? pieces.slice(0, pieces[0] === "core" ? 2 : 1).join("/")
          : pieces[0]!;
    function record(node: ts.Node, reason?: string, code?: string) {
      const { line } = source.getLineAndCharacterOfPosition(node.getStart(source));
      sites.push({ code, reason, location: `${path}:${line + 1}`, module });
    }

    const simulatorFile = path.startsWith("core/simulator/") ? pieces.at(-1)! : "";
    const adminFile = admin && pieces[0] === "modules" ? pieces.slice(1).join("/") : "";

    function isSimulatorFail(name: string) {
      return name === "fail" && simulatorFailFiles.has(simulatorFile);
    }

    function factoryCode(name: string) {
      const bffCode = admin ? undefined : bffHelpers[path]?.[name];
      if (bffCode === null) return null;
      return (
        helperCodes.get(name) ??
        bffCode ??
        simulatorHelpers[simulatorFile]?.[name] ??
        adminHelpers[adminFile]?.[name] ??
        (name === "conflict" && path.startsWith("core/simulator/onboarding")
          ? "ONBOARDING_STATE_CONFLICT"
          : name === "conflict" && path === "modules/credit/edits.ts"
            ? "IDEMPOTENCY_CONFLICT"
            : undefined)
      );
    }

    function isReasonForwarding(node: ts.CallExpression | ts.NewExpression) {
      for (let fn = node.parent; fn; fn = fn.parent) {
        if (!ts.isFunctionLike(fn)) continue;
        const name =
          ts.getNameOfDeclaration(fn)?.getText(source) ??
          (ts.isVariableDeclaration(fn.parent) || ts.isClassLike(fn.parent)
            ? fn.parent.name?.getText(source)
            : undefined);
        if (
          path === "core/simulator/onboarding-store.ts" &&
          name === "write" &&
          node.arguments?.[2]?.getText(source) === "detail"
        ) {
          // Old persisted receipts can lack a reason.
          return true;
        }
        return (
          name !== undefined &&
          fn.parameters.some((param) => param.name.getText(source) === "reason") &&
          (ts.isConstructorDeclaration(fn)
            ? subclassArgs.has(name)
            : factoryCode(name) !== undefined || isSimulatorFail(name))
        );
      }
      return false;
    }

    function visit(node: ts.Node) {
      if (ts.isNewExpression(node) || ts.isCallExpression(node)) {
        const name = node.expression.getText(source);
        const args = node.arguments ?? [];
        const appError = ts.isNewExpression(node) && name === "ApplicationError";
        const superError =
          name === "super" &&
          ts.isExpressionStatement(node.parent) &&
          ts.isBlock(node.parent.parent) &&
          ts.isConstructorDeclaration(node.parent.parent.parent) &&
          node.parent.parent.parent.parent.heritageClauses?.some((clause) =>
            clause.types.some((type) => type.expression.getText(source) === "ApplicationError"),
          );
        if (appError || superError) {
          const extras = args[admin ? 4 : 3];
          const property =
            extras && ts.isObjectLiteralExpression(extras)
              ? extras.properties.find((prop) => prop.name?.getText(source) === "reason")
              : undefined;
          if (property && ts.isPropertyAssignment(property)) {
            record(node, literal(property.initializer), literal(args[1]));
          } else if (!property || (!admin && !isReasonForwarding(node))) {
            record(node, undefined, literal(args[1]));
          }
        } else if (ts.isNewExpression(node)) {
          const shape = subclassArgs.get(name);
          if (shape)
            record(
              node,
              literal(args[shape.index]),
              shape.code ?? literal(args[shape.codeIndex ?? 1]),
            );
        } else {
          if (isSimulatorFail(name)) record(node, literal(args[0]), literal(args[2]));
          const code = factoryCode(name);
          const needsMessage =
            (name === "invalid" && simulatorHelpers[simulatorFile]?.invalid !== undefined) ||
            (adminFile === "i18n/repository.ts" && name === "notFound") ||
            (name === "conflict" && adminHelpers[adminFile]?.conflict !== undefined);
          if (code !== undefined)
            record(
              node,
              needsMessage && args.length < 2 ? undefined : literal(args[0]),
              code ?? undefined,
            );
        }
      }
      if (
        path === "platform/errors.ts" &&
        ts.isArrayLiteralExpression(node) &&
        ts.isPropertyAssignment(node.parent) &&
        ts.isObjectLiteralExpression(node.parent.parent)
      ) {
        const code = literal(node.elements[0]);
        const reason = literal(node.elements[admin ? 3 : 1]);
        if (code && reason) record(node, reason, code);
      }
      if (
        path === "platform/errors.ts" &&
        ts.isBinaryExpression(node) &&
        ["=", "??="].includes(node.operatorToken.getText(source)) &&
        node.left.getText(source) === "reason" &&
        ts.isStringLiteral(node.right)
      ) {
        record(node, node.right.text);
      }
      if (
        admin &&
        path === "modules/onboarding-config/routes.ts" &&
        ts.isVariableDeclaration(node) &&
        node.name.getText(source) === "reason" &&
        node.initializer &&
        ts.isStringLiteral(node.initializer)
      ) {
        record(node, node.initializer.text, "VALIDATION_ERROR");
      }
      ts.forEachChild(node, visit);
    }
    visit(source);
  }
  return sites;
}

export function checkErrorReasonRegistry(service: URL, admin = false) {
  const registry = JSON.parse(
    readFileSync(new URL("src/platform/error-reasons.json", service), "utf8"),
  ) as {
    reason: string;
    code: string | string[];
    meaning: string;
  }[];
  const issues: string[] = [];
  const remaining = new Map<string, number>();
  const uses = new Map<string, string[]>();
  const registered = new Map(registry.map((entry) => [entry.reason, entry]));
  if (registered.size !== registry.length)
    issues.push("The registry contains duplicate reason identifiers");
  for (const { reason, code, location, module } of scanErrorReasons(service, admin)) {
    if (reason === undefined) {
      remaining.set(module, (remaining.get(module) ?? 0) + 1);
      issues.push(`${location} is missing an error reason`);
      continue;
    }
    if (!reasonPattern.test(reason)) issues.push(`${location} has an invalid reason ${reason}`);
    const entry = registered.get(reason);
    if (!entry) issues.push(`${location} uses unregistered reason ${reason}`);
    if (entry && code && ![entry.code].flat().includes(code))
      issues.push(`${location} uses ${reason} with ${code}, registry has ${entry.code}`);
    uses.set(reason, [...(uses.get(reason) ?? []), location]);
  }
  for (const [reason, locations] of uses)
    if (locations.length > 1) issues.push(`${reason} is used at ${locations.join(", ")}`);
  for (const entry of registry) {
    if (!uses.has(entry.reason)) issues.push(`${entry.reason} is unused`);
    if (!entry.meaning.trim()) issues.push(`${entry.reason} is missing its meaning`);
  }

  const total = [...remaining.values()].reduce((sum, count) => sum + count, 0);
  console.info(
    `${admin ? "Admin API" : "BFF and Core simulator"}: ${registered.size} reasons, ${total} unmigrated sites`,
  );
  console.info(
    [...remaining]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([module, count]) => `${module}=${count}`)
      .join(", "),
  );
  return issues;
}
