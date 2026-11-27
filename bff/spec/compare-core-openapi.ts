import { isDeepStrictEqual } from "node:util";

type Fields = Record<string, unknown>;
type Change = { operation: string; part: string; compatible: boolean };
type Slot = { schema: Fields; required?: boolean; optionalAddition?: boolean };

const methods = ["get", "put", "post", "delete", "options", "head", "patch", "trace"];
const annotations = new Set([
  "title",
  "description",
  "example",
  "examples",
  "default",
  "deprecated",
  "externalDocs",
]);
const lowerBounds = ["minimum", "exclusiveMinimum", "minLength", "minItems", "minProperties"];
const upperBounds = ["maximum", "exclusiveMaximum", "maxLength", "maxItems", "maxProperties"];

function object(value: unknown): Fields {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new Error("Expected an object in the OpenAPI document.");
  }
  return value as Fields;
}

function entries(value: unknown) {
  return value === undefined ? [] : Object.entries(object(value));
}

function dereference(value: unknown, document: Fields, refs: readonly string[]) {
  const ref = object(value).$ref;
  if (typeof ref !== "string" || !ref.startsWith("#/") || refs.includes(ref)) {
    throw new Error(`Expected a non-recursive local OpenAPI reference, received ${String(ref)}.`);
  }
  const resolved = decodeURIComponent(ref.slice(2))
    .split("/")
    .map((token) => token.replaceAll("~1", "/").replaceAll("~0", "~"))
    .reduce<unknown>((node, token) => {
      const fields = object(node);
      if (!Object.hasOwn(fields, token)) throw new Error(`Unresolved OpenAPI reference ${ref}.`);
      return fields[token];
    }, document);
  return { resolved, refs: [...refs, ref] };
}

function resolveObject(value: unknown, document: Fields, refs: readonly string[] = []): Fields {
  const fields = object(value);
  if (fields.$ref === undefined) return fields;
  const target = dereference(fields, document, refs);
  return resolveObject(target.resolved, document, target.refs);
}

function sortValues(values: unknown[]) {
  return values
    .map((value) => ({
      value,
      key: JSON.stringify(value, (_key, item: unknown) =>
        item && typeof item === "object" && !Array.isArray(item)
          ? Object.fromEntries(
              Object.keys(item)
                .sort()
                .map((name) => [name, (item as Fields)[name]]),
            )
          : item,
      ),
    }))
    .sort((a, b) => (a.key < b.key ? -1 : Number(a.key > b.key)))
    .map(({ value }) => value);
}

function normalizeSchema(value: unknown, document: Fields, refs: readonly string[] = []): Fields {
  if (value === undefined || value === true) return {};
  if (value === false) return { not: {} };
  const schema = Object.fromEntries(
    entries(value).filter(([key]) => !annotations.has(key) && !key.startsWith("x-")),
  );
  if (schema.$ref !== undefined) {
    const target = dereference(schema, document, refs);
    const resolved = normalizeSchema(target.resolved, document, target.refs);
    delete schema.$ref;
    return Object.keys(schema).length
      ? { allOf: [resolved, normalizeSchema(schema, document, refs)] }
      : resolved;
  }
  for (const key of ["properties", "patternProperties", "$defs", "dependentSchemas"]) {
    if (schema[key] !== undefined) {
      schema[key] = Object.fromEntries(
        entries(schema[key]).map(([name, child]) => [name, normalizeSchema(child, document, refs)]),
      );
    }
  }
  for (const key of [
    "items",
    "not",
    "propertyNames",
    "additionalProperties",
    "contains",
    "if",
    "then",
    "else",
  ]) {
    if (schema[key] !== undefined) schema[key] = normalizeSchema(schema[key], document, refs);
  }
  for (const key of ["allOf", "anyOf", "oneOf", "prefixItems"]) {
    const children = schema[key];
    if (Array.isArray(children)) {
      const normalized = children.map((child: unknown) => normalizeSchema(child, document, refs));
      schema[key] = key === "prefixItems" ? normalized : sortValues(normalized);
    }
  }
  if (schema.type !== undefined) {
    const types: unknown[] = Array.isArray(schema.type) ? schema.type : [schema.type];
    schema.type = [...new Set(schema.nullable === true ? [...types, "null"] : types)].sort();
  }
  delete schema.nullable;
  if (Array.isArray(schema.required)) schema.required = [...schema.required].sort();
  if (Object.hasOwn(schema, "const")) {
    schema.enum = Array.isArray(schema.enum)
      ? schema.enum.filter((item) => isDeepStrictEqual(item, schema.const))
      : [schema.const];
    delete schema.const;
  }
  if (Array.isArray(schema.enum)) schema.enum = sortValues(schema.enum);
  for (const [exclusive, inclusive] of [
    ["exclusiveMinimum", "minimum"],
    ["exclusiveMaximum", "maximum"],
  ] as const) {
    if (schema[exclusive] === true) {
      schema[exclusive] = schema[inclusive];
      delete schema[inclusive];
    }
    if (schema[exclusive] === false || schema[exclusive] === undefined) delete schema[exclusive];
  }
  const { allOf, ...rest } = schema;
  if (Array.isArray(allOf) && allOf.length === 1 && !Object.keys(rest).length) {
    return object(allOf[0]);
  }
  return schema;
}

