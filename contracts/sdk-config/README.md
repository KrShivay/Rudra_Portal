# SDK Config Contract (`contracts/sdk-config/`)

Language-neutral contract shared between TypeScript (`@rd/server-kit`) and Kotlin (`mobile/android/:core` and `:forms`).

## Files

- `schema.json` — Draft 2020-12 JSON Schema generated from `sdkConfigSchema` in `packages/server-kit/src/sdk-config.js` via `node scripts/gen-sdk-config-schema.mjs`.
- `validation-vectors.json` — Language-neutral test vectors (`version: 1`) that both the TS evaluator and Kotlin evaluator must pass 100%.
- `samples/` — Reference configs (`brand-default.json`, `brand-sample-2.json`, `journey-shop-visit.json`, `journey-attendance.json`).

---

## Semantics

### 1. Conditions

Condition tree (max nesting depth **3**):

- `{ "all": [ ... ] }` — logical AND (short-circuiting).
- `{ "any": [ ... ] }` — logical OR (short-circuiting).
- `{ "field": "<key>", "op": "<op>", "value"?: <scalar | scalar[]> }`.

Operators: `eq`, `ne`, `in`, `notIn`, `empty`, `notEmpty`, `gt`, `lt`.

- **Empty values** (`empty` / `notEmpty`):
  - `undefined`, `null`, `""` (empty string), and `[]` (empty array) are **empty**.
  - Whitespace-only strings (e.g. `"   "`) and `false` are **not** empty for `empty`/`notEmpty` conditions.
- **Missing values** (`undefined` or `null`):
  - `empty` → `true`, `notEmpty` → `false`
  - `eq` → `false`, `ne` → `true`
  - `in` → `false`, `notIn` → `true`
  - `gt` → `false`, `lt` → `false`
- **Arrays (multiselect)**:
  - `eq` with scalar `value`: `true` if the array contains an element equal to `value`.
  - `ne` with scalar `value`: `true` if the array does **not** contain `value`.
  - `in` with array `value`: `true` if the field array and `value` share at least one element.
  - `notIn` with array `value`: `true` if they share no elements.
- **Numbers vs numeric strings**:
  - For `eq` / `ne`: booleans compare strictly (`true !== "1"`, `false !== 0`). Otherwise, if both sides parse as finite numbers (excluding `""`, whitespace-only, `null`, `undefined`, `boolean`), they compare numerically (`10` equals `"10"`).
  - For `gt` / `lt`: if both sides parse as finite numbers, compare numerically. Else if both are `YYYY-MM-DD` strings, compare lexicographically. Else `false`.

### 2. Validation Rules

- **Visibility & enablement**: if `visibleIf` evaluates to `false` OR `enabledIf` evaluates to `false`, `validateField` returns `[]` (no errors).
- **Required**: `isRequired = field.required === true || (field.requiredIf && evaluateCondition(field.requiredIf, values))`.
  - Required check treats `undefined`, `null`, `""`, whitespace-only strings (`"   "`), `[]`, and `false` as empty.
  - If `isRequired` and empty: returns `[requiredRule.message.key]` (or `["sdk.validation.required"]` if no explicit `required` rule is in `rules`).
  - If **not** `isRequired` and empty (or whitespace-only string): all other rules are skipped and `[]` is returned.
- **Built-in rules**:
  - `minLength` / `maxLength`: compares `value.length` (raw string length).
  - `min` / `max`: finite numeric comparison (`Number(value)`).
  - `mobileIN`: `^[6-9]\d{9}$`.
  - `email`: `^[^\s@]+@[^\s@]+\.[^\s@]{2,}$` (trimmed).
  - `pincode`: `^[1-9]\d{5}$`.
  - `pan`: `^[A-Za-z]{5}[0-9]{4}[A-Za-z]$`.
  - `aadhaar`: `^[2-9]\d{11}$` AND valid Verhoeff checksum.
  - `ifsc`: `^[A-Z]{4}0[A-Z0-9]{6}$`.
  - `latinOnly`: Latin script + Common + Inherited Unicode scripts, no control characters (`\p{Cc}`).
  - `equalsField`: scalar equality with `values[rule.field]`.
  - `fileCount`: array length within `[min, max]`.
  - `fileSize`: every file object's `sizeBytes` (or `size`) `<= maxBytes`.
  - `fileMime`: every file object's `mimeType` (or `type`) is in `mimeTypes`.
  - `faceRequired`: every capture item's `faceCount` is within `[minFaces ?? 1, maxFaces ?? 1]`.
  - `livenessRequired`: every capture item has `livenessPassed === true`.

### 3. Portable Regex Subset (`pattern` rule & `ocr.pattern`)

