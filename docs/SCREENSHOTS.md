# Screenshots

What the portal looks like, captured on 7 December 2026 (refresh with `scripts/update-gallery.sh` after the visual runs) from this repository with the Playwright visual suite. Agent portal screens use the mock API (`pnpm test:visual`). Back-office and KYC screens use the local HTTPS deployment (`E2E_TARGET=local-deploy`). All names, numbers and contacts are fictional. The magenta bars hide values that change on every run, such as IDs and timestamps.

To capture every screen in four variants (desktop and mobile, light and dark), run the visual suite. The images go to `e2e/visual/__screens__/`, which git ignores. See [Build, test and verify](HANDOVER.md#build-test-and-verify).

## Contents

- [Agent portal: sign-in and home](#agent-portal-sign-in-and-home)
- [Agent portal: services](#agent-portal-services)
- [Back office](#back-office)
- [KYC portal](#kyc-portal)
- [Android onboarding SDK](#android-onboarding-sdk)
- [Dark mode and mobile](#dark-mode-and-mobile)

## Agent portal: sign-in and home

The agent signs in with mobile, password and captcha, then confirms with an SMS OTP or their 6-digit PIN. First-time agents set a PIN and TPIN.

### Sign-in

![Sign-in](screenshots/agent/01-login.webp)

### SMS OTP

![SMS OTP](screenshots/agent/02-otp.webp)

### PIN sign-in

![PIN sign-in](screenshots/agent/03-pin.webp)

### First login: set a PIN

![First login: set a PIN](screenshots/agent/04-setup-pin.webp)

### Home: wallet, today's numbers, services, recent transactions, notices

![Home: wallet, today's numbers, services, recent transactions, notices](screenshots/agent/05-home.webp)

### Home: Favourites and Most used

Services starred with the star toggle appear in the Favourites group above Most used.

![Home: Favourites and Most used](screenshots/agent/05-home-favourites.webp)

### Services menu

![Services menu](screenshots/agent/06-services-menu.webp)

### Profile

![Profile](screenshots/agent/07-profile.webp)

### Wallet statement

![Wallet statement](screenshots/agent/08-statement.webp)

### Reports (recharge)

![Reports (recharge)](screenshots/agent/09-reports.webp)

### Reports (AePS with service-specific filter)

Reports lets the agent switch services with the service picker and filter by service-specific attributes such as AePS transaction type.

![Reports (AePS with service-specific filter)](screenshots/agent/10-reports-aeps.webp)

### API error dialog (signed in)

When a non-inline API request fails while signed in, a blocking outcome dialog shows the error alongside support details (agent code, masked mobile, IST timestamp, app build and request reference).

![API error dialog (signed in)](screenshots/agent/11-api-error-signed-in.webp)

### API error dialog (signed out)

On the sign-in page, the same outcome dialog appears without agent identity fields.

![API error dialog (signed out)](screenshots/agent/12-api-error-signed-out.webp)

## Agent portal: services

Each service is its own federated app. Money actions end with a TPIN check and a receipt.

### Recharge: choose a plan

![Recharge: choose a plan](screenshots/services/recharge-1-plans.webp)

### Recharge: review

![Recharge: review](screenshots/services/recharge-2-review.webp)

### Recharge: result

![Recharge: result](screenshots/services/recharge-3-success.webp)

### Recharge: outcome unknown alert

When a submission fails without returning a transaction ID, a warning tells the agent not to pay again before checking Today or Reports.

![Recharge: outcome unknown alert](screenshots/services/recharge-4-outcome-unknown.webp)

### Recharge: pending result with status-check error

When refreshing a pending transaction fails, the dialog shows "Couldn't get the latest status" alongside the Check status action.

![Recharge: pending result with status-check error](screenshots/services/recharge-5-pending-status-error.webp)

### Bill payments (BBPS): categories

![Bill payments (BBPS): categories](screenshots/services/bbps-1-categories.webp)

### Bill payments: fetched bill

![Bill payments: fetched bill](screenshots/services/bbps-2-bill.webp)

### Bill payments: confirm with fee and total

![Bill payments: confirm with fee and total](screenshots/services/bbps-3-review.webp)

### Money transfer (DMT): beneficiaries

![Money transfer (DMT): beneficiaries](screenshots/services/dmt-1-beneficiaries.webp)

### Money transfer: amount and fee

![Money transfer: amount and fee](screenshots/services/dmt-2-amount.webp)

### Money transfer: receipt

![Money transfer: receipt](screenshots/services/dmt-3-receipt.webp)

### Money transfer: pending result

When a transfer remains pending, the result dialog includes the support details strip for follow-up.

![Money transfer: pending result](screenshots/services/dmt-4-pending.webp)

### AePS: services

![AePS: services](screenshots/services/aeps-1-tabs.webp)

### AePS: bank picker with bank logos

![AePS: bank picker with bank logos](screenshots/services/aeps-bank-search.webp)

### AePS: fingerprint capture

![AePS: fingerprint capture](screenshots/services/aeps-2-fingerprint.webp)

### AePS: TPIN

![AePS: TPIN](screenshots/services/aeps-3-tpin.webp)

### AePS: cash withdrawal result

![AePS: cash withdrawal result](screenshots/services/aeps-4-success.webp)

### Wallet load (credit): deposit details

![Wallet load (credit): deposit details](screenshots/services/credit-1-deposit.webp)

### Wallet load: invoice

![Wallet load: invoice](screenshots/services/credit-2-invoice.webp)

### Settlement: payout review

![Settlement: payout review](screenshots/services/settlement-payout-review.webp)

### UPI QR cash withdrawal

![UPI QR cash withdrawal](screenshots/services/upi-entry.webp)

### Card payments (PG): review

![Card payments (PG): review](screenshots/services/pg-review.webp)

### Cash collection (CMS): review

![Cash collection (CMS): review](screenshots/services/cms-review.webp)

### Insurance renewals

![Insurance renewals](screenshots/services/insurance-renewals.webp)

### Network transfer: review

![Network transfer: review](screenshots/services/network-review.webp)

## Back office

Staff web app for agents, credentials, credit requests, complaints, staff users and content.

### Staff sign-in

![Staff sign-in](screenshots/backoffice/01-login.webp)

### Agents

![Agents](screenshots/backoffice/02-agents.webp)

### Agent detail: factor state, resets, entitlements

![Agent detail: factor state, resets, entitlements](screenshots/backoffice/03-agent-detail.webp)

### Credit requests

![Credit requests](screenshots/backoffice/04-credit-requests.webp)

### Complaints

![Complaints](screenshots/backoffice/05-complaints.webp)

### Staff users

![Staff users](screenshots/backoffice/06-users.webp)

### Banners

![Banners](screenshots/backoffice/07-banners.webp)

### Onboarding config editor

Admins create drafts and edit the runtime onboarding configuration in the structured editor, raw JSON view or preview.

![Onboarding config editor](screenshots/backoffice/08-onboarding-config.webp)

## KYC portal

KYC officers review onboarding cases and their documents; managers reassign and report.

### KYC sign-in

![KYC sign-in](screenshots/kyc/01-sign-in.webp)

### Officer queue

![Officer queue](screenshots/kyc/02-officer-queue.webp)

### Case review with documents and final decision

![Case review with documents and final decision](screenshots/kyc/03-case-review.webp)

### Manager dashboard

![Manager dashboard](screenshots/kyc/04-manager-dashboard.webp)

### Report

![Report](screenshots/kyc/05-report.webp)

## Android onboarding SDK

Captured on 7 December 2026 on a Pixel 9 Pro emulator with `mobile/android/onboarding/scripts/capture-screenshots.sh`, English and Hindi side by side.

### Location disclosure (English, Hindi)

Shown before the system permission prompt; location is collected even when only approximate access is granted.

<img src="screenshots/sdk/01-en-location-disclosure.webp" alt="Location disclosure, English" width="270"> <img src="screenshots/sdk/02-hi-location-disclosure.webp" alt="Location disclosure, Hindi" width="270">

### Mock location blocked (English, Hindi)

<img src="screenshots/sdk/03-en-mock-location-blocked.webp" alt="Mock location blocked, English" width="270"> <img src="screenshots/sdk/04-hi-mock-location-blocked.webp" alt="Mock location blocked, Hindi" width="270">

### Address with pincode lookup (English, Hindi)

<img src="screenshots/sdk/05-address-en.webp" alt="Address with pincode lookup, English" width="270"> <img src="screenshots/sdk/06-address-hi.webp" alt="Address with pincode lookup, Hindi" width="270">

### Address entered manually (English, Hindi)

A pincode that does not match the chosen state is allowed; the KYC officer checks the address (owner decision, 3 December 2026).

<img src="screenshots/sdk/07-address-manual-en.webp" alt="Manual address entry, English" width="270"> <img src="screenshots/sdk/08-address-manual-hi.webp" alt="Manual address entry, Hindi" width="270">

## Dark mode and mobile

Every screen has light and dark themes and a mobile layout.

### Home, dark mode

![Home, dark mode](screenshots/themes/home-dark.webp)

### Home, mobile

![Home, mobile](screenshots/themes/home-mobile.webp)

### Home, mobile dark

![Home, mobile dark](screenshots/themes/home-mobile-dark.webp)

### Sign-in, mobile

![Sign-in, mobile](screenshots/themes/login-mobile.webp)

### API error dialog, dark mode

![API error dialog, dark mode](screenshots/themes/api-error-dark.webp)

### API error dialog, mobile

![API error dialog, mobile](screenshots/themes/api-error-mobile.webp)