// Requests must accept the published inputs. Responses must stay within the published outputs.
// For unfamiliar constraints, require equality instead of guessing at schema implication.
function accepts(target: Fields, source: Fields): boolean {
  if (
    isDeepStrictEqual(target, source) ||
    !Object.keys(target).length ||
    isDeepStrictEqual(source, { not: {} })
  )
    return true;
  const {
    type: targetType,
    enum: targetEnum,
    required: targetRequired,
    properties: targetProperties,
    additionalProperties: targetAdditional,
    items: targetItems,
    ...targetConstraints
  } = target;
  const {
    type: sourceType,
    enum: sourceEnum,
    required: sourceRequired,
    properties: sourceProperties,
    additionalProperties: sourceAdditional,
    items: sourceItems,
    ...sourceConstraints
  } = source;

  if (
    Array.isArray(targetType) &&
    (!Array.isArray(sourceType) ||
      !sourceType.every(
        (kind) =>
          targetType.includes(kind) || (kind === "integer" && targetType.includes("number")),
      ))
  )
    return false;
  if (
    Array.isArray(targetEnum) &&
    (!Array.isArray(sourceEnum) ||
      !sourceEnum.every((item) => targetEnum.some((other) => isDeepStrictEqual(item, other))))
  )
    return false;
  if (
    Array.isArray(targetRequired) &&
    !targetRequired.every((name) => Array.isArray(sourceRequired) && sourceRequired.includes(name))
  )
    return false;

  for (const [bounds, defaultBound, direction] of [
    [lowerBounds, -Infinity, 1],
    [upperBounds, Infinity, -1],
  ] as const) {
    for (const key of bounds) {
      const bound = targetConstraints[key];
      const original = sourceConstraints[key] ?? defaultBound;
      if (
        typeof bound === "number" &&
        (typeof original !== "number" || direction * original < direction * bound)
      )
        return false;
      delete targetConstraints[key];
      delete sourceConstraints[key];
    }
  }
  for (const key of ["format", "pattern"]) {
    if (targetConstraints[key] !== undefined && targetConstraints[key] !== sourceConstraints[key])
      return false;
    delete targetConstraints[key];
    delete sourceConstraints[key];
  }
  if (!isDeepStrictEqual(targetConstraints, sourceConstraints)) return false;

  const targetExtra = object(targetAdditional ?? {});
  const sourceExtra = object(sourceAdditional ?? {});
  if (!accepts(targetExtra, sourceExtra)) return false;
  const targetProps = object(targetProperties ?? {});
  const sourceProps = object(sourceProperties ?? {});
  for (const key of Object.keys({ ...targetProps, ...sourceProps })) {
    const accepted = Object.hasOwn(targetProps, key) ? object(targetProps[key]) : targetExtra;
    const produced = Object.hasOwn(sourceProps, key) ? object(sourceProps[key]) : sourceExtra;
    if (!accepts(accepted, produced)) return false;
  }
  return accepts(object(targetItems ?? {}), object(sourceItems ?? {}));
}