Patterns must compile with `new RegExp(pattern)` (no flags) AND `java.util.regex.Pattern.compile(pattern)` identically, and pass `hasNestedQuantifiers(pattern)`:

- **Allowed**: character classes `[...]`, standard escapes (`\d`, `\w`, `\s`, `\n`, etc.), anchors (`^`, `$`), quantifiers (`*`, `+`, `?`, `{m,n}` without nesting), non-capturing/capturing groups `(...)`, `(?:...)`, lookahead `(?=...)`, `(?!...)`.
- **Rejected**: Unicode property escapes (`\p{...}`, `\P{...}`), extended `\u{...}`, named groups `(?<name>...)`, named/numeric backreferences (`\k<...>`, `\1`..`\9`), lookbehind (`(?<=...)`, `(?<!...)`), inline flags (`(?i)`, etc.), nested/stacked quantifiers, and unescaped `[` inside a character class (write `\[` — JS treats `[` in `[...]` as literal while `java.util.regex` starts a nested class).

### 4. Relative Dates & Timezones

- `ctx` supplies `{ now: "<ISO-8601 instant>", timeZone?: "<IANA zone>" }`. Default `timeZone` is `"Asia/Kolkata"`.
- Evaluators **never** read the system clock.
- `dateMin` / `dateMax` accept `YYYY-MM-DD`, `"today"`, or `±Nd` / `±Nm` / `±Ny`:
  - `today` resolves to the calendar date `YYYY-MM-DD` of `now` in `timeZone`.
  - `±Nd` adds/subtracts `N` calendar days.
  - `±Nm` / `±Ny` adds/subtracts `N` months/years, clamping the day to the last day of the target month (e.g. Jan 31 + 1m → Feb 28/29; Feb 29 2024 + 1y → Feb 28 2025).
- `timeNotFutureIfToday`: validates `HH:mm`. If `values[rule.dateField]` equals `today` in `timeZone`, requires `value <= nowHHmm` in `timeZone` (opposite of `timeNotPastIfToday`).
- `timeNotPastIfToday`: validates `HH:mm` (`00:00`–`23:59`). If `values[rule.dateField]` equals `today` in `timeZone`, requires `value >= nowHHmm` in `timeZone`.

### 5. Transforms & Payload Building

Transforms (applied in array order):

- `wrapArray`: `null`/`undefined` → `[]`; array → unchanged; scalar → `[value]`.
- `join { sep }`: joins array with `sep`.
- `split { sep }`: splits string by `sep` (`""` → `[]`).
- `toNumber`: converts numeric string to number.
- `toString`: converts to string (`null`/`undefined` → `""`).
- `trim`, `upper`, `lower`: string transformations.
- `dateFormat { pattern }`: formats ISO date/instant in `timeZone` (or UTC for bare `YYYY-MM-DD`) using tokens `yyyy`, `MM`, `dd`, `HH`, `mm`, `ss`.
- `constant { value }`: replaces with `value`.

`buildPayload(journey, targetId, values, ctx)`:

1. Drops fields whose `visibleIf` evaluates to `false` or whose value is `undefined`.
2. Maps each remaining field's value to `field.payloadKey ?? field.key`.
3. Includes `sensitive` fields (unlike saved drafts/checkpoints).
4. Applies `target.staticFields`.
5. Applies `target.transforms[payloadKey]` if configured.

### 6. Paths & Response Evaluation

- **Dot paths**: `a.b[0].c` — property names `[a-zA-Z_][a-zA-Z0-9_]*` with optional `[n]` array indexers. Returns `undefined`/`null` if missing or out of bounds.
- **`evaluateSuccess(target, httpStatus, body)`**:
  1. If `sessionExpired` matches `httpStatus` (and if `htmlBody: true`, `body` is a string containing `<html`, `<body`, or `<!doctype` case-insensitively), returns `{ ok: false, sessionExpired: true, ... }`.
  2. Checks `httpStatus` against `success.httpStatus` (`"2xx"` or status array).
  3. If `success.jsonPath` is set, compares `readPath(body, success.jsonPath)` against `success.equals` (using scalar equality, e.g. `200` == `"200"`).
  4. Extracts `message`, `reference`, and `nextStep` via `messagePath`, `referencePath`, `nextStepPath`.

### 7. Composite `addressBlock`

When an `addressBlock` field configures `addressConfig.parts` (`line`, `pincode`, `city`, `subDistrict`, `district`, `state`), each part specifies `{ payloadKey, label, required, requiredIf?, rules? }`:

