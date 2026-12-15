#!/usr/bin/env bash
# Refresh docs/screenshots from the visual suite captures (e2e/visual/__screens__).
# Run after `pnpm test:visual` (and the local-deploy back-office/KYC run). Needs cwebp.
# Images without a visual-suite source (one-off captures) are left unchanged.
set -euo pipefail
cd "$(dirname "$0")/.."
src=e2e/visual/__screens__
out=docs/screenshots
missing=0
while read -r capture target; do
  [ -z "$capture" ] && continue
  if [ ! -f "$src/$capture" ]; then
    echo "missing capture: $src/$capture" >&2
    missing=1
    continue
  fi
  mkdir -p "$(dirname "$out/$target")"
  cwebp -quiet -q 80 "$src/$capture" -o "$out/$target"
done <<'MAP'
desktop-light/login.png agent/01-login.webp
desktop-light/otp-entry.png agent/02-otp.webp
desktop-light/pin-entry.png agent/03-pin.webp
desktop-light/setup-pin.png agent/04-setup-pin.webp
desktop-light/home.png agent/05-home.webp
desktop-light/desktop-services-menu.png agent/06-services-menu.webp
desktop-light/profile.png agent/07-profile.webp
desktop-light/statement.png agent/08-statement.webp
desktop-light/reports-recharge.png agent/09-reports.webp
desktop-light/api-error-signed-in.png agent/11-api-error-signed-in.webp
desktop-light/api-error-signed-out.png agent/12-api-error-signed-out.webp
desktop-light/admin-login.png backoffice/01-login.webp
desktop-light/admin-agents.png backoffice/02-agents.webp
desktop-light/admin-agent-detail.png backoffice/03-agent-detail.webp
desktop-light/admin-credit-requests.png backoffice/04-credit-requests.webp
desktop-light/admin-complaints.png backoffice/05-complaints.webp
desktop-light/admin-users.png backoffice/06-users.webp
desktop-light/admin-banners.png backoffice/07-banners.webp
desktop-light/admin-onboarding-config.png backoffice/08-onboarding-config.webp
desktop-light/kyc-sign-in.png kyc/01-sign-in.webp
desktop-light/kyc-officer-queue.png kyc/02-officer-queue.webp
desktop-light/kyc-review.png kyc/03-case-review.webp
desktop-light/kyc-manager-dashboard.png kyc/04-manager-dashboard.webp
desktop-light/kyc-report.png kyc/05-report.webp
desktop-light/aeps-tabs.png services/aeps-1-tabs.webp
desktop-light/aeps-withdrawal-fingerprint.png services/aeps-2-fingerprint.webp
desktop-light/aeps-tpin.png services/aeps-3-tpin.webp
desktop-light/aeps-withdrawal-success.png services/aeps-4-success.webp
desktop-light/aeps-bank-search.png services/aeps-bank-search.webp
desktop-light/bbps-categories.png services/bbps-1-categories.webp
desktop-light/bbps-fetched-bill.png services/bbps-2-bill.webp
desktop-light/bbps-review.png services/bbps-3-review.webp
desktop-light/cms-review.png services/cms-review.webp
desktop-light/credit-deposit.png services/credit-1-deposit.webp
desktop-light/credit-invoice.png services/credit-2-invoice.webp
desktop-light/dmt-beneficiaries.png services/dmt-1-beneficiaries.webp
desktop-light/dmt-amount-and-fee.png services/dmt-2-amount.webp
desktop-light/dmt-transfer-receipt.png services/dmt-3-receipt.webp
desktop-light/dmt-transfer-pending.png services/dmt-4-pending.webp
desktop-light/insurance-renewals.png services/insurance-renewals.webp
desktop-light/network-review.png services/network-review.webp
desktop-light/pg-review.png services/pg-review.webp
desktop-light/recharge-plans.png services/recharge-1-plans.webp
desktop-light/recharge-review.png services/recharge-2-review.webp
desktop-light/recharge-result-success.png services/recharge-3-success.webp
desktop-light/settlement-payout-review.png services/settlement-payout-review.webp
desktop-light/upi-entry.png services/upi-entry.webp
desktop-dark/home.png themes/home-dark.webp
mobile-light/home.png themes/home-mobile.webp
mobile-dark/home.png themes/home-mobile-dark.webp
mobile-light/login.png themes/login-mobile.webp
desktop-dark/api-error-signed-in.png themes/api-error-dark.webp
mobile-light/api-error-signed-in.png themes/api-error-mobile.webp
MAP
exit $missing
