# Sales app, Sales web and lead-to-agent flow

Requirements from the owner, 24 December 2026. Status: **data design and phase 1 approved by the owner on 28 December 2026; nothing built yet**. This file is the source for the requirements. The build plan is the SALES card, the queue is the project plan and the working rules are in the project rules.

How to read it: sections 1–12 are owner decisions; section 15 is the data design proposed by Claude and approved by the owner on 28 December 2026. **Assumption** marks a gap filled by Claude; the owner can overrule any of them. Open questions are in section 14.

## 1. Ground rules

- Rudra is a new, clean project. It uses **no legacy code and no legacy backend**. The legacy apps (`sfrta_bck`, `sfamm`, `android-mobi`, `kycportal`) are only a reference for behaviour, fields and screens.
- The Sales app uses Rudra's own backend and database.
- Go-live means **demo data only for providers we do not have** (PAN, Aadhaar, bank, eSign, SMS and similar). Everything else must really work, and the same data must show correctly from the app to the web, KYC portal and admin.

## 2. Who uses what

| Product                        | Users                                                      | Purpose                                                                     |
| ------------------------------ | ---------------------------------------------------------- | --------------------------------------------------------------------------- |
| **Sales app** (Android, App-A) | Ground-level employees and mostly their immediate managers | Daily work: attendance, leads, onboarding, visits, overdue, DSR, reports    |
| **Onboarding SDK** (App-B)     | Opened inside the Sales app                                | Finish an agent/merchant's onboarding. Never a separate app                 |
| **Sales web**                  | Higher levels, above ground level                          | View data, track progress, reports                                          |
| **KYC portal**                 | KYC officers and managers                                  | Review and decide applications                                              |
| **Admin**                      | Back office                                                | Employees, hierarchy, mappings, roles, CSV uploads, services, configuration |
| **Agent app / agent portal**   | Approved agents and merchants                              | Use services                                                                |

- Screens on both the Sales app and Sales web depend on role and granted permissions.
- Assumption: Sales web is its own site, like the KYC portal, built on the shared web packages.

## 3. Employee login

- Mobile number (RMN) plus OTP for now. No Microsoft SSO, because there are no credentials for it yet.
- The initial employee list is loaded from a CSV file. Later employees are created through a form in admin.
- Assumption: only active employees that exist in admin can sign in; there is no self sign-up. Sales web uses the same login.

## 4. Hierarchy

- Runs from National Sales Head → 5 Zonal Heads (North, South, East, West, Central) → State Head → … → ground-level employee.
- Levels are **dynamic**: editable from the UI by drag and drop, with changeable labels.
- Only the top level is a single employee. Every other level can have many positions.
- An employee has exactly **one manager**.
- **Tail mapping:** if manager A has manager B in their tail mapping, A sees the reporting of everyone under A **and** everyone under B.
- Visibility is always decided by the server, never by filtering in the browser or app.
- Assumptions:
  - Tail mapping gives viewing rights only, includes B's own data, and does not chain (A does not get B's tail mappings).
  - A move that would create a loop is refused. Every hierarchy and mapping change is kept in history with who, when and why.
  - Past activity stays with the employee who did it. After a move, the new manager sees that employee's full history.

## 5. Employee and lead mapping

- Employee-to-employee mapping (reporting manager, tail mapping) and employee-to-lead mapping are managed from the UI.
- Assumptions:
  - A lead belongs to the employee who created it until it is remapped. Remapping can be done for one lead or many and needs a remark.
  - Before an employee is deactivated, their leads and direct reports must be moved to someone else.

## 6. Leads

- The employee creates a lead for an agent or merchant and can view their leads.
- **Search** by RMN, or by form submission date. This search returns only leads **not yet submitted for KYC**.
- The employee can also visit already onboarded agents/merchants and potential leads, and record that data.
- Reference for lead types and fields: the legacy shop visit forms (Prospect, Existing Agent, Onboarding, Not Interested), starting with a shop photo and location.
- Assumptions:
  - One open lead per RMN. A second employee entering the same RMN is told that it already exists, without seeing its details.
  - Lead status: New → Onboarding in progress → KYC submitted → Approved or Rejected; plus Not interested.

