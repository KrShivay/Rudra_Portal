import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript";
import { expect, it } from "vitest";
import { coreErrorCodes } from "../src/core/contract/schemas.js";
import { mockLocationBlocked } from "../src/modules/onboarding/device-context.js";
import { messages } from "../src/platform/messages/catalogue.js";
import { outcomeMessage } from "../src/platform/messages/index.js";

const sourceDirectory = fileURLToPath(new URL("../src/", import.meta.url));
const coreMapNames = new Set(["problems", "coreMessages", "passthrough"]);
const catalogueKey = /^[A-Z][A-Z_0-9]+$/;

it("covers application, Core and framework problem codes in the BFF source", () => {
  const used = new Set<string>(["VALIDATION_ERROR", "INTERNAL_ERROR", ...coreErrorCodes]);
  const unrecognized: string[] = [];

  for (const file of readdirSync(sourceDirectory, { recursive: true, encoding: "utf8" })) {
    if (!file.endsWith(".ts")) continue;
    const path = join(sourceDirectory, file);
    const source = ts.createSourceFile(
      file,
      readFileSync(path, "utf8"),
      ts.ScriptTarget.Latest,
      true,
    );
    const simulator = file.startsWith(join("core", "simulator") + "/");

    function record(code: ts.Expression | undefined): void {
      if (code && ts.isStringLiteralLike(code)) {
        used.add(code.text);
        return;
      }
      if (code && ts.isConditionalExpression(code)) {
        record(code.whenTrue);
        record(code.whenFalse);
        return;
      }
      const expression = code?.getText();
      // Core codes are checked as a whole, and forwarded codes also appear in the maps below.
      if (expression === "error.code") return;
      // The simulator replays its stored problems and uses fail() wrappers scanned below.
      if (simulator && expression === "code") return;
      if (file === "modules/auth/otp.ts" && (expression === "status" || expression === "code")) {
        return; // Checked through consumeScript and OtpRetryError call sites below.
      }
      if (file.startsWith("modules/notifications/sms") && expression === "reason") {
        return; // Checked through reasonSchema below.
      }
      if (expression === "mockLocationBlocked") {
        used.add(mockLocationBlocked);
        return;
      }
      if (file === "modules/auth/factors.ts" && code && ts.isTemplateExpression(code)) {
        const suffix = code.templateSpans[0]?.literal.text;
        if (suffix === "_INVALID" || suffix === "_LOCKED") {
          used.add("PIN" + suffix);
          used.add("TPIN" + suffix);
          return;
        }
      }
      const line = source.getLineAndCharacterOfPosition(code?.getStart() ?? 0).line + 1;
      unrecognized.push(file + ":" + line + " " + expression);
    }

    function visit(node: ts.Node) {
      if (ts.isNewExpression(node)) {
        switch (node.expression.getText()) {
          case "ApplicationError":
            record(node.arguments?.[1]);
            break;
          case "OtpRetryError":
          case "SmsDeliveryError":
            record(node.arguments?.[0]);
            break;
        }
      }
      if (ts.isCallExpression(node)) {
        if (simulator && node.expression.getText() === "fail") record(node.arguments[2]);
        if (
          node.expression.kind === ts.SyntaxKind.SuperKeyword &&
          ts.isClassDeclaration(node.parent.parent.parent) &&
          node.parent.parent.parent.heritageClauses?.some((clause) =>
            clause.types.some((type) => type.expression.getText() === "ApplicationError"),
          )
        ) {
          record(node.arguments[1]);
        }
      }
      if (ts.isVariableDeclaration(node) && node.initializer) {
        const name = node.name.getText();
        const initializer = node.initializer;
        if (coreMapNames.has(name) && ts.isNewExpression(initializer)) {
          const entries = initializer.arguments?.[0];
          if (entries && ts.isArrayLiteralExpression(entries)) {
            for (const entry of entries.elements) {
              if (ts.isArrayLiteralExpression(entry)) record(entry.elements[0]);
            }
          }
        }
        if (coreMapNames.has(name) && ts.isObjectLiteralExpression(initializer)) {
          for (const member of initializer.properties) {
            if (member.name) used.add(member.name.getText().replace(/["']/g, ""));
          }
        }
        if (
          name === "frameworkErrorCodes" ||
          (name === "reasonSchema" && file.endsWith("sms-delivery.ts"))
        ) {
          for (const match of initializer.getText().matchAll(/"([A-Z_]+)"/g)) used.add(match[1]!);
        }
        if (name === "consumeScript") {
          for (const match of initializer.getText().matchAll(/return \{'(OTP_[A-Z_]+)'/g)) {
            used.add(match[1]!);
          }
        }
      }
      ts.forEachChild(node, visit);
    }

    visit(source);
  }

  expect(unrecognized, "unresolved error codes").toEqual([]);
  expect([...used].filter((code) => !Object.hasOwn(messages, code)).sort()).toEqual([]);
});

it("gives each catalogue entry complete translations with matching parameters", () => {
  const params = (text: string) => text.match(/\{\w+\}/g)?.sort() ?? [];
  for (const [code, { en, hi }] of Object.entries(messages)) {
    expect(code).toMatch(catalogueKey);
    expect(en.trim(), code).not.toBe("");
    expect(hi, code).toMatch(/\p{Script=Devanagari}/u);
    expect(params(hi), code).toEqual(params(en));
  }
});

it("returns outcome messages by service, state and language", () => {
  expect(outcomeMessage("bc", "success", "hi-IN,hi;q=0.9")).toBe(messages.DMT_SUCCESS.hi);
  expect(outcomeMessage("upi", "late_credited", undefined)).toBe(messages.UPI_LATE_CREDITED.en);
  expect(outcomeMessage("credit", "unknown_state", "en")).toBeUndefined();
  expect(outcomeMessage("cms", "failed", "en", "PARTNER_TIMEOUT")).toBe(
    messages.PARTNER_TIMEOUT.en,
  );
  expect(outcomeMessage("cms", "failed", "hi", "INSUFFICIENT_BALANCE")).toBe(
    messages.INSUFFICIENT_BALANCE.hi,
  );
  expect(outcomeMessage("bbps", "reversed", "en", "PARTNER_REVERSED")).toBe(
    messages.PARTNER_REVERSED.en,
  );
  expect(outcomeMessage("cms", "failed", "en", "UNDOCUMENTED_REASON")).toBe(messages.CMS_FAILED.en);
});
