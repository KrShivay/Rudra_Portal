# Back-Office Portals UI/UX Creative Review & Proposal

**Scope:** Admin Web (`admin/web/src/**`), KYC Web (`kyc/web/src/**`), and shared `@rd/ui` / `@rd/tokens` surfaces.  
**Date:** 14 Dec 2026  
**Design baseline:** `rudra-design/` principles, `docs/THEME_PALETTES.md` (Graphite & Emerald default, `neutral` chrome), `docs/UX_REVAMP.md`, `docs/UI_ISSUES.md` ("UI guidelines"), `assets/brand/brand-logo-mark.svg` (concept-2 mark), `assets/posters/`.  
**Visual evidence:** 49 read-only Playwright screenshots at `1440×900` and `1024×768` (light and dark) saved in `~/Documents/ai-work/Rudra/tmp/backoffice-review/`.  
**Legacy reference (read-only):** `~/Documents/gitlabs/EPA_PORTALS/PORTALS/sfrtam` (patterns noted; not a parity target).

---

## 0. Decisions (14 Dec 2026)

- Sidebar: accepted under the owner's rule ("only if the top bar cannot work"): 11 destinations across 5 roles, the top bar truncates at 1024 px and hides 6 pages in a dialog. One shared `BackofficeShell` for admin and KYC (Q1).
- Defaults taken from the review's recommendations: detail drawer for credit requests and complaints (Q2), staff names instead of actor UUIDs (Q3), environment badge in non-production builds only (Q4).
- Back-office colours move to the theme palettes (`docs/THEME_PALETTES.md`) with the theme work; BO batches use tokens only so they follow automatically.

## Executive Summary (Top 10 Findings)

1. **Top navigation breaks at 1024px and hides 6+ pages behind a modal dialog:** In `admin-credit-requests-1024-light.png`, the 5 top-bar items squeeze `AdminBrand` into `"Back of..."` (`admin/web/src/AdminFrame.tsx:353`). Meanwhile, `Configuration` opens a full-screen `Dialog` with a dark scrim (`AdminFrame.tsx:375`, `admin-config-menu-1440-light.png`) instead of a popover menu, and both `Onboarding config` and `Languages` share the same `SettingsOutlined` icon (`AdminFrame.tsx:72,78`).
2. **KYC header lacks brand mark, staff profile menu, and environment context:** `kyc/web/src/Frame.tsx:51-58` renders a generic `<ShieldOutlined /> KYC` label instead of `assets/brand/brand-logo-mark.svg`, has no staff avatar/name/role menu (only a bare `Sign out` pill), and its `Tools` button also opens a modal `Dialog` (`Frame.tsx:123-151`) rather than a dropdown menu.
3. **Old indigo brand & legacy mark still live in back-office deploys:** Both portals render the old `#0E1430` band and `#2742D6` primary (`packages/tokens/fintech.json:38,70`) rather than the `Graphite & Emerald` neutral-chrome tokens in `docs/THEME_PALETTES.md`.
4. **KYC CaseReview buries documents below a full-screen wall of cards:** In `kyc-case-review-1440-light.png`, `CaseReview.tsx:483-534` stacks 7+ full-width `KeyValueList` cards vertically above the `Documents` section, so zero documents or decision controls are visible above the fold at `1440×900`, and `KeyValueList` leaves ~1,000px of empty space on the right of every card.
5. **Agent Detail spreads `KeyValueList` across 1,350px:** In `admin-agent-detail-1440-light.png` (`admin/web/src/agents.tsx:278-480`), labels sit at the far left and values (`No`, `Yes`, `None`) at the far right of a full-width card, forcing 1,200px horizontal eye scans; action buttons (`Reset PIN`, `KYC record`) are pushed below 900px.
6. **Filter toolbars are inconsistent and misalign controls:** `credit-requests.tsx:187-232` uses floating/notched MUI labels, while `support.tsx`, `iibf.tsx`, and `agents.tsx:56-70` use static top labels (`peopleFieldProps`), causing `Search`, `StatusFilters`, and `Compact rows` to sit on different baselines (`admin-support-1440-light.png`). In `admin-bank-accounts-1440-light.png`, `Search` wraps onto a second row below the narrow input. In `kyc-manager-report-1440-light.png`, 4-line helper text under `Mobile or PAN` pushes `Apply filters` down.
7. **Tables clip at 1024×768 and lack operational KPI context:** `admin-credit-requests-1024-light.png` clips `UTR` and hides `Request ID`; `kyc-manager-open-1024-light.png` wraps `View case` + `Reassign` vertically (doubling row height) and clips `Case reference`. Neither `Credit requests`, `Complaints`, nor `Open cases` has a compact KPI summary strip above the table.
8. **Empty/lookup-only pages look unfinished:** `kyc-agent-crm-1440-light.png` (`kyc/web/src/Tools.tsx:87-130`) renders a single 200px input + button in the top-left corner of an empty 1440×900 canvas. `admin-agents-empty-1440-light.png` shows a lone `All statuses` 1-option segmented control when no search has run.
9. **Mixed date input/display formats and raw UUIDs in tables:** Date filters display browser-native `DD/MM/YYYY` (`08/12/2026`) while table cells show `11 Dec 2026, 11:37 am IST`. `Onboarding config` (`admin/web/src/onboarding-config/page.tsx:36-48`, `admin-onboarding-config-1440-light.png`) prints a raw 36-char actor UUID under every timestamp and bypasses `AdminTable` (no search, filter, or pagination).
10. **Dark mode contrast & visual hierarchy:** In `admin-credit-requests-1440-dark.png` and `kyc-case-review-1440-dark.png`, the floating `#121831` indigo band clashes with neutral dark surfaces, `PagePagination` leaves a 1,000px void between `1–34` and `< >`, and `CountCards` on KYC Dashboard (`kyc-manager-dashboard-1440-light.png`) are unclickable plain boxes with no status accent or drill-down.

