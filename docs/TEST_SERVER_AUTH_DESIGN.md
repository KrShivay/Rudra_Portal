# Test-server authentication design — approved and implemented

Scope: test-server fixture authentication, approved 17 November 2026 with the
two additions below. The auth screens shipped separately. Follow the
[operator runbook](../deploy/RUNBOOK.md#test-server-auth-test-server-only) for
setup and the project plan for server acceptance.

Additions at approval: the Playwright SSH key is restricted to the inbox helper
(`command=...,restrict`, one sudoers rule), and test auth also requires the host
marker `/etc/rudra-test-auth`. Production domains are not chosen yet (item 15),
so a host marker replaces the proposed domain check: copying the test env file to
another server still cannot enable test auth.

## Environment gate

Keep NODE_ENV=production on deployed servers. Introduce DEPLOY_ENV and an explicit
TEST_AUTH_ENABLED=false default. The test-inbox sender and provisioning command
require DEPLOY_ENV=test plus TEST_AUTH_ENABLED=true; incompatible combinations
fail startup. Real production retains unavailable SMS until a real adapter exists.
Use a dedicated test database and Redis instance, not the production data stores.

## SMS and Playwright access

The test sender delivers only to registered fictional fixture agents. Extend the
internal sender call with the existing challenge ID, then store the code under
`test-sms:<challengeId>` in private Redis with at most the OTP lifetime. Never
log codes or include them in API responses. Delivery to any other number fails.
Playwright takes the challenge ID from the normal response and obtains the code
through an SSH-invoked server helper using atomic GETDEL. Restrict the helper to
the inbox key prefix and test environment; no public OTP/debug HTTP route.
All captcha, OTP, cooldown, failure, lockout and recovery checks stay active.

## Fixture provisioning

Add a dedicated operator CLI, packaged with the BFF, guarded by the same two
settings. Use a small reviewed manifest of fictional mobiles and scenarios
(first-login, ready, pin-locked, tpin-cooldown, disabled), with credentials supplied through the
test secret file. A small additive test-agent registry identifies owned fixtures.
Create fixtures transactionally; refuse a mobile already owned by an unmarked
agent. Reruns leave existing fixtures unchanged unless an explicit reset is passed.
Reset only registered fixtures, increment credential generation, revoke their
sessions and remove their test-inbox records and agent/mobile-scoped auth quotas. Never globally flush Redis or reset
unrelated accounts. Log fixture identifiers and actions only, without secrets.

## Acceptance

Container tests cover environment gates, nonfixture delivery refusal, inbox TTL
and single consumption, provisioning conflicts/idempotence and scoped reset.
Regenerate the contract/client if public routes or responses change. Document
server setup and SSH helper use, then demonstrate a normal HTTP OTP/recovery flow
against production-mode BFF with the enabled test sender. Run the
[auth browser tests](V2_FRONTEND.md#auth-browser-tests) on the provisioned server.
