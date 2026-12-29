# Sales: how it behaves

What the Sales server, app and web do today, by topic, with the rules the next change must keep. The owner's requirements and the data design are in [SALES.md](SALES.md); open work is in the project plan.

## Where the code lives

- `bff/src/modules/sales` owns employee sign-in, leads, attendance, trail, visits, overdue records, daily activity and running reports. `admin/api` owns employees, hierarchy, tail mapping, imports, dropdown lists, report setup and settings.
- One Rudra database, schema `sales`. Migrations live only in `bff/drizzle` and are mirrored in `admin/api/src/platform/db-schema.ts`. Employees are not back-office users: own tables, sessions and roles (roles screen, portal `sales`).
- Two surfaces share the handlers: `/sales/{domain}/v1` (Sales web: cookie and CSRF) and `/field/{domain}/v1` (app: bearer token and device key). Admin routes are `/admin/{employees,hierarchy,lead-settings,overdue,report-config}/v1`.
- Core owns the KYC application, the agent and money. The link is by ID only. Overdue loans belong to Rudra for now.
- Android: `:sales:app` with `:location`, `:camera`, `:forms` and `:onboarding`. Sales web: `sales/web`.
- **One visibility rule** (`visibleEmployeePredicate`) covers every list, detail, photo, export and report. Test it on every new route; a missing check here is the main security risk.

## Employees, hierarchy and import

- When the top person leaves, the new owner takes over the top position. Everyone else is below the top person, so there is no other way to replace them.
- Mobile numbers are masked in lists and history. Search finds a mobile only by the whole number.
- Import errors name the row, column and code, never the value. Unknown headers are reported by position, because a file without a header would put a person's details there.
- Blank rows are skipped and row numbers match the file. A 2,000-row file previews and commits in a few seconds.
- The import screen commits only the exact file that was previewed. A lost reply is shown as unknown, never as failed.
- The role list needs `admin.roles.manage` and the levels need `admin.hierarchy.read`, so an employee manager needs both to fill in the form.

## Employee sign-in

- `/sales` (web, cookie) and `/field` (app, device key) share one sign-in. An unknown or inactive mobile gets the same answer as a real one, and no SMS.
- One live session per employee across web and app. Any change to the mobile or status ends it at the next request.
- Every later route must use `visibleEmployeePredicate` (`bff/src/modules/sales/visibility.ts`).
- The field app has no PIN or biometric unlock; add one as its own item if wanted.
- Production needs `SALES_ORIGIN`; without it, Sales web sign-in answers `503`.
- Mobiles start with 6 to 9, in sign-in, the employee form and the import.

## Attendance and location trail

- Employees use the SDK attendance routes with a session from `/field/attendance/v1/sdk-session`. It stops working when the employee's own session ends. A reserved internal SDK client keeps them apart from partners, who still get one pair per day.
- Punch rules run under one database lock per employee. A punch left open yesterday stays open and shows "no punch out".
- Each point is checked on its own. Points outside a punch, after the end time, more than 2 minutes ahead or older than 7 days are skipped and named by `seq` with a reason; the phone drops those and keeps no copy. Resending is safe.
- Points saved offline are uploaded with a new SDK session of the same employee, also on later days.
- The interval and end time are set in admin (Attendance, trail settings). A change applies from today; earlier days keep the values they had. The app reads both from the SDK session answer.
- `GET /sales|/field/trail/v1/day` returns points, tracking periods and gaps. A gap is longer than twice the interval.
- Interval and end time come only from the server. Tracking stops at punch-out, at the end time, at midnight IST and at sign-out. Later changes to the phone's clock do not move points or the end time.
- The Stop button in the notification stops tracking but does not punch out. Managers see the gap, and tracking resumes when the app is opened. The same happens after a restart that Android refuses in the background.
- Unsent points stay encrypted on the phone per employee and are never sent in another employee's session. Opening the app sends them.
- Mock points are never stored or sent. If the server refuses a batch as invalid, the bad point is found and dropped, and the rest go on.
- A server fault (5xx) during token refresh no longer signs the employee out.