function operations(document: Fields) {
  if (typeof document.openapi !== "string" || !/^3\.[01]\./.test(document.openapi)) {
    throw new Error("Expected an OpenAPI 3.0 or 3.1 document.");
  }
  const result = new Map<string, { item: Fields; operation: Fields }>();
  for (const [path, value] of Object.entries(object(document.paths))) {
    const item = resolveObject(value, document);
    for (const method of methods) {
      if (item[method] === undefined) continue;
      result.set(`${method.toUpperCase()} ${path}`, {
        item,
        operation: object(item[method]),
      });
    }
  }
  return result;
}

function parameterSchema(parameter: Fields, document: Fields): Fields {
  if (parameter.content === undefined) return normalizeSchema(parameter.schema, document);
  return {
    content: Object.fromEntries(
      entries(parameter.content).map(([media, value]) => [
        media,
        normalizeSchema(object(value).schema, document),
      ]),
    ),
  };
}

function operationSchemas(document: Fields, item: Fields, operation: Fields) {
  const request = new Map<string, Slot>();
  const response = new Map<string, Slot>();
  for (const value of [item.parameters, operation.parameters]) {
    if (!Array.isArray(value)) continue;
    for (const raw of value) {
      const parameter = resolveObject(raw, document);
      const name = String(parameter.name);
      const label = `request ${String(parameter.in)} parameter ${parameter.in === "header" ? name.toLowerCase() : name}`;
      const required = parameter.required === true;
      request.set(label, {
        schema: parameterSchema(parameter, document),
        required,
        optionalAddition: !required,
      });
    }
  }

  const body = operation.requestBody ? resolveObject(operation.requestBody, document) : {};
  for (const [media, value] of entries(body.content)) {
    request.set(`request body ${media}`, {
      schema: normalizeSchema(object(value).schema, document),
      optionalAddition: true,
    });
  }
  for (const [status, value] of entries(operation.responses)) {
    const details = resolveObject(value, document);
    const content = entries(details.content);
    if (!content.length) response.set(`response ${status} without a body`, { schema: {} });
    for (const [media, value] of content) {
      response.set(`response ${status} ${media}`, {
        schema: normalizeSchema(object(value).schema, document),
      });
    }
    for (const [name, value] of entries(details.headers)) {
      const header = resolveObject(value, document);
      const required = header.required === true;
      response.set(`response ${status} header ${name.toLowerCase()}`, {
        schema: parameterSchema(header, document),
        required,
        optionalAddition: true,
      });
    }
  }
  return { request, response, bodyRequired: body.required === true };
}

export function compareCoreOpenApi(published: unknown, served: unknown) {
  const expectedDoc = object(published);
  const actualDoc = object(served);
  const expected = operations(expectedDoc);
  const actual = operations(actualDoc);
  const missing = [...expected.keys()].filter((key) => !actual.has(key)).sort();
  const extra = [...actual.keys()].filter((key) => !expected.has(key)).sort();
  const changed: Change[] = [];

  for (const operation of [...expected.keys()].sort()) {
    const servedOperation = actual.get(operation);
    if (!servedOperation) continue;
    const publishedOperation = expected.get(operation)!;
    try {
      const before = operationSchemas(
        expectedDoc,
        publishedOperation.item,
        publishedOperation.operation,
      );
      const after = operationSchemas(actualDoc, servedOperation.item, servedOperation.operation);
      if (before.bodyRequired !== after.bodyRequired) {
        changed.push({
          operation,
          part: "request body requiredness",
          compatible: !after.bodyRequired,
        });
      }
      for (const direction of ["request", "response"] as const) {
        for (const part of [
          ...new Set([...before[direction].keys(), ...after[direction].keys()]),
        ].sort()) {
          const original = before[direction].get(part);
          const current = after[direction].get(part);
          if (!original || !current) {
            changed.push({
              operation,
              part,
              compatible: !original && current?.optionalAddition === true,
            });
          } else if (
            original.required !== current.required ||
            !isDeepStrictEqual(original.schema, current.schema)
          ) {
            const [source, target] =
              direction === "request" ? [original, current] : [current, original];
            changed.push({
              operation,
              part,
              compatible:
                (!target.required || !!source.required) && accepts(target.schema, source.schema),
            });
          }
        }
      }
    } catch (error) {
      throw new Error(`Cannot compare schemas for ${operation}: ${(error as Error).message}`, {
        cause: error,
      });
    }
  }
  return { missing, extra, changed };
}
