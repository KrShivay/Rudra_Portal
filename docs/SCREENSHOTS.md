# Screenshots

What the portal looks like, captured on 27 November 2026 from this repository with the Playwright visual suite. Agent portal screens use the mock API (`pnpm test:visual`). Back-office and KYC screens use the local HTTPS deployment (`E2E_TARGET=local-deploy`). All names, numbers and contacts are fictional. The magenta bars hide values that change on every run, such as IDs and timestamps.

To capture every screen in four variants (desktop and mobile, light and dark), run the visual suite. The images go to `e2e/visual/__screens__/`, which git ignores. See [Build, test and verify](HANDOVER.md#build-test-and-verify).

## Contents

- [Agent portal: sign-in and home](#agent-portal-sign-in-and-home)
- [Agent portal: services](#agent-portal-services)
- [Back office](#back-office)
- [KYC portal](#kyc-portal)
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

### Services menu

![Services menu](screenshots/agent/06-services-menu.webp)

### Profile

![Profile](screenshots/agent/07-profile.webp)

### Wallet statement

![Wallet statement](screenshots/agent/08-statement.webp)

### Reports (recharge)

![Reports (recharge)](screenshots/agent/09-reports.webp)

## Agent portal: services

Each service is its own federated app. Money actions end with a TPIN check and a receipt.

### Recharge: choose a plan

![Recharge: choose a plan](screenshots/services/recharge-1-plans.webp)

### Recharge: review

![Recharge: review](screenshots/services/recharge-2-review.webp)

### Recharge: result

![Recharge: result](screenshots/services/recharge-3-success.webp)

### Bill payments (BBPS): categories

![Bill payments (BBPS): categories](screenshots/services/bbps-1-categories.webp)

### Bill payments: fetched bill

![Bill payments: fetched bill](screenshots/services/bbps-2-bill.webp)

### Money transfer (DMT): beneficiaries

![Money transfer (DMT): beneficiaries](screenshots/services/dmt-1-beneficiaries.webp)

### Money transfer: amount and fee

![Money transfer: amount and fee](screenshots/services/dmt-2-amount.webp)

### Money transfer: receipt

![Money transfer: receipt](screenshots/services/dmt-3-receipt.webp)

### AePS: services

![AePS: services](screenshots/services/aeps-1-tabs.webp)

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
