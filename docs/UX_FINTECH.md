# Fintech UI refresh (UX2)

Owner request (20 November 2026): make the portal look and feel like a modern fintech dashboard; inspiration given by the owner: the shadcn UI kit default dashboard (shadcnuikit.com/dashboard/default) and the "Liner" React admin dashboard template. This brief is our own description of that style for our product — we do not copy either template's code, assets or exact layout. It extends the approved [UX brief](UX_REVAMP.md); the standing product rules in the project rules still apply (no prefilled inputs, `SearchSelect`, full numbers on reports, TPIN per money submit, toasts, stepper forms, result dialog).

## Constraints

- Stay on MUI 5 + Emotion with `@rd/ui`; no Tailwind, Radix or shadcn code. `@mui/icons-material` stays the only glyph library.
- New visual values live in a **v2-only token layer** (new `packages/tokens/fintech.json` → `@rd/tokens` + `portal.css` variables + the MUI theme). Do not change `packages/tokens/tokens.json` or `brand.json` (they also generate frozen legacy outputs).
- Charts are small in-house SVG components in `@rd/ui` (sparkline, area, bar, donut); no chart library unless a later task proves the need. Respect bundle budgets.
- Light and dark mode parity; WCAG AA contrast; keyboard and screen-reader support for every new control; reduced-motion respected.

## Look

- **Surfaces:** calm neutral background (cool zinc/slate greys), white (dark: near-black slate) cards with a 1 px border and almost no shadow; brand primary used sparingly for primary actions, active nav and chart accents.
- **Shape and density:** cards use a 14 px radius, tiles 12 px, inputs 10 px, controls 8 px and pills 999 px. The spacing grid uses an 8 px base.
- **Type:** use Inter Variable, 24 px page headings, 16 px section headings, 14 px body text, 13 px small text and 12 px captions. Use tabular numerals for amounts, balances and counts and right-align table amounts.
- **Status:** one soft-pill `StatusBadge` everywhere (success green, pending amber, failed red, reversed slate/violet, info blue) with an icon or dot plus text (never colour alone).
- **Motion:** subtle (150–200 ms fades/slides), skeleton loaders instead of spinners for page sections.

## Foundations (22 Nov)

The v2 token layer tracks the owner’s light and dark palettes. Existing fintech keys keep their names where they already express the same role.

| Design name                                              | CSS custom property                                                                                                    |
| -------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------- |
| Canvas                                                   | `--rd-fx-background`                                                                                                   |
| Surface / surface-2                                      | `--rd-fx-surface` / `--rd-fx-surface-raised`                                                                           |
| Border / border-strong                                   | `--rd-fx-border` / `--rd-fx-border-strong`                                                                             |
| Text / text-secondary / text-tertiary                    | `--rd-fx-foreground` / `--rd-fx-muted` / `--rd-fx-text-tertiary`                                                       |
| Brand / brand-hover / brand-soft / brand-text / on-brand | `--rd-fx-primary` / `--rd-fx-brand-hover` / `--rd-fx-brand-soft` / `--rd-fx-brand-text` / `--rd-fx-primary-foreground` |
| Band / band-border                                       | `--rd-fx-band` / `--rd-fx-band-border`                                                                                 |
| OK / PD / ER / RV, each with fg, bg and border           | `--rd-fx-status-{success,pending,failed,reversed}-{fg,bg,border}`                                                      |
| Chart-1 through chart-5                                  | `--rd-fx-chart-1` through `--rd-fx-chart-5`                                                                            |
| Track / track-2 / scrim                                  | `--rd-fx-track` / `--rd-fx-track-2` / `--rd-fx-scrim`                                                                  |
| Shadow / ring                                            | `--rd-fx-elevation-xs` / `--rd-fx-ring`                                                                                |

The shell loads the Latin WOFF2 subsets of Inter Variable and JetBrains Mono Variable. Inter uses `cv11`, `ss01` and tabular figures. Use `monoSx` for transaction IDs and UTRs.

