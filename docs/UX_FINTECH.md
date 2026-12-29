# UI guide

The one UI brief for web, admin, KYC and (where it applies) the agent app. It covers the UX revamp (owner, 19 November 2026), the fintech refresh (owner, 20 November 2026; inspired by the shadcn default dashboard and the "Liner" admin template, with no code or assets copied) and the UI review rules (11–14 December 2026). The project rules still apply.

## Constraints

- Stay on MUI 5 + Emotion with `@rd/ui`; no Tailwind, Radix or shadcn code. `@mui/icons-material` stays the only glyph library.
- Visual values live in token files (`packages/tokens/fintech.json` and friends → `@rd/tokens`, `portal.css` variables and the MUI theme).
- Charts are small in-house SVG components in `@rd/ui` (sparkline, area, bar, donut); no chart library unless a later task proves the need. Respect bundle budgets.
- Light and dark mode parity; WCAG AA contrast; keyboard and screen-reader support for every new control; reduced-motion respected.

## Look

- **Surfaces:** calm neutral background (cool zinc/slate greys), white (dark: near-black slate) cards with a 1 px border and almost no shadow; brand primary used sparingly for primary actions, active nav and chart accents.
- **Shape and density:** cards use a 14 px radius, tiles 12 px, inputs 10 px, controls 8 px and pills 999 px. The spacing grid uses an 8 px base.
- **Type:** use Inter Variable, 24 px page headings, 16 px section headings, 14 px body text, 13 px small text and 12 px captions. Use tabular numerals for amounts, balances and counts and right-align table amounts.
- **Status:** one soft-pill `StatusBadge` everywhere (success green, pending amber, failed red, reversed slate/violet, info blue) with an icon or dot plus text (never colour alone).
- **Motion:** subtle (150–200 ms fades/slides), skeleton loaders instead of spinners for page sections.

## Foundations (22 Nov)

Token names for the owner’s light and dark palettes:

| Design name                                    | CSS custom property                                                                            |
| ---------------------------------------------- | ---------------------------------------------------------------------------------------------- |
| Canvas                                         | `--rd-fx-background`                                                                           |
| Surface / surface-2                            | `--rd-fx-surface` / `--rd-fx-surface-raised`                                                   |
| Border / border-strong                         | `--rd-fx-border` / `--rd-fx-border-strong`                                                     |
| Text / text-secondary / text-tertiary          | `--rd-fx-foreground` / `--rd-fx-muted` / `--rd-fx-text-tertiary`                               |
| Brand / brand-soft / brand-text / on-brand     | `--rd-fx-primary` / `--rd-fx-brand-soft` / `--rd-fx-brand-text` / `--rd-fx-primary-foreground` |
| Band / band-border                             | `--rd-fx-band` / `--rd-fx-band-border`                                                         |
| OK / PD / ER / RV, each with fg, bg and border | `--rd-fx-status-{success,pending,failed,reversed}-{fg,bg,border}`                              |
| Chart-1, chart-3                               | `--rd-fx-chart-1` / `--rd-fx-chart-3`                                                          |
| Track / track-2 / scrim                        | `--rd-fx-track` / `--rd-fx-track-2` / `--rd-fx-scrim`                                          |
| Shadow                                         | `--rd-fx-elevation-xs`                                                                         |

The shell loads the Latin WOFF2 subsets of Inter Variable and JetBrains Mono Variable. Inter uses `cv11`, `ss01` and tabular figures. Use `monoSx` for transaction IDs and UTRs.

`@rd/ui` exports `StatusPill` for transaction outcomes (unknown shows Pending), `Amount` for formatted INR, `KpiTile` for surface or band KPIs, `TickMeter` for accessible continuous meters, `fieldWidth` for content-sized max-widths of fields that sit inline in a row (OTP, PIN code, search, IFSC filter), `formColumnSx` for the one shared width of every stacked form column (no per-field caps), and `SummaryCard` for completed steps. `StatusBadge` also supports custom labels for operational states. `ReceiptCard` uses the shared amount and identifier styles.

`TpinDialog` keeps the six-digit BFF and Core contract. It shows six masked boxes, attempts remaining when provided, an optional recovery link and a disabled Sending… button while submitting.

## App frame (shell)

