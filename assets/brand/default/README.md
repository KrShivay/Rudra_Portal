# Default Brand Marks (`Graphite & Emerald`)

Brand-neutral default identity for the white-label agent banking portal and Android app before a tenant uploads their own logo. Built strictly from the `Graphite & Emerald` palette in `packages/tokens/palettes.json`.

## Concepts

1. **`concept-1` — Counter & Flow**: A geometric shop awning/canopy above two interlocking counter flow bars, representing a neighborhood shop acting as a two-way banking counter.
2. **`concept-2` — Rupee Check (Recommended)**: A stylized ₹ (Rupee) whose diagonal stroke sweeps upward into a crisp verification checkmark, representing instant, confirmed Indian fintech transactions and settlements.
3. **`concept-3` — Interlocking A-Portal**: An architectural folded "A" forming an open doorway and threshold step, symbolizing the Agent banking access point.

## Why `concept-2` Is Recommended

- **Instant domain clarity**: Combines the Indian Rupee symbol with a confirmation check—no generic wallet/shield clichés.
- **24 px legibility**: Open silhouette and bold stroke weight remain sharp from `24 px` top-bar icons up to `512 px` splash screens.
- **White-label friendly**: Non-alphabetic mark avoids colliding with any tenant's own brand name or initials.
- **Adaptive-icon ready**: Fits cleanly inside the central `66×66` safe zone (`21..87` in the `108×108` viewBox).

## Files per Concept (`concept-1/`, `concept-2/`, `concept-3/`)

- `mark.svg` — Primary full-colour mark (`108×108` viewBox, `66×66` safe zone) for light surfaces (`#FFFFFF`, `#F4F5F4`).
- `mark-on-dark.svg` — Brightened emerald gradient (`#10B981` → `#6EE7B7`) for dark surfaces (`#18181B`, `#09090B`).
- `mark-mono.svg` — Single-colour vector using `currentColor` for tinting, badges, and receipts.
- `lockup-horizontal.svg` — `280×80` horizontal lockup pairing the mark with the `"Agent"` wordmark (`#18181B`).
- `mark-512.png`, `mark-192.png`, `mark-48.png` — Transparent PNG exports rendered from `mark.svg`.

## Android Adaptive Icon (`android/`)

Generated from the recommended `concept-2` mark:

- `android/ic_launcher_foreground.xml` — `108dp` VectorDrawable with `<aapt:attr>` linear gradients inside the `66dp` safe zone.
- `android/ic_launcher_background.xml` — `108dp` VectorDrawable with `#FFFFFF` → `#ECFDF5` subtle surface gradient.

## Usage Guidelines

- **Splash screen**: `concept-2/mark.svg` (or `mark-512.png`) centered on `#FFFFFF` / `#F4F5F4`, or `mark-on-dark.svg` on `#18181B`.
- **Sign-in / onboarding**: `concept-2/lockup-horizontal.svg` above the login card or beside the `tall` starter poster.
- **Top bar / navigation**: `concept-2/mark.svg` (light) or `concept-2/mark-on-dark.svg` (dark navigation `#18181B`) at `28–36 px`.
- **Android launcher**: Pair `android/ic_launcher_foreground.xml` and `android/ic_launcher_background.xml` in `mipmap-anydpi-v26/ic_launcher.xml`.

**Chosen (owner, 14 Dec 2026): concept-2.** Applied to the web default mark (`assets/brand/brand-logo-mark.svg`, on a primary-subtle tile) and the agent app launcher icon. The Android kit mark (`rd_kit_mark`) and onboarding SDK follow in P10 batch RC.
