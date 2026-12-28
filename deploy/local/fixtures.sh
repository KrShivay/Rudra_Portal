#!/usr/bin/env bash
# Test-server auth steps 2–3: grant runtime access after migration and provision fixtures.
set -euo pipefail
# shellcheck source=deploy/local/lib.sh
source "$(dirname "$0")/lib.sh"
[[ $# -le 1 && ( $# -eq 0 || $1 == --reset ) ]] || { echo 'Usage: fixtures.sh [--dry-run] [--reset]' >&2; exit 2; }
if $DRY_RUN; then
    run sops_local --decrypt "$SECRETS_DIR/local.env.enc"
    run sops_local --decrypt "$SECRETS_DIR/admin.env.enc"
    run sops_local --decrypt "$SECRETS_DIR/migrator.env.enc"
    run sops_local --decrypt "$SECRETS_DIR/fixtures.env.enc"
    run docker exec -i "$PG_CONTAINER" psql -U postgres -d bff
    run "$NODE_BIN" "$SRV/bff/current/dist/tools/test-agents.js" "$@"
    run docker exec -i "$PG_CONTAINER" psql -U postgres -d bff
    run "$NODE_BIN" "$SRV/admin-api/current/dist/tools/fixtures.js" "$@"
    exit 0
fi
[[ -f $TEST_AUTH_HOST_MARKER && -f $SRV/bff/current/dist/tools/test-agents.js && -f $SRV/admin-api/current/dist/tools/fixtures.js ]] || { echo 'Test marker or deployed fixture tool missing; deploy and migrate first' >&2; exit 1; }
umask 077
tmp=$(mktemp -d "$LOCAL_ROOT/.fixtures.XXXXXXXX")
trap 'rm -rf "$tmp"' EXIT
for file in local migrator fixtures admin; do
    sops_local --decrypt --input-type dotenv --output-type dotenv "$SECRETS_DIR/$file.env.enc" > "$tmp/$file"
done
{ cat "$ROOT/deploy/sql/runtime-grants.sql" "$ROOT/deploy/sql/admin-runtime-grants.sql"; printf '%s\n' 'GRANT SELECT ON public.test_agents TO app;'; } | run docker exec -i "$PG_CONTAINER" psql -X -v ON_ERROR_STOP=1 -U postgres -d bff
cd "$SRV/bff/current"
set -a
# shellcheck disable=SC1091
source "$tmp/local"
# shellcheck disable=SC1091
source "$tmp/migrator"
# shellcheck disable=SC1091
source "$tmp/fixtures"
set +a
# --reset also invalidates outstanding DMT verification references for fixture senders.
run "$NODE_BIN" dist/tools/test-agents.js "$@"
run docker exec -i "$PG_CONTAINER" psql -X -v ON_ERROR_STOP=1 -U postgres -d bff <<'SQL'
INSERT INTO public.entitlements (agent_id, service_code, enabled)
SELECT agent_id, service, true FROM public.test_agents, unnest(ARRAY['settlement', 'upi', 'pg', 'insurance', 'cms']) AS service WHERE fixture = 'ready'
UNION ALL
SELECT agent_id, 'network', true FROM public.test_agents WHERE fixture IN ('ready', 'distributor')
ON CONFLICT (agent_id, service_code) DO UPDATE SET enabled = EXCLUDED.enabled;
SQL
if [[ ${1:-} == --reset ]]; then
    # Profile details, IIBF review state, referral terms and complaints of fixture agents start empty.
    run docker exec -i "$PG_CONTAINER" psql -X -v ON_ERROR_STOP=1 -U postgres -d bff <<'SQL'
DELETE FROM public.agent_iibf_certificates WHERE agent_id IN (SELECT agent_id FROM public.test_agents);
DELETE FROM public.agent_profiles WHERE agent_id IN (SELECT agent_id FROM public.test_agents);
DELETE FROM public.terms_acceptances WHERE agent_id IN (SELECT agent_id FROM public.test_agents);
DELETE FROM public.support_remarks WHERE ticket_id IN (SELECT id FROM public.support_tickets WHERE agent_id IN (SELECT agent_id FROM public.test_agents));
DELETE FROM public.support_tickets WHERE agent_id IN (SELECT agent_id FROM public.test_agents);
DELETE FROM public.settlement_accounts WHERE agent_id IN (SELECT agent_id FROM public.test_agents);
-- Re-KYC bindings of the seeded fixture reviews (id as in seedKycReviews), so reruns start a new application.
DELETE FROM public.onboarding_bindings WHERE scope IN (
  SELECT 'review:kr_' || left(encode(sha256(convert_to('kyc-review:' || lower(agent_id::text), 'UTF8')), 'hex'), 24)
  FROM public.test_agents
);
-- Reset only the review projections of fictional agents. Keep staff audit entries.
BEGIN;
UPDATE admin.kyc_sync SET cursor = NULL, last_officer_id = NULL, revision = revision + 1 WHERE id = 1;
DELETE FROM admin.kyc_assignments WHERE review_id IN (
  SELECT review_id FROM admin.kyc_reviews WHERE agent_id IN (SELECT agent_id FROM public.test_agents)
);
DELETE FROM admin.kyc_reviews WHERE agent_id IN (SELECT agent_id FROM public.test_agents);
COMMIT;
SQL
fi
# Fixture agents have accepted the terms of use, so sign-in opens the portal (termsVersions in the BFF profile module).
run docker exec -i "$PG_CONTAINER" psql -X -v ON_ERROR_STOP=1 -U postgres -d bff <<'SQL'
INSERT INTO public.terms_acceptances (agent_id, document, version)
SELECT agent_id, 'terms', '2026-11' FROM public.test_agents
ON CONFLICT DO NOTHING;
SQL
if [[ ${1:-} == --reset ]]; then
    run docker exec "$PG_CONTAINER" psql -X -qAt -v ON_ERROR_STOP=1 -U postgres -d bff \
        -c "select coalesce(json_agg(agent_id), '[]'::json) from test_agents" |
        run "$NODE_BIN" --input-type=module -e '
            import { readFileSync } from "node:fs";
            import { loadConfig } from "./dist/platform/config.js";
            import { simulatorControlPaths } from "./dist/core/contract/simulator-control.js";
            const agentIds = JSON.parse(readFileSync(0, "utf8"));
            if (agentIds.length) {
                const config = loadConfig();
                try {
                    const response = await fetch(new URL(simulatorControlPaths.settlementAccountsReset, config.CORE_BASE_URL), {
                        method: "POST",
                        headers: { "Content-Type": "application/json" },
                        body: JSON.stringify({ agentIds }),
                        signal: AbortSignal.timeout(config.CORE_READ_TIMEOUT_MS),
                        redirect: "error",
                    });
                    if (response.status !== 204) throw new Error();
                } catch {
                    console.error("Could not reset fixture settlement accounts in the simulator");
                    process.exitCode = 1;
                }
            }'
fi
# Use a fresh environment so migrator credentials and BFF settings cannot override admin.env.
cd "$SRV/admin-api/current"
run env -i PATH="$PATH" HOME="$HOME" TEST_AUTH_HOST_MARKER="$TEST_AUTH_HOST_MARKER" \
    "$NODE_BIN" --env-file="$tmp/admin" --env-file="$tmp/fixtures" dist/tools/fixtures.js "$@"