- **Desktop ≥ 1024 px:** the option A top bar (`rudra-design/screens/nav-option-a-top-bar.html`) places the brand on the left, Home, Services, Reports, Statement and entitled Settlement in the centre, and search, notifications, balance and the account menu on the right. Services are grouped by task and filtered by entitlement. Services show muted account-enablement or temporary-unavailability hints, with support guidance for services not enabled. The account menu includes the agent details, profile and security links, theme and sign out.
- **Mobile/tablet:** use the bottom navigation and slide-in drawer. Open command search with the search icon or ⌘K / Ctrl K.

The source of truth is the owner's design handoff `rudra-design/` (HANDOFF.md, tokens.css, screens/). The owner keeps it outside the repository on purpose, so ask the owner for a copy; it is not committed.

## Home (dashboard)

- KPI tiles: wallet balance (masked, with reveal, refresh and held funds), today’s volume and transactions today. Home shows **no** success-rate, pending or failed stats (project rules).
- Service tiles share the shell’s Services menu and can be starred as favourites. Keys 1–9 open a tile and N opens Services. Below 600 px they become a compact grid.
- Critical notices show at the top. Recent transactions (masked customer or account identifiers, status pill) sit beside Notices, with “Open in Reports”.
- Two charts: volume for the last 7 days and service mix.

## Service pages (credit, recharge, BBPS, DMT, settlement, AePS)

- **Two-pane desktop layout:** the stepper form card on the left (≈ 7/12) and a **context panel** on the right (≈ 5/12): available balance, the service's limits/rules (e.g. settlement limits and daily remaining, DMT sender limits), today's totals for this service and the last 5 transactions with status badges. AePS shows 3 recent transactions to keep the desktop form and footer in view. Mobile: single column, context panel collapses under the form.
- Tabs (form / Today / service-specific) are a segmented control in the page header. Each service page keeps a **Today** tab for the current IST day; date ranges are on the one Reports page.
- Multi-step flows use `StepperForm` (horizontal on desktop, “Step 2 of 3” on mobile, per-step validation). Only the current step shows. Independent areas use tabs; lists use tables or compact rows with pagination.
- Every money flow shows success, failure or pending in the shared result dialog (icon, title, amount, reference, short message, actions). Pending updates live inside it. No result banners on the page.
- Names are the same everywhere (tile, menu, title, breadcrumb): “Recharge”, “Bill payments”, “Money transfer”, “AePS”, “Load wallet”, “Settlement”.
- Result dialog and invoice: receipt-like card (brand header, big amount, status badge, key/value rows with tabular numbers, copyable IDs, Print / Share / Invoice actions).

- **Recharge** uses Number → Amount → Confirm, with masked summaries, prepaid plan browsing, wallet and operator context, and TPIN receipts that update while pending.
- **BBPS** uses Category → Biller → Details → Confirm, with bill fetch and amount selection in Details, masked summaries, wallet and biller context, and TPIN receipts that update while pending.

- **DMT** uses the Sender → Beneficiary → Amount → Confirm flow with masked summaries, quick amounts and a quoted collection total. The context panel shows the wallet and sender limit, plus recent transfers when the report can identify the selected account. Pending transfer status updates in the receipt when the transaction can be tracked.

- **AePS** uses Customer → Fingerprint for each service, with a masked summary, agent authentication validity, a wallet preview for withdrawals and Aadhaar Pay, three recent transactions and receipts that update while pending.
- **Settlement** uses Account → Amount & mode → Review and TPIN, with masked summaries, an available-to-settle shortcut, wallet and limit context, and receipts that update while pending.
- **Load wallet** uses Company account → Deposit → Slip & review, with completed-step summaries, wallet and deposit limits, and request receipts linked to Today for approval status.

## Data tables (Reports, Today, Statement, admin lists)

- Shared table with search, service filter, date range, column visibility, density toggle and CSV export; sticky header; zebra-free rows with hover; right-aligned amounts; copy on IDs; “1–20 of 134” pagination with page size; empty and error states.
- Reports list successful rows only, with no status filter. Status filters are for staff lists.
- Every report row has an **Invoice** button that opens the shared receipt dialog (Print and Share on WhatsApp).
- Report columns, where they apply: date and time (IST), counterparty (sender, beneficiary, account, operator or biller), amount, status, mode, fee, then transaction ID and RRN/bank or operator reference. AePS adds bank and customer mobile; credit adds company account, mode and UTR. Numbers are shown in full (owner, 19 November 2026). Aadhaar is never stored or shown.