`@rd/ui` exports `StatusPill` for transaction outcomes (unknown shows Pending), `Amount` for formatted INR, `KpiTile` for surface or band KPIs, `TickMeter` for accessible continuous meters, `fieldWidth` for content-sized max-widths of fields that sit inline in a row (OTP, PIN code, search, IFSC filter), `formColumnSx` for the one shared width of every stacked form column (no per-field caps), and `SummaryCard` for completed steps. `StatusBadge` also supports custom labels for operational states. `ReceiptCard` uses the shared amount and identifier styles.

`TpinDialog` keeps the six-digit BFF and Core contract. It shows six masked boxes, attempts remaining when provided, an optional recovery link and a disabled Sending… button while submitting.

## App frame (shell)

- **Desktop ≥ 1024 px:** the option A top bar (`rudra-design/screens/nav-option-a-top-bar.html`) places the brand on the left, Home, Services, Reports, Statement and entitled Settlement in the centre, and search, notifications, balance and the account menu on the right. Services are grouped by task and filtered by entitlement. Services show muted account-enablement or temporary-unavailability hints, with support guidance for services not enabled. The account menu includes the agent details, profile and security links, theme and sign out.
- **Mobile/tablet:** use the bottom navigation and slide-in drawer. Open command search with the search icon or ⌘K / Ctrl K.

The source of truth is the owner's design handoff `rudra-design/` (HANDOFF.md, tokens.css, screens/). The owner keeps it outside the repository on purpose, so ask the owner for a copy; it is not committed.

## Home (dashboard)

- The dark hero band greets the agent in IST and links to today’s statement and the Services menu. It shows wallet balance and held funds, today’s volume against the seven-day average, today’s transaction count against yesterday, and the success rate with pending and failed counts.
- Service tiles use the Home catalogue and share the shell’s Services menu. On Home, keys 1–9 select the matching available tile and N opens Services.
- Recent transactions can be filtered by status and show IST time, masked customer or account identifiers, copyable IDs, amounts, status and invoices. Notices sit beside the table on desktop, with critical notices repeated above the hero.
- The bottom row shows seven-day volume with today highlighted and service mix by volume. Below 600 px, the hero shows a wallet top-up button and three compact metrics, services use a four-column icon grid, and recent rows stack their details.

## Service pages (credit, recharge, BBPS, DMT, settlement, AePS)

- **Two-pane desktop layout:** the stepper form card on the left (≈ 7/12) and a **context panel** on the right (≈ 5/12): available balance, the service's limits/rules (e.g. settlement limits and daily remaining, DMT sender limits), today's totals for this service and the last 5 transactions with status badges. AePS shows 3 recent transactions to keep the desktop form and footer in view. Mobile: single column, context panel collapses under the form.
- Tabs (form / Today / service-specific) become a segmented control in the page header.
- Result dialog and invoice: receipt-like card (brand header, big amount, status badge, key/value rows with tabular numbers, copyable IDs, Print / Share / Invoice actions).

- **Recharge** uses Number → Amount → Confirm, with masked summaries, prepaid plan browsing, wallet and operator context, and TPIN receipts that update while pending.
- **BBPS** uses Category → Biller → Details → Confirm, with bill fetch and amount selection in Details, masked summaries, wallet and biller context, and TPIN receipts that update while pending.

- **DMT** uses the Sender → Beneficiary → Amount → Confirm flow with masked summaries, quick amounts and a quoted collection total. The context panel shows the wallet and sender limit, plus recent transfers when the report can identify the selected account. Pending transfer status updates in the receipt when the transaction can be tracked.

- **AePS** uses Customer → Fingerprint for each service, with a masked summary, agent authentication validity, a wallet preview for withdrawals and Aadhaar Pay, three recent transactions and receipts that update while pending.
- **Settlement** uses Account → Amount & mode → Review and TPIN, with masked summaries, an available-to-settle shortcut, wallet and limit context, and receipts that update while pending.
- **Load wallet** uses Company account → Deposit → Slip & review, with completed-step summaries, wallet and deposit limits, and request receipts linked to Today for approval status.

## Data tables (Reports, Today, Statement, admin lists)