## Leads

- One open lead per RMN. `rejected` keeps the RMN taken, because the same lead is corrected; `approved` and `not_interested` free it.
- Tail mapping gives read access only. Every write uses `ownLineEmployeePredicate`; every read uses `visibleEmployeePredicate`.
- All status changes go through `transitionLeadStatus` (`bff/src/modules/sales/leads-status.ts`). New code must use it too.
- Lead search is a `POST`, so a mobile number never appears in a URL. It returns only leads not yet submitted for KYC.
- A bulk remap changes all chosen leads or none, and names the leads that block it.
- The RMN can be changed only while the lead is `new`. Deactivating an employee moves their open leads to the new owner.
- The first dropdown values (business type, potential, products) are placeholders. The owner edits them in admin (Lead options).
- `GET /sales|/field/team/v1/` lists the employees the viewer may see, with their relation (self, own line, tail), direct reports and today's attendance. It never returns a mobile.
- The Sales app has attendance (punch with a live selfie, retry, tracking notice) and leads (new lead photo first, list, search, detail, edit, not interested, reopen, single remap).
- A punch needs the network. If the answer is lost, the retry uses the same key and a new location fix, so it never makes a second punch. A punch left from an earlier day can only be discarded.
- A lead saved offline waits encrypted on the phone per employee and is sent when the network returns or the app opens. Personal data and the photo are deleted from the phone once it is sent.
- Selfies and shop photos are stored encrypted; the plain camera file is deleted at once.
- Known limit: opening the app without a network after a full restart shows the home error, because the profile and menu come from the server. Leads can be saved offline once the app has loaded.

## Assisted onboarding and correction