- **Value shape**: `values[field.key]` is an object keyed by part name (e.g. `{ line, pincode, city, subDistrict, district, state, source? }`).
- **Validation**: if the `addressBlock` is visible and enabled, each configured part is validated as a field with its own `required`, `requiredIf`, and `rules`. `validateStep` emits errors keyed `"<fieldKey>.<part>"` (e.g. `"prospect.shopAddress.pincode"`). `validateField` returns the combined failing message keys across all parts.
- **Payload building**: `buildPayload` flattens each present part to `part.payloadKey` (and `value.source` to `addressConfig.sourcePayloadKey` if configured). Hidden `addressBlock` fields are dropped.

### 8. Brand Config (`kind: "brand"`)

- **Palette**: `"graphite-emerald" | "emerald-green" | "petrol-teal" | "custom"`. Preset palettes may specify partial `overrides.{light,dark}`. `"custom"` requires full `colors.{light,dark}` (all 33 semantic roles) and forbids `overrides`.
- **Brand chrome** (owner, 11 Dec 2026): `chrome: { surfaces: "neutral" | "tinted", navigation: "neutral" | "brand" }`, default `neutral`/`neutral`. With `neutral`, the surface, text, border (and, for navigation, `navigation`/`navigationText`) roles come from `palettes.json` `neutral`, so a preset's brand colour stays on controls (primary actions, links, selection, focus) and never fills full backgrounds. Resolution order: preset → neutral replacements per `chrome` → shared status set → `overrides`. Ignored for `custom` palettes. Usage rule: text inside `primarySubtle` areas (selected rows, active tabs) uses `textPrimary`/`textSecondary`, never `textMuted`; no component uses `primary` or `secondary` as a full-screen or full-card background.
- **Typography & Font**: `typography.font` is `{ preset: "inter" | "ibm-plex-sans" | "noto-sans" | "system" }` (default Inter; `system` = Roboto on Android, the platform UI font on the web; owner, 11 Dec 2026) or `{ custom: { family, files: [{ weight: 400|500|600|700, style: "normal"|"italic", url (HTTPS), sha256 (64 hex) }] } }`.
- **Locales**: `locales: { default, enabled }` with BCP-47 tags; `"en"` must always be in `enabled`, and `default` must be in `enabled`.
- **Contrast**: `contrastIssues(brand)` checks WCAG AA (`4.5:1` for text/on-colors/status pairs including `textMuted`; `3.0:1` for `borderStrong` on `surface`), all reported with `severity: "error"`.

---

## Validation Vectors Format (`validation-vectors.json`)

```json
{
  "version": 1,
  "cases": [
    {
      "id": "unique-case-id",
      "kind": "condition | rule | field | step | transform | payload | navigation | success | path | brandResolve | brandContrast",
      "input": { ... },
      "expected": { ... }
    }
  ]
}
```

- `condition`: `input: { condition, values }`, `expected: boolean`
- `rule`: `input: { rule, value, now, timeZone, values? }`, `expected: string[]` (failing message keys, `[]` on pass). **Note for runners**: `rule` vectors run against a synthetic text field `{ key: "v", type: "text", label: { key: "v.l", en: "V" }, required: rule.type === "required", rules: [rule] }` so that optional-empty skipping and `required` behaviour match `validateField` identically in TS and Kotlin.
- `field`: `input: { field, value, now, timeZone, values? }`, `expected: string[]`
- `step`: `input: { step, values, now, timeZone }`, `expected: Record<string, string[]>`
- `transform`: `input: { value, transforms, now?, timeZone? }`, `expected: unknown`
- `payload`: `input: { journey, targetId, values, now?, timeZone? }`, `expected: Record<string, unknown>`
- `navigation`: `input: { step, values }`, `expected: string | null`
- `success`: `input: { target, httpStatus, body }`, `expected: { ok, sessionExpired, message, reference, nextStep }`
- `path`: `input: { obj, path }`, `expected: unknown` (uses `null` in JSON when `undefined` / missing)
- `brandResolve`: `input: { brand, mode, role }`, `expected: string` (resolved hex color)
- `brandContrast`: `input: { brand }`, `expected: { errorCount: number }` (WCAG AA errors excluding `textMuted` warnings)
- `portableRegex`: `input: { pattern }`, `expected: { valid: boolean }` (portable regex subset acceptance)

## Language packs for sample journeys

`i18n/sdk.journeys.hi.json` is the Hindi `sdk.journeys` pack for `journey-shop-visit`, `journey-loan-visit` and `journey-loan-call` (flat `key -> text`, same keys as the English TextRefs). `packages/server-kit/spec/sdk-journeys-hi.spec.ts` fails if an English key has no Hindi value. The BFF seed (`bff/src/modules/sdk/i18n/seed.ts`) builds only the English `sdk.journeys` pack from the samples today; it must also seed this file as `{ namespace: "sdk.journeys", locale: "hi" }`.