---

## 1. What Looks Unpolished, and Why

### 1.1 Shared Frame & Chrome (`AdminFrame.tsx`, `Frame.tsx`, `auth.tsx`)

| Area                            | Finding                                                                                                                                                                                                         | Evidence (Screenshot & Code)                                                                                                |
| ------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------- |
| Floating `AppBar`               | Both portals float a `borderRadius: "22px"` dark indigo `#0E1430` bar `8px` from the top (`top: 8`, `mx: "auto"`). Content scrolls visibly through the 8px top gap, and the pill shape wastes horizontal space. | `admin-credit-requests-1440-light.png`, `kyc-manager-dashboard-1440-light.png`; `AdminFrame.tsx:318-331`, `Frame.tsx:62-75` |
| Brand truncation at 1024px      | `AdminBrand` sits inside `flex: 1, minWidth: 0, overflow: hidden`, so at `1024×768` with 5 nav items it truncates `"Back office"` to `"Back of..."`.                                                            | `admin-credit-requests-1024-light.png`; `AdminFrame.tsx:353-355`                                                            |
| Modal `Dialog` used as dropdown | Clicking `Configuration` (Admin) or `Tools` (KYC) opens a full-screen `@rd/ui` `Dialog` with an opaque/dimmed backdrop scrim and a `Close` button instead of a lightweight `Menu` / `Popover`.                  | `admin-config-menu-1440-light.png`; `AdminFrame.tsx:375-396`, `Frame.tsx:123-151`                                           |
| Duplicate nav icons             | `Onboarding config` and `Languages` both use `SettingsOutlined`.                                                                                                                                                | `admin-config-menu-1440-light.png`; `AdminFrame.tsx:72,78`                                                                  |
| Asymmetric top-bar density      | For `admin` role (`Users`, `Bank accounts`, `Downloads`, `Onboarding config`, `Languages`), only `Configuration v` appears in the center of the entire header.                                                  | `admin-users-1440-light.png`; `AdminFrame.tsx:135-136`                                                                      |
| KYC lacks brand & profile menu  | KYC header uses `<ShieldOutlined /> KYC` instead of `brand-logo-mark.svg`, has no `Search ⌘K`, and shows a bare `Sign out` button with no staff name/role menu.                                                 | `kyc-manager-dashboard-1440-light.png`; `Frame.tsx:51-58,116-120`                                                           |
| Bare Login screen               | `AuthCard` (`maxWidth: 464`) floats alone in a `#F5F6F8` / `#0A0C10` viewport with no portal context, environment indicator, or brand panel (unlike the agent portal's `BrandPanel` / `tall` poster treatment). | `admin-login-1440-light.png`, `kyc-login-1440-light.png`; `admin/web/src/auth.tsx:34-54`                                    |

### 1.2 Admin Web Pages (`admin/web/src/**`)

- **Credit requests (`credit-requests.tsx`):**
  - **Screenshots:** `admin-credit-requests-1440-light.png`, `admin-credit-requests-1440-dark.png`, `admin-credit-requests-1024-light.png`, `admin-credit-requests-1024-dark.png`.
  - **Layout & Density:** No KPI summary strip (pending count, pending ₹ total, SLA breaches). At `1024×768`, `Compact rows` wraps onto a second toolbar row by itself, and the 9-column table (`Submitted at`, `Amount`, `Agent`, `State`, `Decision status`, `Mode`, `Deposit date`, `UTR`, `Request ID`) clips `UTR` and hides `Request ID`.
  - **Hierarchy & Affordance:** Clicking a row opens a full-page replacement (`<Box hidden={!!selected}>` at `credit-requests.tsx:151`) rather than a slide-over `DetailDrawer` or routed detail view, losing visual context of the queue. Agent name is styled as an inline link next to masked mobile (`Test Fixture ready ******0002`, `credit-requests.tsx:294-323`).
  - **Date & Pagination:** `From (IST) *` and `To (IST) *` show browser `DD/MM/YYYY` (`08/12/2026`) while rows show `11 Dec 2026, 11:37 am IST`. `PagePagination` (`AdminTable.tsx:316-343`) puts `1–34` on the far left and `< >` on the far right with >1,000px empty gap.

- **Agents list & Agent detail (`agents.tsx`):**
  - **Screenshots:** `admin-agents-empty-1440-light.png`, `admin-agents-search-1440-light.png`, `admin-agents-search-1024-light.png`, `admin-agent-detail-1440-light.png`, `admin-agent-detail-1440-dark.png`.
  - **Empty / initial state (`agents.tsx:138-150`):** Before searching, `StatusFilters` renders a single-option `All statuses` segmented box (`admin-agents-empty-1440-light.png`), which looks broken. The search field uses `peopleFieldProps` (static top label + helper text below), misaligning `Search` and `Compact rows`.
  - **Agent Detail (`agents.tsx:278-480`):** `Access and verification` stretches `KeyValueList` across the full 1,376px container (`admin-agent-detail-1440-light.png`), putting labels on the left edge and values (`Yes`, `No`, `None`) 1,200px away on the right edge. `Entitlements` renders as a raw comma-separated lowercase list (`aeps, bbps, bc, ...`) instead of scannable chips. Operational actions (`Reset PIN`, `Reset TPIN`, `Reset password`, `KYC record`) are pushed below the 900px fold, and destructive/sensitive resets have the same visual weight as routine edits.

- **Complaints / Support (`support.tsx`) & IIBF certificates (`iibf.tsx`):**
  - **Screenshots:** `admin-support-1440-light.png`, `admin-support-1440-dark.png`, `admin-iibf-1440-light.png`.
  - **Toolbar misalignment:** Both use `peopleFieldProps` static top labels (`support.tsx:30`, `iibf.tsx:33`), so `Search`, `StatusFilters`, and `Compact rows` float misaligned against the inputs (`admin-support-1440-light.png`). Empty states inside `AdminTable` are text-only with no icon or illustration.
  - **Detail dialogs (`TicketDialog` at `support.tsx:52-150`, `CertificateDialog` at `iibf.tsx:79-150`):** Stack multiple `Paper` cards inside a modal dialog; `CertificateDialog` requires opening a second modal (`MediaViewerDialog`) to inspect the PDF/image comfortably.

- **Users (`users.tsx`) & Bank accounts (`bank-accounts.tsx`):**
  - **Screenshots:** `admin-users-1440-light.png`, `admin-users-1440-dark.png`, `admin-users-1024-light.png`, `admin-bank-accounts-1440-light.png`, `admin-bank-accounts-1440-dark.png`.
  - **Users (`users.tsx:100-150`):** `Status` cells with temporary passwords stack 2 badges + 2 text lines (`Active` + `Password change required` + `Temporary password expiry` + `23 Nov 2026, 6:19 am IST` + `Expired`), creating uneven 4-line rows. `User ID` UUIDs consume a full column despite rarely being needed in a scan.
  - **Bank accounts (`bank-accounts.tsx:99-145`):** `Add bank account` is placed in `AdminTable` `actions` (right of `Compact rows`) instead of `PageHeader` (inconsistent with `Users` and `Agents`). The search input (`width: min(100%, 320px)`) truncates its placeholder `"Bank name, IFSC, reference or last f..."` and forces the `Search` button to wrap onto a second line (`admin-bank-accounts-1440-light.png`). `Payment modes` is a plain dot-joined string (`NEFT · RTGS · IMPS`), and `Actions` mixes an unlabelled MUI `Switch` with an `Edit` text button.

- **Banners & Notices (`content.tsx`), Service incidents (`incidents.tsx`), Downloads (`downloads.tsx`):**
  - **Screenshots:** `admin-banners-1440-light.png`, `admin-notices-1440-light.png`, `admin-incidents-1440-light.png`, `admin-downloads-1440-light.png`.
  - **Inconsistent primary CTA placement:** `Banners`, `Notices`, and `Downloads` place `New banner` / `New notice` / `Add download` in `PageHeader`; `Incidents` (`incidents.tsx:120-150`) has 10 rows with `—` across 4 columns (`Message`, `Since`, `Until`, `Updated`) when operational, making the table look mostly empty.
  - **Banners/Notices form:** `startsAt` / `endsAt` use `datetime-local` browser inputs with no IST indicator in the picker itself.

- **Onboarding config (`onboarding-config/page.tsx`) & Languages (`i18n/page.tsx`):**
  - **Screenshots:** `admin-onboarding-config-1440-light.png`, `admin-languages-1440-light.png`.
  - **Onboarding config (`onboarding-config/page.tsx:36-110`):** Uses a raw MUI `<Table>` inside `<Panel title="Versions">` instead of `AdminTable`, so it has no search, no status filter (`Published` / `Draft` / `Retired`), no pagination, and no `Compact rows`. `ActorDate` prints raw 36-char UUIDs (`40b14867-341e-414c-a68f-72cdf80ee0dc`) under every `Created` and `Published` timestamp. Inside the editor (`editor.tsx`), `Save draft` sits at the bottom of long field lists (`UI_ISSUES.md` R28).
  - **Languages (`i18n/page.tsx:95-120`):** Also uses a raw `Panel` + `Table` instead of `AdminTable`, and opens `NamespaceCompleteness` below the table rather than in a drawer or split view.

### 1.3 KYC Web Pages (`kyc/web/src/**`)

- **Dashboard (`Worklists.tsx:386-416`) & Officers activity (`Worklists.tsx:298-339`):**
  - **Screenshots:** `kyc-manager-dashboard-1440-light.png`, `kyc-manager-dashboard-1024-light.png`.
  - **CountCards (`Worklists.tsx:341-384`):** 4 plain white `StatCard` boxes (`Pending 0`, `Assigned 8`, `Approved 3`, `Rejected 9`) with no status icon, no semantic accent bar/badge, and no click-through to filtered `Open cases`.
  - **Officers activity table:** Uses `DataTable` with 4 columns (`Officer`, `Assigned`, `Approved`, `Rejected`) stretched across 1,376px; numeric counts are left-aligned instead of right-aligned (`numeric: true`).

- **Open cases (`Worklists.tsx:437-609`) & My queue (`Worklists.tsx:80-296`):**
  - **Screenshots:** `kyc-manager-open-1440-light.png`, `kyc-manager-open-1024-light.png`, `kyc-officer-queue-1440-light.png`.
  - **1024px clipping & wrapping:** In `kyc-manager-open-1024-light.png`, `View case` and `Reassign` wrap vertically inside `Action` (doubling row height), and `Case reference` is clipped (`kr_7cbcbd90-5bc`).
  - **Toolbar clutter:** `My queue` (`kyc-officer-queue-1440-light.png`) has 2 inputs with 2-line helper text + checkbox + `Search`, pushing `Clear filters` onto a second row alone on the left. `Open cases` has `Sort` + `Officer` + `Clear filters` but no mobile/reference search.
  - **Table header & pagination:** `DataTable` (`kyc/web/src/tables.tsx:103-160`) is a duplicate of `AdminTable` without `Compact rows` or `numeric` column alignment; `CursorNav` uses a different pagination layout than `AdminTable`'s `PagePagination`.

- **Reports (`Reports.tsx`):**
  - **Screenshots:** `kyc-manager-report-1440-light.png`, `kyc-officer-report-1440-light.png`.
  - **Toolbar height:** 4 filter controls + 4-line wrapped helper text under `Mobile or PAN` + full-width explanation text + `Apply filters` / `Export CSV` buttons consume ~200px before the table even starts (`kyc-manager-report-1440-light.png`).

- **CaseReview (`CaseReview.tsx` & `DocumentViewer.tsx`):**
  - **Screenshots:** `kyc-case-review-1440-light.png`, `kyc-case-review-1440-dark.png`, `kyc-case-review-1024-light.png`.
  - **Critical workflow bottleneck:** `CaseReview.tsx:483-534` renders `Case metadata`, `Captured at`, `Personal`, `Address`, `Business`, `PAN`, `Aadhaar`, and `Bank` as 7+ stacked full-width cards _above_ `Documents`. On `1440×900`, the reviewer sees **zero documents and zero decision controls** without scrolling 1,200+ px.
  - **Dead horizontal space:** Inside every `KeyValueList` card, labels (`~100px`) and values (`~200px`) sit on the left, leaving ~1,000px of blank card background on the right.
  - **Inline document preview:** Even when opened (`CaseReview.tsx:565-572`), the document viewer is embedded inside a single document's row card (`1.5fr / 1fr`) rather than in a persistent side-by-side split pane alongside the extracted fields and checklist.

- **Tools (`Tools.tsx`, `ProfileEdit.tsx`):**
  - **Screenshots:** `kyc-agent-crm-1440-light.png`, `kyc-agent-profile-1440-light.png`, `kyc-doc-verification-1440-light.png`.
  - **Empty canvas:** `Agent CRM`, `Agent profile edit`, and `Document verification` each render a lone 200px input + `Search` / `Open review` button in the top-left of an empty page (`kyc-agent-crm-1440-light.png`), with no lookup card, instructions, or empty-state visual.

---

## 2. Navigation Decision: Top Bar vs Sidebar

### 2.1 Current Information Architecture

**Admin Web (`admin/web/src/AdminFrame.tsx:48-151`) — 11 destinations across 5 roles:**

| Group         | Destination       | Path                 | `admin` | `manager` | `officer` | `support` |
| ------------- | ----------------- | -------------------- | :-----: | :-------: | :-------: | :-------: |
| Overview      | Credit requests   | `/credit/requests`   |    —    |     ✓     |     ✓     |     ✓     |
| Overview      | Agents            | `/agents`            |    —    |     ✓     |     ✓     |     ✓     |
| Overview      | Complaints        | `/support`           |    —    |     ✓     |     ✓     |     ✓     |
| Overview      | IIBF certificates | `/iibf`              |    —    |     ✓     |     ✓     |     —     |
| Configuration | Bank accounts     | `/credit/accounts`   |    ✓    |     —     |     —     |     —     |
| Configuration | Banners           | `/banners`           |    —    |     ✓     |     —     |     —     |
| Configuration | Notices           | `/notices`           |    —    |     ✓     |     —     |     —     |
| Configuration | Service incidents | `/incidents`         |    —    |     ✓     |     —     |     ✓     |
| Configuration | Downloads         | `/downloads`         |    ✓    |     ✓     |     —     |     —     |
| Configuration | Onboarding config | `/onboarding-config` |    ✓    |  ✓ (RO)   |     —     |     —     |
| Configuration | Languages         | `/i18n`              |    ✓    |  ✓ (RO)   |     —     |     —     |

_(Plus `Search ⌘K` command palette with 2 record lookups for non-admin roles, Theme toggle, and Staff menu.)_

**KYC Web (`kyc/web/src/App.tsx:86-107`) — 5–7 destinations across 2 roles:**

| Group         | Destination           | Path                                 | `kyc_officer` | `kyc_manager` |
| ------------- | --------------------- | ------------------------------------ | :-----------: | :-----------: |
| Worklist      | My queue              | `/officer/queue`                     |       ✓       |       —       |
| Worklist      | Dashboard             | `/manager/dashboard`                 |       —       |       ✓       |
| Worklist      | Open cases            | `/manager/open`                      |       —       |       ✓       |
| Reporting     | My report / Report    | `/officer/report`, `/manager/report` |       ✓       |       ✓       |
| Reporting     | Officers activity     | `/manager/officers`                  |       —       |       ✓       |
| Tools (grant) | Agent CRM             | `/agent-crm`                         |     grant     |     grant     |
| Tools (grant) | Agent profile edit    | `/agent-profile`                     |     grant     |     grant     |
| Tools (grant) | Document verification | `/document-verification`             |     grant     |     grant     |

### 2.2 Decision: **Introduce a Collapsible Left Sidebar (`BackofficeShell`)**

**Can the current top-level navigation be made good without a sidebar?**  
**No — not for Admin Web, and keeping both back-office portals on one shared shell is cleaner.** Here is why:

1. **Destination count & role variance:** Admin `manager` has **9 destinations** (`4 Overview + 5 Configuration`); `admin` has **5 destinations** (all in `Configuration`). In a top bar, `manager` already truncates `"Back office"` to `"Back of..."` at `1024×768` (`admin-credit-requests-1024-light.png`) even after hiding 6 items inside `Configuration`. Meanwhile, `admin` sees only a single `Configuration v` pill in the center of an empty header (`admin-users-1440-light.png`).
2. **Hidden Configuration items:** Burying 6 frequently used operational/config destinations (`Users`, `Bank accounts`, `Banners`, `Notices`, `Service incidents`, `Downloads`, `Onboarding config`, `Languages`) inside a dropdown forces extra clicks and breaks active-route visibility.
3. **Wide operational tables & split-pane CaseReview:** Replacing the `64px + 8px` floating top bar with a `240px` collapsible left sidebar (and a slim `52px` utility top bar) frees vertical space for sticky-header tables and lets `CaseReview` auto-collapse the sidebar to a `64px` icon rail so the document viewer + checklist get maximum horizontal width.
4. **Already partially built:** `AdminFrame` (`477-498`) and `Frame` (`167-182`) already implement grouped sidebar drawers below `1024px`. Promoting that grouped nav to desktop unifies mobile, tablet, and desktop IA.

_(Note: Unlike the Agent Portal—which is a consumer-like transaction launcher with Home + Services grid + Reports—back-office portals are persistent multi-module workbenches where staff switch between queues, entity lookups, and configuration all day.)_

### 2.3 Proposed Sidebar Specification

- **Width & States:**
  - **Expanded (default `≥1280px`):** `240px` fixed left rail (`var(--rd-p-surface)` with `1px solid var(--rd-p-border)` right divider, or `var(--rd-p-navigation)` when tenant `chrome.navigation === "brand"`).
  - **Collapsed icon rail (default at `1024–1279px` and auto-collapsed on `/cases/:caseId`):** `64px` wide with tooltips on hover/focus and a `ChevronLeft` / `MenuOpen` toggle button at the bottom or top of the rail.
  - **Mobile/Tablet (`<1024px`):** Slide-over `Drawer` (`280px`) triggered from the `52px` top bar hamburger button.
- **Chrome placement:**
  - **Top of sidebar:** `assets/brand/brand-logo-mark.svg` (`32×32`) + portal name (`Back office` / `KYC`) + compact **Environment badge** (`LOCAL` / `STAGING` / hidden in prod, using `var(--rd-fx-status-info-*)`).
  - **Top utility bar (`52px` height, full width of main pane):** Page breadcrumb/context on the left; `Search ⌘K` pill, `ThemeModeSwitch` (`Light / Dark / System`), and **Staff profile chip** (`Avatar` + name + role, opening a `Menu` with profile summary and `Sign out`) on the right. This fixes KYC's missing profile menu and Admin's crowded header simultaneously.
- **Groups, Order & Icons (`@mui/icons-material` only):**
  - **Admin Web:**
    - _Operations:_ `Credit requests` (`AssignmentOutlined`), `Agents` (`GroupsOutlined`), `Complaints` (`SupportAgentOutlined`), `IIBF certificates` (`VerifiedOutlined`).
    - _Configuration:_ `Users` (`ManageAccountsOutlined`), `Bank accounts` (`AccountBalanceOutlined`), `Banners` (`CampaignOutlined`), `Notices` (`NotificationsOutlined`), `Service incidents` (`ReportProblemOutlined`), `Downloads` (`DownloadOutlined`).
    - _Platform:_ `Onboarding config` (`TuneOutlined`), `Languages` (`TranslateOutlined`). _(Fixes duplicate `SettingsOutlined` icons.)_
  - **KYC Web:**
    - _Worklists:_ `Dashboard` (`DashboardOutlined`), `My queue` (`InboxOutlined`), `Open cases` (`FolderOpenOutlined`).
    - _Reporting:_ `Report` / `My report` (`AssessmentOutlined`), `Officers activity` (`BadgeOutlined`).
    - _Tools:_ `Agent CRM` (`PersonSearchOutlined`), `Agent profile edit` (`EditNoteOutlined`), `Document verification` (`FactCheckOutlined`).

---

## 3. Creative Direction (Calm, High-Trust Back-Office)

Grounded in `docs/THEME_PALETTES.md` (**Graphite & Emerald** default, `chrome.surfaces: "neutral"`, `chrome.navigation: "neutral"`):

- **Colour discipline:** ~60% neutral canvas (`var(--rd-p-background)`), ~25% crisp card surfaces (`var(--rd-p-surface)`) with `1px solid var(--rd-p-border)` and minimal elevation, ~10% emerald primary (`var(--rd-p-primary)`) reserved strictly for primary CTAs, active nav indicator, and focus rings, ~5% status/accent highlights. **No new hex values** — every style uses `var(--rd-*)` tokens.
- **Page Header Pattern:** `BackofficePageHeader` with optional breadcrumb (`Agents › Test Fixture ready`), `h1` (`var(--rd-fx-type-page-title)`), concise 1-line subtitle, and **at most one** contained primary CTA on the right (plus secondary outlined actions).
- **KPI / Summary Strip:** 3–4 compact `StatCard` tiles (`minHeight: 88px`) above key worklists (`Credit requests`, `Complaints`, `KYC Dashboard`, `My queue`) with a subtle left/top status accent icon, tabular numerals (`font-variant-numeric: tabular-nums`), and **clickable filter behavior** (clicking `Pending` filters the table below to `Pending`).
- **Unified Filter Bar (`FilterBar`):** Single-row (wrapping cleanly) inside the table card header:
  - Consistent **outlined input with floating/notched label** (retire `peopleFieldProps` static labels on toolbars), `size="small"` (`36px` height) matching `StatusFilters` segmented control and `Compact rows` toggle on the exact same baseline.
  - Date range uses a clear IST label + `DateRangeChips` (`Today`, `7d`, `30d`, `Custom`) so staff don't have to parse raw `DD/MM/YYYY` pickers for common windows.
- **Data-Table Style:**
  - `36px` sticky header (`var(--rd-p-surface-subtle)`), `44px` standard / `36px` compact rows, `1px solid var(--rd-p-border)` hairlines.
  - **Column order (`UI_ISSUES.md` #10):** Date & time (IST) first → decision fields (counterparty, right-aligned tabular `Amount`, `StatusBadge`) → technical IDs (`UTR`, `Request ID`, `Case reference`) last with `CopyButton` and `monoSx`.
  - **Row actions:** Primary row click opens the detail view; explicit row actions (`View`, `Edit`, `Reassign`) use compact text/icon buttons on one line (`white-space: nowrap`), never wrapping onto two lines at `1024px`.
  - **Pagination:** Unified `PaginationBar` (`Rows 20 ▾` + `1–20 of 80` + `< >`) right-aligned or balanced cleanly without a 1,000px gap.
- **Detail Drawer vs Page:**
  - **Quick-review list items** (`Credit requests`, `Complaints`, `IIBF certificates`, `Onboarding diff`) → `DetailDrawer` (`560px–680px` right slide-over) so staff keep their filtered queue position and can step `Prev / Next` through rows.
  - **Deep entity/case workflows** (`AgentDetail`, `KYC CaseReview`) → dedicated route (`/agents/:id`, `/cases/:caseId`) with a 2-column responsive grid (`minmax(0, 1fr)` + `360px–420px` sticky summary/action rail on `AgentDetail`; 50/50 split on `CaseReview`).
- **KYC CaseReview Split Workspace:**
  - Auto-collapses the sidebar to `64px` icon rail.
  - **Left pane (sticky `100dvh - 80px`):** `DocumentViewer` with document selector tabs/pills (`PAN card`, `Aadhaar front`, `Aadhaar back`, `Bank proof`, `Shop photo`, `Selfie`) + zoom/rotate/expand controls + viewed indicator (`Opened by you`).
  - **Right pane (scrollable):** Compact 2-column `KeyValueList` facts (accordion sections, defaulting open for the active document's matching section e.g. `PAN` when viewing `PAN card`) + per-document `Approve / Reject` segmented decision + overall `Remark` and sticky `Approve case` / `Reject case` footer bar.
- **Empty-State Illustrations:** Reuse `assets/brand/brand-logo-mark.svg` (monochrome muted watermark at 12% opacity inside a `var(--rd-p-surface-subtle)` circle) paired with `EmptyState` title, 1-line guidance, and an in-place action button (`Clear filters`, `Refresh queue`, or `Create ...`). On `Agent CRM` / `Tools`, frame the lookup inside a centered `maxWidth: 640px` card with guidance and quick format examples.

### 3.1 Wireframes

**1. Admin List Page (`Credit requests` with Sidebar + KPI Strip + FilterBar + DetailDrawer trigger)**

```text
+----------------------------------------------------------------------------------+
| [≡]  Credit requests                                  [Search ⌘K] [◐] [FM ▾]    |
+----------+-----------------------------------------------------------------------+
| [Logo]   |  Credit requests                                                      |
| Back     |  Review agent deposit requests and reconcile UTRs.                    |
| office   |                                                                       |
| [LOCAL]  |  +----------------+ +----------------+ +----------------+ +---------+ |
|----------|  | Pending     12 | | Pending ₹  4.8L| | Approved 7d 84 | | Rejected| |
| OPERATIONS  +----------------+ +----------------+ +----------------+ +---------+ |
| > Credit |                                                                       |
|   Agents |  +------------------------------------------------------------------+ |
|   Compl. |  | [Agent / mobile...] [7d ▾] [All | Pending | Approved | Failed]   | |
|   IIBF   |  |                                                  [Compact rows]  | |
|----------|  |------------------------------------------------------------------| |
| CONFIG   |  | Submitted (IST)   | Amount   | Agent      | State    | Mode | ID | |
|   Users  |  | 11 Dec, 11:37 am  | ₹1,234.00| Ravi (0002)| Approved | NEFT |1ef…| |
|   Banks  |  | 11 Dec, 11:36 am  | ₹1,234.00| Ravi (0002)| Pending  | NEFT |bf2…| |
|   Banners|  |------------------------------------------------------------------| |
|   ...    |  |                              Rows [20 ▾]   1–20 of 34   [<] [>]  | |
+----------+--+--------------------------------------------------------------------+
```

**2. Admin Detail Page (`AgentDetail` — 2-column identity + structured facts + action rail)**

```text
+----------+-----------------------------------------------------------------------+
| [Rail    |  ← Agents / Ravi Fictional                                            |
|  64px    |  Ravi Fictional  [● Active]   Agent ID: c22e5c17… [❐]   9999000002    |
|  or      |                                                                       |
|  240px]  |  +----------------------------------------+ +-------------------------+ |
|          |  | Access & Verification (2-col grid)     | | Quick Actions           | |
|          |  | PIN set: Yes      PIN locked: No       | | [Edit entitlements]     | |
|          |  | TPIN set: Yes     TPIN locked: No      | | [Edit proofs]           | |
|          |  | Cooldown: None    PAN: Yes   DOB: Yes  | | [Clear cooldown]        | |
|          |  |----------------------------------------| |-------------------------| |
|          |  | Entitlements                           | | Security Resets         | |
|          |  | [aeps] [bbps] [bc] [cms] [recharge] …  | | [Reset PIN]             | |
|          |  +----------------------------------------+ | [Reset TPIN]            | |
|          |  | KYC Record & App Device                | | [Reset password]        | |
|          |  | Device: Bound / None                   | +-------------------------+ |
+----------+--+--------------------------------------------------------------------+
```

**3. KYC Case Review (`CaseReview` — auto-collapsed 64px rail + 50/50 split workspace)**

```text
+----+-----------------------------------------------------------------------------+
| [] | ← Open cases  |  Case kr_7cbcbd90  [● Assigned]  9999193951   [Reassign]   |
+----+------------------------------------+----------------------------------------+
| 📊 | [PAN card ✓] [Aadhaar F] [Aadhaar B]|  Extracted Facts (PAN section open)    |
| 📥 | [Bank proof] [Shop photo] [Selfie] |  Name on PAN: Ravi Fictional           |
| 📂 | +--------------------------------+ |  PAN: ABCDE1234F                       |
| 📄 | |                                | |  ▸ Personal   ▸ Address   ▸ Bank       |
| 👥 | |   DocumentViewer               | |----------------------------------------|
|----| |   (Image / PDF + Zoom/Rotate)  | |  Document Decision: PAN card           |
| 🔍 | |                                | |  [✓ Approve doc]  [✕ Reject doc]       |
| ✏️ | |                                | |----------------------------------------|
| ✅ | +--------------------------------+ |  Overall Remark: [__________________]  |
|    | Viewed by you · 1 of 6 reviewed    |  [Reject case]        [Approve case]   |
+----+------------------------------------+----------------------------------------+
```

---

## 4. Shared Components (`packages/ui` vs Per-App)

| Component                | Target Location                             | Purpose & Key Props                                                                                                                                                                                                             |
| ------------------------ | ------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `BackofficeShell`        | `packages/ui/src/BackofficeShell.tsx`       | Collapsible sidebar (`240px` / `64px` rail / mobile drawer), `52px` utility bar (`Search ⌘K`, `ThemeModeSwitch`, staff profile menu), `assets/brand/brand-logo-mark.svg`, optional environment badge.                           |
| `PageHeader` (upgrade)   | `packages/ui/src/home.tsx`                  | Add `breadcrumbs` styling, `status` badge slot next to `h1`, and consistent action alignment across Admin and KYC.                                                                                                              |
| `FilterBar`              | `packages/ui/src/FilterBar.tsx`             | Standardized toolbar container (`36px` aligned controls, outlined floating labels, `StatusFilters` segmented group, `DateRangePreset` chips, `Clear filters` button).                                                           |
| `DataTable` (upgrade)    | `packages/ui/src/DataTable.tsx`             | Unify `admin/web/src/AdminTable.tsx` and `kyc/web/src/tables.tsx` into one `@rd/ui` component: sticky header, `Compact rows` toggle, `numeric` right-alignment, `SortLabel`, `mobileCards`, and unified `PaginationBar` footer. |
| `DetailDrawer`           | `packages/ui/src/DetailDrawer.tsx`          | Slide-over right drawer (`560px`/`680px`) with header title + status badge + Prev/Next steppers + sticky action footer; keeps list scroll & filters intact.                                                                     |
| `KeyValueList` (upgrade) | `packages/ui/src/KeyValueList.tsx`          | Add `layout="inline" \| "grid"` (`grid` = 2-column compact pairs on desktop, eliminating the 1,200px label-to-value gap).                                                                                                       |
| `StatCard` (upgrade)     | `packages/ui/src/home.tsx`                  | Add `tone` (`success \| pending \| failed \| info \| neutral`) accent strip and `onClick` / `to` interactive filter state for clickable KPI strips.                                                                             |
| `EmptyState` (upgrade)   | `packages/ui/src/home.tsx`                  | Add optional brand watermark icon/illustration slot using `brand-logo-mark.svg` in muted neutral token.                                                                                                                         |
| `CaseReviewWorkspace`    | `kyc/web/src/CaseReview.tsx` (app-specific) | 2-pane split layout, document tab bar, `DocumentViewer` with rotate/zoom, and sticky decision footer.                                                                                                                           |

---

## 5. Fix Batches (Sized for 1 Agent Each)

1. **Batch BO-1 — Tokens & `@rd/ui` Shell/Table Foundations** (1 agent)
   - _Scope:_ Align `BackofficeShell`, `FilterBar`, `DataTable` (merging `AdminTable` + `kyc/tables.tsx`), `DetailDrawer`, `KeyValueList` (`grid` layout), and `StatCard` (`tone` + clickable) in `packages/ui`. Ensure zero hardcoded hex (use `var(--rd-*)` from `docs/THEME_PALETTES.md`).
   - _Acceptance:_ Unit specs for `BackofficeShell` (expand/collapse, mobile drawer, keyboard focus), `DetailDrawer` (guarded close), `KeyValueList` grid; `pnpm --filter @rd/ui test` & `pnpm verify:v2` pass.

2. **Batch BO-2 — Admin Shell & Core Queues (`AdminFrame`, `CreditRequests`, `Support`, `IIBF`)** (1 agent)
   - _Scope:_ Migrate `AdminFrame.tsx` to `BackofficeShell` (retire modal `Configuration` dialog and floating `AppBar`, fix `Onboarding config` / `Languages` icons, update `AdminBrand` to concept-2 mark + env badge). Upgrade `CreditRequests` with clickable KPI strip + `DetailDrawer`, and standardize `Support` / `IIBF` toolbars on `FilterBar`.
   - _Acceptance:_ Playwright visual snapshots at `1440×900` and `1024×768` (light + dark) show zero header brand truncation, aligned toolbars, and no clipped `UTR` at `1024px`; axe/a11y check passes.

3. **Batch BO-3 — Admin Entities & Config (`Agents`, `Users`, `BankAccounts`, `Content`, `Incidents`, `Downloads`, `OnboardingConfig`, `Languages`)** (1 agent)
   - _Scope:_ Redesign `AgentDetail` into 2-column identity/facts + sticky action rail (chips for entitlements, separated destructive resets); move `Add bank account` to `PageHeader` and fix search wrap; compact `Users` status cells; migrate `OnboardingConfig` and `Languages` onto shared `DataTable` and replace raw actor UUIDs with staff name/email or truncated copyable ID.
   - _Acceptance:_ Visual snapshots at `1440×900` and `1024×768` (light + dark); `AgentDetail` key actions visible above the fold at `1440×900`.

4. **Batch BO-4 — KYC Shell, Worklists & Tools (`Frame`, `Worklists`, `Reports`, `Tools`)** (1 agent)
   - _Scope:_ Migrate `kyc/web/src/Frame.tsx` to `BackofficeShell` (concept-2 mark, staff profile menu, real `Tools` group). Upgrade `Dashboard` `CountCards` to clickable status-toned `StatCard`s, right-align `Officers activity` numbers, tighten `Reports` & `My queue` `FilterBar` (concise inline hint, no wrapping `Clear filters`), and frame `Tools` (`Agent CRM`, `Profile edit`, `Document verification`) in a centered lookup card with empty-state guidance.
   - _Acceptance:_ `1024×768` `Open cases` keeps `View case` and `Reassign` on one line without clipping `Case reference`; `Reports` filter bar fits within `120px` height.

5. **Batch BO-5 — KYC `CaseReview` Split Workspace & `DocumentViewer` Polish** (1 agent)
   - _Scope:_ Auto-collapse sidebar to `64px` rail on `/cases/:caseId`; implement 50/50 split workspace (sticky `DocumentViewer` with document selector pills + zoom/rotate on left; accordion `KeyValueList` facts + per-doc decision + sticky overall decision bar on right).
   - _Acceptance:_ At `1440×900`, the first document preview, its matching extracted-data section, and the Approve/Reject controls are all visible above the fold without scrolling; keyboard navigation between document tabs works.

---

## 6. Owner Questions (Product & Design Decisions)

1. **Unified `BackofficeShell` for both Admin and KYC?**  
   _Recommendation:_ **Yes.** Using one `BackofficeShell` (collapsible sidebar + `52px` utility bar) across both portals fixes Admin's 1024px truncation and gives KYC the missing brand mark, staff profile menu, and auto-collapsed rail for `CaseReview`.
2. **Slide-over `DetailDrawer` vs full-page navigation for `Credit requests` and `Complaints`?**  
   _Recommendation:_ **`DetailDrawer` (`640px`)** for `Credit requests`, `Complaints`, and `IIBF certificates` (with `Prev / Next` row stepping), keeping `AgentDetail` and `KYC CaseReview` as full routed pages.
3. **Actor UUIDs in `Onboarding config` (`40b14867-...`):**  
   _Recommendation:_ Resolve staff `name` / `email` in the admin-api response (or display `"Staff · 40b14867"` with tooltip) rather than printing a raw 36-char UUID on every row.
4. **Environment badge in the back-office sidebar:**  
   _Recommendation:_ Show a subtle `LOCAL` / `STAGING` pill next to the portal title in non-production configs (`devTools: true` or env label), hidden in production.