- Shared table with a **toolbar**: search, status filter chips, service filter, date range (kept per the standing rule), column visibility, density toggle, CSV export; sticky header; zebra-free rows with hover; right-aligned amounts; copy-to-clipboard on IDs (full ID visible in a tooltip); pagination "1–20 of 134" with page size; empty and error states.

## Admin web

- The admin frame uses a sidebar and top bar with shared tokens, tables and badges. Credit review uses two panes with the request on the left and the slip preview and decision on the right.
- KPI tiles on admin and KYC queues keep their coloured left-border status stripes (owner, 18 Dec 2026).

- **Wave 3 services (UX5f):** UPI cash withdrawal, card payments, insurance & LIC, cash collection and network transfers use the same header, stepper with SummaryCards, shared amount field, context panel with wallet "after this" preview, and ServicePaymentReceipt. Their Today lists feed the panel's "Recent today" through the opt-in `activity` prop of `ServicePageLayout`. UPI keeps its QR and countdown screen; card payments keep the hosted-redirect allowlist. No commission or split is shown where the API gives none.

## Review

Visual specs at 1440 px and mobile, light and dark, for every changed screen; the owner approves the screenshots before the refresh is done. Approved screens become the new bar for later screens.

## Implementation notes

- The portal uses `@rd/tokens`'s `fintech` values for the MUI palette and typed `cssVar("fx-…")` references for styles. `portal.css` provides the same variables before React loads. ThemeProvider sets `data-rd-dark` on the root element and supplies variables for standalone apps. The stylesheet also recognizes the shell’s existing `data-rd-theme="dark"` attribute before React starts.
- Use `PageHeader` for page context and slots, `Panel` for sections, and `StatCard` for KPIs. `StatCard` still accepts the existing rupee `amount` prop. Supply visible text when overriding a `StatusBadge` label. Pass `copyText` on individual `KeyValueList` rows to add copy controls.
- `Sparkline` accepts numeric data and `BarChart` accepts labeled numeric values with an optional highlighted bar. Pass a `formatValue` function for units such as INR. The charts expose their values in a screen-reader table, and arrow keys navigate the points.
- `SegmentedTabs` uses controlled selection. Pass matching tab and panel IDs when the tabs switch visible content. `CommandPalette` takes grouped commands with optional search keywords and selection callbacks. The shell controls whether the dialog is open and can register the shortcut through `useCommandShortcut`.
- Run `pnpm gen:tokens` after changing token JSON. It generates the portal entry point and stylesheets, including the fintech declarations from `fintech.json`. The UI spec checks those declarations.

## UI rules

Every screen on web, admin, KYC and the agent app follows these (from the UI audit, owner decisions 11–14 Dec 2026). ESLint enforces rule 2 (raw MUI `Dialog` is banned outside `@rd/ui`).

1. Focus: one tokenized indicator; inputs show border colour, keyboard focus adds outline. No focus box-shadow.
2. Dialogs: use `@rd/ui` `Dialog`. A modal closes only on an explicit user action (button). No outside-click close, no Escape close — for every modal (owner, 11 Dec).
3. Scrim: translucent overlay token only; never opaque.
4. Sensitive entry: Aadhaar, PIN/TPIN, passwords, account numbers masked by default with labelled eye toggle; re-mask on reset.
5. Details: `KeyValueList` for label/value — left-aligned, semibold label, regular value, wrap long IDs. Centre only status icon + headline.
6. Layout: forms use useful width; side pane only when it has content; completed steps as compact summaries; each fee breakdown shown once before authorization; target no scroll at 1440×900 for the active step.
7. Empty states: never blank — title, guidance, next action.
8. Terminal flows: visible New transaction after a final result; keep retry/status for pending.
9. Meters: continuous bar with value text.
10. Tables: date & time first, then decision fields (counterparty, amount, status); technical IDs last (owner, 11 Dec).
11. Page identity: every page has a clear title; profile-like pages lead with the subject.
12. Field errors (owner, 14 Dec): on submit, every missing or invalid field turns red with its own message below it, and the page scrolls to and focuses the first one. No generic "check the information" message when a field is at fault.