## 7. Assisted onboarding

1. The employee creates the lead in the Sales app.
2. The embedded SDK opens with the signed-in employee's details, the lead ID, the RMN, location and anything else required (as `android-mobi` receives them today).
3. The employee fills everything on **their own phone**. The OTP goes to the **agent/merchant's RMN**.
4. Fields, screens and their order come from the server.
5. After submission, the application shows in the KYC portal with the lead and the employee.

The employee identity must come from the signed-in session and be checked by the server. It must not be a typed employee code.

## 8. KYC review, rejection and joiner

- The officer sees all details and documents and gives a remark per document or image, using prefilled options (approved, rejected due to …).
- **Rejected:**
  - The applicant's details stay in the system with verification flags.
  - The **same employee** corrects **only the rejected items**.
  - Changed items are marked in the KYC portal and only those need verifying again. Everything else stays visible to the officer as read-only.
- **Approved:** login credentials go out by SMS and email, and the agent can sign in.
- Without KYC approval, nobody can access the system.
- **Joiner = an onboarded agent.** The joiner list shows approved agents. Assumption: it is scoped by hierarchy, and pending and rejected applications appear under leads, not as joiners.
- Assumption: prefilled reasons are editable in admin.

## 9. Services for a new agent

- On approval, an agent automatically gets **BBPS, Recharge and Inter/Intra fund transfer**. The transfer is **agent-to-agent wallet transfer**: Rudra's existing `network` service (own network and other networks). Wallet-to-bank (`settlement`) is not a default service.
- **DMT and AePS** stay limited until the agent completes registration for them in the agent app or web.
- Assumption: DMT and AePS are visible with a message and a Register button, not hidden. The default service list is a setting in admin.
- Admin can also enable or disable a service for all agents or for selected agents.

## 10. Attendance and location

- Attendance has punch in and punch out.
- Save the employee's **coordinates and address to the database every 5 minutes**, from punch in until punch out or **8:00 pm**, whichever comes first.
- No tracking without a punch in, for now. (This replaces the earlier 8:00 am to 8:00 pm default for days without attendance.)
- The app is distributed on the **Play Store**. Tracking starts from the employee's own punch in while the app is open, with a visible notification, so it does not need the "Allow all the time" location permission. A clear explanation is shown before the permission request, and the Play location declarations are filed.
- Assumptions:
  - Times are IST. Tracking starts again on a new punch in the same day; a punch in after 8:00 pm records attendance without tracking.
  - Points taken offline are saved on the phone and uploaded later. A point is kept even when no address can be found.
  - The interval and the 8:00 pm end are settings in admin.
  - If the phone is restarted or the app is force-stopped, tracking resumes when the employee opens the app again. The gap stays visible to managers.

## 11. Loan overdue, call and visit

- Admin gets a screen to **upload a CSV** of overdue loans. The rows appear under Loan Overdue. CSV upload is replaced by a real workflow later.
- The list and its actions follow the legacy Sales app. The required actions are **Capture Call** and **Capture Visit** on each overdue lead.
- Legacy list for reference: customer, mobile, overdue amount, days past due (DPD), loan ID, daily instalment (EDI); search, DPD and disbursal-month filters; view, phone, WhatsApp, map.
- **Capture Call:** outcome, next date and time when needed; if payment was made, amount and proof photo; otherwise reason for non-payment and remarks. Shows earlier history.
- **Capture Visit:** shop photo first, then the call fields plus shop address, pincode and alternate RMN. Saves location and distance from the shop.
- Assumptions:
  - Outcomes and non-payment reasons are lists editable in admin.
  - Legacy email, QR collection and UPI mandate actions are left out of the first version.
  - The upload shows a preview with row errors before anything is saved.