## Admin web

- The admin frame uses a sidebar and top bar with shared tokens, tables and badges. Credit review uses two panes with the request on the left and the slip preview and decision on the right.
- KPI tiles on admin and KYC queues keep their coloured left-border status stripes (owner, 18 Dec 2026).

- **Wave 3 services (UX5f):** UPI cash withdrawal, card payments, insurance & LIC, cash collection and network transfers use the same header, stepper with SummaryCards, shared amount field, context panel with wallet "after this" preview, and ServicePaymentReceipt. Their Today lists feed the panel's "Recent today" through the opt-in `activity` prop of `ServicePageLayout`. UPI keeps its QR and countdown screen; card payments keep the hosted-redirect allowlist. No commission or split is shown where the API gives none.

## Review

Visual specs at 1440 px and mobile, light and dark, for every changed screen. The owner approves the screenshots; approved screens become the bar for later ones.

## Review questions

From the portal review of 29 December 2026. Walk the whole task, not a single screen, and follow a shared component into the other services.

- **Navigation.** Can users discover every choice and identify the active service after scrolling, direct entry and Back?
- **Controls.** Are touch targets associated with the right item, with distinct primary, secondary and close actions and visible keyboard focus?
- **Progress.** Are the current step and next action predictable during validation, busy states and label wrapping?
- **Layout.** Do card edges, content and actions align without empty panels, doubled gaps or holes when optional content disappears?
- **Amounts.** Can users compare fees, totals and remaining limits quickly, including long figures and empty activity states?
- **Themes.** Do borders, contrast and sticky columns remain clear at rest, on hover and during scrolling in both themes?
- **Guidance.** Are instructions readable as separate topics and identity, status and change actions grouped without repetitive headings?
- **Record identity.** Can users distinguish similar records visually and by accessible name before selecting, paying or removing one?
- **Blocked actions.** Does the unavailable action explain why, when it becomes usable and what the user can do locally?
- **Dependent fields.** Are prerequisites, resets, loading, empty results and service failures clear? Can a late response overwrite a newer choice?
- **Drafts.** Is lost work explained before switching, with a safe way to cancel? Are credentials cleared independently of ordinary fields?
- **Decision context.** Are the recipient, applicable rules and financial consequences visible before commitment on a phone?
- **Diagnostics.** Is essential context immediately visible, expansion obvious and sensitive information protected when copied?
- **Navigation state.** Do equivalent links follow the same route, prompt once and preserve pending work without restoring a discarded screen?
- **Timed tasks.** Do instructions, warnings and recovery reflect actual elapsed time, including after sleep or loss of focus?
- **Honest messages.** Do Copied, Ready and Opened appear only after it really happened? Can a hidden value be worked out from figures shown next to it?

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
13. Dates: one format, `11 Dec 2026, 11:04 am IST` (dates `11 Dec 2026`). Never raw `toLocaleString()` or ISO text.
14. Mobile tables never hide amount, status or the row action; stacked cards under 600 px.
15. One shared pagination bar (rows per page, range, Previous/Next).
16. Fields are sized to their content (width tokens per type: mobile, PIN code, IFSC, amount, search).
17. One contained primary button per view; row actions as text or icon; destructive actions in the error colour and set apart.
18. Different destinations get different labels; no duplicate links to the same page.
19. Validate on blur or submit, clear errors as the user fixes them, show format hints and errors next to the field.
20. Show loading on the tapped control with a verb (“Checking…”); a refresh keeps rows and shows progress.
21. Expiry labels and actions follow the same state (hide a QR at zero).
22. Tabs keep whole words and show a scroll cue at 390 px; check Hindi.
23. Check dark-mode contrast for links, disabled controls and chart marks.
24. Breadcrumbs name the current page; navigation highlights the active section.
25. Enlarged input text goes on the inner `input`, never the outlined root (keeps the label notch right).
26. Pre-select when there is only one option; offer last-used or popular values where data exists.
27. Guard live states (QR, OTP wait, in-flight payment, half-filled stepper) against route, tab and window leave.
28. Modals and transient details do not push history; final results `replace` history.
29. Menus group items with dividers; utility actions (copy, reveal) are icon buttons with a tooltip and `aria-label`.
30. A row action opens what its label says; empty states offer the create action in place.
31. Gating steps (daily authentication, TPIN) are modals over the visible workspace, not page replacements.