- The app asks `POST /field/onboarding/v1/assist-tickets` for a ticket (one use, 10 minutes, only the lead's owner) and passes it as `assistTicket` to the onboarding start or resume. The answer carries the lead's values for prefill. The OTP goes only to the merchant.
- The mobile must be the lead's RMN. This is also checked after the OTP, because a PAN can belong to another merchant.
- An assisted session ends when the employee signs out, becomes inactive or loses the lead. After submit it can read only the plain status.
- Core stores `assistedByRef`, a random id (contract draft 52). `onboarding_bindings` maps it to the employee, lead and ticket, where the KYC case reads the names.
- The lead follows the application through `bff/src/modules/sales/leads-link.ts`. One application belongs to one lead. If a lead cannot move, the application or KYC decision still goes through and the audit log records it.
- An employee may continue a draft that the merchant started alone; that links the lead.
- Open point: a merchant who onboards alone, without an employee, does not change an open lead with the same RMN.
- A new lead from the app may carry a location fix up to 7 days old, for leads saved offline. The lead keeps the real fix time, so a late lead is visible.
- Lead detail in the Sales app has a start onboarding button. It asks for a ticket and opens the onboarding SDK in the same app, with the lead's values filled in where the merchant has none. The address is taken whole from one side, never mixed.
- The ticket stays in memory only. A failed first call sends it again; after it is used, going back to the start closes the session and a new one is started from the lead. An assisted session never goes on without the employee.
- The merchant's data and token are wiped when the employee leaves, signs out or the phone kills the app. After submit the app shows only the status.
- The lead's owner can get a ticket for a rejected lead. The answer has `mode: "correction"` and lists the rejected items. The same works for a correction that was started and not finished. An assisted session never opens the re-KYC of an active agent.
- The server refuses a change to any item that was not rejected, on every write route, in the BFF and in the simulator.
- The lead moves to the correction application and the lead history keeps both application ids. It works for any number of rounds, and when the merchant corrects alone. A lost link heals at submit or at the decision.
- An approved correction creates the agent like a first approval. An approved re-KYC of an existing agent creates nothing and sends nothing.
- Core keeps the first helper's `assistedByRef` unless a new employee starts the correction (contract draft 53). If a lead is remapped in the middle of a correction, the employee who started it stays on the case.
- The KYC case shows the employee, status, manager, lead date and earlier helpers. If they cannot be found it says so. It never shows a mobile or email.
- In the app, a rejected lead shows its owner a Correct application button. The rejected items and remarks are listed first. A correction takes nothing from the lead: the merchant's saved values stand. A correction left halfway is continued with a new ticket.

## Joiners and visits

- `/sales|field/joiners/v1` lists onboarded agents only, with the same hierarchy rule as leads. Search is a `POST`. It never returns PAN, Aadhaar, bank or balance data. `blocked` covers suspended and closed agents.
- `/sales|field/visits/v1` holds visits on joiners and on open leads. Only the app creates them, with a shop photo and a real location. The owner and managers in the owner's own line may record a visit; tail viewers only read. Rows are never changed or deleted.
- The joiner's history and last visit date include visits made while it was still a lead. History stays with the subject after a remap.
- A visit saved offline may be up to 7 days old. The distance from the shop is worked out on the server.
- `sales.visits` already allows `call` and `overdue_loan`.
- Visit outcomes are an admin list (Lead options). The first values are placeholders for the owner to edit.
- The attendance day answer carries the employee's name and code.
- The app has an approved agents list and detail, and Record visit on agents and open leads. The shop photo comes first, then the real location.
- A visit without network waits on the phone, encrypted, with one key through every retry. It uses the same upload worker as leads and belongs to the employee who made it. Refused visits and visits past 7 days stay with their reason until the employee removes them.
- The last outcome list is kept on the phone. A detail that cannot load offline still offers Record visit from the tapped row.
- A next visit date without a time means 10:00.

## Loan overdue

- `/admin/overdue/v1`: template, preview, commit, batch list and one batch. Permissions `admin.overdue.read` and `admin.overdue.manage`. `assigned_employee_id` in the file is the employee code.
- The file is the whole list. A loan that is not in it leaves the list and keeps its history; when it comes back it counts as added. Limit: 5,000 rows, 4 MB.
- Commit needs the digest from the preview and a reason, and also `confirm` when more than half of the listed loans would leave. Two uploads at once: one gets a conflict.
- An `as_of_date` after today or before the last upload is refused. The same date again is a correction. Sending the last file again returns the same batch; an earlier file of the same date is applied again, so a wrong correction can be undone.
- Deactivating an employee moves their listed loans to the new owner in the same step. An upload waits for a deactivation in progress.
- Uploads never touch `sales.visits`. Nothing is deleted. Audit and logs hold counts only.
- Admin screen: Loan overdue in the new Sales menu group, next to Employees and Hierarchy, which moved there from Operations. After a lost answer the file, reason and tick stay locked, so sending again is the same request.
- `/sales|field/overdue/v1`: list, search (POST), options, detail, history and photos on both; `POST /:id/call` and `/:id/visit` only on field. The list shows listed loans, highest DPD first. A loan that left the list keeps its detail and history but takes no new record.
- The body of a call or visit carries `ownerId`, the `ownerEmployeeId` the app last saw. If the loan was removed or moved to someone else, the answer is 409 `SALES_OVERDUE_CHANGED`; if it left the viewer's team, 404. A retry of a record that was already saved always gets that record back, even after such a move.
- A call needs a real location too, like a visit, because it is field work evidence; only a visit gets a distance. Both accept a location up to 7 days old for offline records.
- The payment is only a note with a proof photo. It moves no money and changes no overdue figure. Address, pincode and alternate mobile stay on the visit row.
- The full mobile number goes only to the loan's own reporting line with `sales.overdue.capture`, and only while the loan is listed.
- `canRecordVisit` is on lead, joiner and overdue detail, from the same rule that saving uses. The app should hide its buttons with it.
- The app role cannot edit a loan. It locks one row through `sales.lock_overdue_loan`, a database function that can do nothing else.
- Outcomes and non-payment reasons are placeholders for the owner to edit in Lead options. The outcome list has a "Needs a next date" tick.
- Sales web: list with filters in the URL, search kept out of it, loan page, calls and visits, photos on request, figure history. No web screen records a call or visit.
- Loan overdue in the menu: list, filters, search, loan page with dialler, WhatsApp and map. The dialler is only opened; the app has no call permission. Without coordinates the map opens the address.
- A visit starts with a live shop photo and takes its location with it. A call takes its location when the form opens. The payment proof may also come from the gallery, because receipts often arrive on the phone.
- Calls and visits share the visit queue and its sender: both photos are encrypted, uploaded once and removed after the answer. A retry keeps the key, the body and the first location.
- Offline, a call or visit can be recorded from the last list row if the outcome list was loaded once. When the server has said no, the buttons are gone.
- Lead and agent pages now hide the visit button when the server says `canRecordVisit` is false.

## Daily activity

- `/sales|field/dsr/v1`: a summary per visible employee, one employee with a day list, and one day's activities. Dates are IST days, at most 31, none in the future. Nothing is stored; every answer is worked out from punches, lead events and visit records.
- Credit goes to the employee who did it. When the system or an officer moves a lead on (KYC submitted, approved, rejected), it goes to the employee who owned the lead at that moment. A later move to someone else changes no past day.
- The day is when the work was done, by the location time, so an offline lead or visit counts on the day it was recorded, not the day it was sent.
- A lead counts once per kind of event in the asked range. KYC sent again on another day shows on both days, but once in the total, so the days can add up to more than the total.
- There is no "forms submitted" number: the lead form creates the lead, so it would always equal "leads created".
- `customerReportedPayment...` is what customers said they paid. It is not money received.
- Activities carry no mobile number, address, amount or remark. When the viewer cannot open the lead, agent or loan any more, the event stays with `subjectHidden` and no name.
- Daily activity in the menu opens on the employee's own day. With `sales.team.read` there is also a Team list, and each person opens the same report.
- Today, yesterday, last 7 days, this month or own dates (31 days at most). In a longer range a tap on a day shows its activities under it.
- It needs a network connection; nothing from the report is kept on the phone.
- Payments are shown as "reported by customers" with a line saying it is not money received.
- `/activity` lists every employee the viewer may see for the chosen dates; `/activity/:employeeId` shows totals, days and one day's activities. Dates and the chosen day are in the URL; dates that cannot be used fall back to today.
- A lead, agent or loan in the activities links to its own page. Payments carry the same "not money received" line as the app.

## Reports

- The engine is `packages/server-kit/src/sales-reports.js`, shared so that the admin preview runs the same code. Data sets: leads, visits and calls, overdue loans, attendance. A new data set or column is added there and nowhere else.
- A report is configuration only: data set, up to three levels of columns, totals, sorting, fixed filters, filters the user fills in, a date rule and the kinds of output. Every name is looked up in the allow-list; every value is bound, so no SQL can come from a configuration or a request.
- The visibility rule is always the first condition, also for filter values. A manager above the viewer is left unnamed, as in the team list. Grouping by person uses the ID, so two people with one name stay apart.
- `/sales|field/reports/v1`: list, one report's screen description, `run` and `lookup` (values for a filter). A viewer needs `sales.reports.read`, a role named on the report and the permission of its data; otherwise the report does not exist for them (404).
- `run` carries the `versionId` the screen was built from. After a new version is published the answer is 409 `SALES_REPORT_CHANGED` and the client opens the report again.
- Cells are text in column order; the column type says how to show them, money is in paise. A row with a next level has a `key`, which the client sends back unchanged in `path`.
- Paging goes 10,000 rows deep; after that `capped` is true and the user should filter or download.
- Saved versions never change. Publishing only moves the pointer on `sales.report_definitions`. The BFF role can only read both tables. There are no reports until admin publishes one.
- `/admin/report-config/v1`: `options` (allow-list, sales roles and the data each may read), reports, versions, `publish`, `status`, and `preview/definition|run|lookup`. Permissions `admin.report-config.read` and `.manage`; every change needs a reason and `expectedVersion`.
- Each save is a new version and changes nothing for employees. Publishing an older version is the rollback, and the audit names it so. Archive and restore both leave the report unpublished.
- A report can only be shared with an active sales role that may read its data; publishing checks this again and needs at least one role.
- Preview runs an unsaved setup as a chosen active employee: same engine, same visibility SQL (`packages/server-kit/src/sales-visibility.js`, now used by the BFF too) and the same permission check. The audit names the employee and the data set, never the filters. It shows real customer data, so it needs `.manage`.
- Setup errors come back at their field (`config.levels[0].columns[1].column`) as `FIELD_REPORT_*` codes; filter errors are keyed `filters.<key>`.
- `/reports`, `/reports/new` and `/reports/:reportId` in the back office. Saving always makes a new draft version; employees see a change only after Publish. Rollback publishes an older version; an older version can also be copied into the editor.
- Setup errors show at their field. If someone else saved first, the typed changes stay and a button loads the newest version. Leaving with unsaved changes asks first (menu, command palette, search, Back, sign out, closing the tab).
- Preview needs a chosen active employee and shows real customer data; the page says so. Any edit clears the preview, and nothing of it is cached.
- The outputs (table, download, prepared file) are chosen per version; at least one is needed. New reports start with the table only.
- `POST /:id/download` gives a CSV of the level on screen, up to 10,000 rows. `POST /:id/exports` prepares up to 50,000 rows in the background. Each works only if the report setup allows it.
- The table `sales.report_exports` is the queue; the worker looks every 10 seconds, takes over a run that died after 10 minutes and gives up after three tries. One open request per employee.
- The file is made with the version that was asked for, after checking the role, the report status and the right to the data again. It can be opened for 24 hours, only by the person who asked. The filters and the file are encrypted in the table; when the time is over they are cleared and the row stays.
- Text that a spreadsheet could run as a formula is escaped. Money is in rupees, times are in IST.
- **Not built: the push when a file is ready.** The Sales app has no push registration and there is no Firebase project yet. Until then the files list shows the status.
- `/reports` and `/reports/:reportId`. No report, column or filter name is in the web code. Filter values stay in memory, never in the URL.
- A report runs at once when nothing required is missing. Editing a filter counts from the next Run. Download and "Prepare file" use the filters of the rows on screen; prepared files are under `/reports/files`, which asks again every 10 seconds while one is waiting.
- Same behaviour as Sales web. Rows are cards: the first column is the title. Back goes up one level, then to the list.
- Load more and opened levels keep the filters the rows were asked with, even if the form was edited since. After "report was updated" the app reloads and runs once, never in a loop.
- Files: Download and "Prepare file" send the filters of the rows on screen. The CSV stays in memory until the person picks a place in the system save window; the app keeps no copy. One file at a time. "My files" is on the reports list and asks again every 10 seconds while a file is waiting and the screen is open.

## Sales web

- Sales web has Team, employee day (attendance and trail), Leads and lead detail. Creating and editing leads stays in the app.
- The employee day page takes the name from the team list, or from the attendance answer when the link was pasted.
- Lead search keeps the mobile number out of the URL. Maps open as a plain link; the site loads nothing from Google.
- Lead photos are object URLs, so the Sales CSP allows `blob:` images.
- Sales web has Joiners, joiner detail, and visit history on joiners and leads. Visits are read only there.
- The shop photo and the lead link on a joiner need `sales.leads.read`; the owner filter needs `sales.team.read`. Without them the rest of the page still works.

## Known limits and risks

- OTP is the only employee login, so go-live needs a real SMS provider.
- Dropdown values (business type, potential, products, visit outcomes, non-payment reasons) are placeholders until the owner edits them in Lead options.
- Merchant papers are typed on the employee's phone: no drafts or copies may stay after submit, and screens block screenshots.
- An assisted applicant has no distributor, so the new agent has no parent and their "own network" can be empty.
- The trail grows by about 150 rows per employee and day and rows are never deleted. Partition by month when it matters; the owner sets the retention period.
- The tracking loop has no wake lock. Phone makers' battery savers may stretch the 5-minute interval; the 2-hour screen-off run in TEST-M checks this.
- Not built: the "file is ready" push (no Firebase project), device change for an employee, an app PIN or biometric unlock for the Sales app.