## 12. DSR and dynamic reports

**DSR** shows what an employee did on a date or date range. There is **no "Submit DSR"** step: it is built automatically from the employee's actions (attendance, leads, onboarding, visits, calls). Managers see it for the people under them.

**Dynamic reports** are needed in both the Sales app and Sales web, working as in `sfrta_bck` and `sfamm`. The app holds no report names or columns; the backend decides everything:

- which reports each user can see, grouped by type;
- filters and their dropdown values, and whether a date range or month is needed, including the longest range allowed;
- how the result is shown:
  - table with paging;
  - drill-down, where opening a row loads the next level;
  - file download;
  - prepared in the background, with a notification when ready;
- columns and content.

Reports are **driven by configuration on the backend**, and admin gets a **dedicated screen** to create, edit, preview, publish and roll back these configurations. The screen covers name and group, data set, columns, filters and dropdown values, date rules, display type, drill-down levels and which roles can see the report.

Every report is limited by the server to the viewer's hierarchy plus tail mapping. A report chooses from approved data sets; raw SQL is never entered in the UI. A new data set needs a developer; a new report on an existing data set does not.

## 13. Where the code stands and build order

| Area                                                                                          | Today (checked in code, 28 December 2026)                                                                                                                                 |
| --------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Sales app, Sales web, employees, hierarchy, mapping, leads, DSR, dynamic reports, overdue CSV | Missing                                                                                                                                                                   |
| Onboarding SDK                                                                                | Built for an applicant only: no lead ID, no employee session, not embedded in an app                                                                                      |
| KYC portal                                                                                    | Built, with a rejection reason per document and correction of only the rejected items. Missing: free-text remark per document, editable reasons, marking of changed items |
| KYC and onboarding data                                                                       | Stored in the Core simulator, not in Rudra's own database                                                                                                                 |
| Credentials on approval                                                                       | SMS only, with a fake sender. No email on this path                                                                                                                       |
| Default services on approval                                                                  | None granted. The `network` service for wallet transfers exists                                                                                                           |
| Service switch for all agents, block agent                                                    | Missing                                                                                                                                                                   |
| Attendance                                                                                    | Backend, admin screen and library exist. Not linked to an employee record, and only one punch in and out per day                                                          |
| Location trail                                                                                | Upload exists, coordinates only. Only the demo app starts it, nobody can view it, and it does not stop at punch-out or 8:00 pm                                            |
| Forms library                                                                                 | Sample journeys for shop visit, loan call and loan visit                                                                                                                  |

Proposed build order:

1. Employees, login, roles, hierarchy, tail mapping, CSV import.
2. Sales app: login, attendance, location, create and view lead.
3. Assisted onboarding linked to the lead → KYC → correction of rejected items → approval, services, joiner list.
4. Overdue CSV, call and visit capture, DSR.
5. Dynamic reports with their admin configuration screen, and Sales web.

End-to-end acceptance check: an employee signs in, creates a lead and completes onboarding; the officer rejects one document; the same employee corrects only that; the officer sees it marked and approves; the agent appears as a joiner, signs in and gets the default services; the employee's DSR shows the work; their manager and a manager with tail mapping see it, and an unrelated manager does not.

## 14. Open questions

None block the build. **Agent and merchant** stay two separate types for now, because the difference is not decided: the type is stored on the lead, application and account, and forms and default services can be configured per type. Both start with the same setup.

## 15. Data design

Proposed by Claude on 24 December 2026 at the owner's request; approved by the owner on 28 December 2026. **M** = mandatory, **O** = optional. The CSV files and the admin forms use the same fields and checks.

### Employee

| Field                                       |     | Rule                                                                                   |
| ------------------------------------------- | --- | -------------------------------------------------------------------------------------- |
| `employee_id`                               | M   | Unique, never reused                                                                   |
| `full_name`                                 | M   |                                                                                        |
| `mobile` (RMN)                              | M   | 10 digits, unique among active employees; used for OTP login                           |
| `email`                                     | M   | Unique; used for reports and notices                                                   |
| `designation`                               | M   | Must match a hierarchy level, such as State Head. Decides the **position** in the tree |
| `role`                                      | M   | Must match a role in admin. Decides **what the person can open and do**                |
| `manager_employee_id`                       | M   | Empty only for the National Sales Head. Must be at a higher level                      |
| `zone`                                      | M   | North, South, East, West or Central. Empty only for the National Sales Head            |
| `state`                                     | M   | From State Head level downwards; optional above it                                     |
| `date_of_joining`                           | M   |                                                                                        |
| `work_address`, `work_city`, `work_pincode` | M   | Pincode has 6 digits                                                                   |
| `district`, `territory`                     | O   |                                                                                        |
| `alternate_mobile`                          | O   |                                                                                        |
| `tail_mapped_employee_ids`                  | O   | One or more employee IDs, separated by `;`                                             |

Set by the system: status (active, inactive), created by, last changed by, last sign-in. Deactivating needs a last working date, a reason and a new owner for the leads and direct reports.

Not collected: Aadhaar, PAN, date of birth, bank details and salary. This system does not need them, and storing them adds privacy risk.

Import rules: rows may be in any order, because managers are matched after the whole file is read. The preview lists every error by row. The import saves everything or nothing. The admin user who imports the first file is the only account needed beforehand.

### Lead

| Field                                                    |     | Rule                                      |
| -------------------------------------------------------- | --- | ----------------------------------------- |
| Type                                                     | M   | Agent or merchant                         |
| Outcome                                                  | M   | Prospect, onboarding or not interested    |
| Customer name, shop name                                 | M   |                                           |
| RMN                                                      | M   | 10 digits; one open lead per RMN          |
| Shop photo, coordinates                                  | M   | Taken in the app                          |
| Shop address, pincode, city, district, state             | M   | Filled from location or pincode, editable |
| Business type, business potential                        | M   | Dropdowns, editable in admin              |
| Remarks                                                  | M   | For not interested; otherwise optional    |
| Next visit date and time                                 | M   | For prospect; otherwise optional          |
| Email, alternate mobile, products interested, competitor | O   |                                           |

Set by the system: lead ID, owner, created by, created and submitted times, status, and the linked KYC application. PAN, Aadhaar and bank details are collected only in the onboarding step, not on the lead.

### Overdue loan

| Field                                                                 |     | Rule                                                       |
| --------------------------------------------------------------------- | --- | ---------------------------------------------------------- |
| `loan_id`                                                             | M   | Unique; used to match later uploads                        |
| `customer_name`, `customer_mobile`                                    | M   |                                                            |
| `customer_type`                                                       | M   | Agent or merchant                                          |
| `overdue_amount`                                                      | M   | In rupees, above 0                                         |
| `dpd`                                                                 | M   | Days past due, whole number                                |
| `assigned_employee_id`                                                | M   | Must be an active employee; this decides who sees the loan |
| `as_of_date`                                                          | M   | Date the figures are correct for                           |
| `shop_address`, `pincode`                                             | M   | Needed for visits                                          |
| `agent_code`                                                          | O   | Links the loan to an existing agent in Rudra               |
| `shop_name`, `alternate_mobile`                                       | O   |                                                            |
| `lender`, `loan_amount`, `edi`, `disbursal_date`, `last_payment_date` | O   | `disbursal_date` is needed for the month filter            |
| `latitude`, `longitude`                                               | O   | Needed to calculate the distance from the shop             |

Upload rules: a known `loan_id` is updated and a new one is added. A loan missing from the latest file leaves the overdue list, but its history stays. An older `as_of_date` is refused. The preview shows how many loans will be added, updated and removed before anything is saved. Call and visit records are never changed by an upload.
