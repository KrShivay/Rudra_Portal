# Authentication threat model — P1.1 / P1.2

Assets: passwords/PINs, session identifiers, encryption keys, agent identity and
entitlements, challenge answers, and append-only audit evidence. Actors: legitimate
agents, anonymous attackers, malicious sibling origins, stolen-cookie holders and
operators. A compromised API host or database owner is outside this slice's defence
boundary; least-privilege deployment and assurance remain required.

Trust boundaries: untrusted browser at `portal.` → TLS/preflight → `api.` BFF;
BFF → private Redis (ephemeral challenges, hashed sessions and rate counters);
BFF → private Postgres (identity, credentials and durable audit). Redis loss logs
agents out; it must never grant access. Only the API sets its host-only cookie.

The checklist uses **OWASP ASVS 4.0.3, level 2** identifiers, including inherited
L1 requirements; this is a scoped mapping, not a claim of full L2 certification.
[Authentication](https://github.com/OWASP/ASVS/blob/v4.0.3/4.0/en/0x11-V2-Authentication.md),
[sessions](https://github.com/OWASP/ASVS/blob/v4.0.3/4.0/en/0x12-V3-Session-management.md),
[access control](https://github.com/OWASP/ASVS/blob/v4.0.3/4.0/en/0x13-V4-Access-Control.md).

| Threat                                      | STRIDE  | Control / acceptance evidence                                                                                                                                                                                                                                                                                                                                                                                                                   | ASVS 4.0.3 L2                           |
| ------------------------------------------- | ------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------- |
| Captcha guessing/replay                     | S, D    | Random challenge ID, Redis GETDEL, 300s default TTL, IP limits; provider interface. The 5-digit image is only baseline friction, not bot resistance; no audio alternative.                                                                                                                                                                                                                                                                      | 2.2.1                                   |
| Password theft/brute force                  | S, I, D | Argon2id (19 MiB, t=2, p=1), failure-only per-IP/mobile Redis budgets, transactional failed-count lockout; no password logging.                                                                                                                                                                                                                                                                                                                 | 2.4.1, 2.2.1                            |
| Stolen/forged sessions                      | S, T, I | 256-bit random IDs, SHA-256(ID + versioned pepper) only in Redis, 15m idle/8–12h absolute, server revocation, Secure/HttpOnly/Lax/host-only cookie.                                                                                                                                                                                                                                                                                             | 3.2.2, 3.2.4, 3.3.1, 3.3.2, 3.4.1–3.4.4 |
| Cross-origin login/logout (CSRF)            | S, T    | Exact credentialed CORS exposing Retry-After/X-Request-ID; required X-Requested-With plus exact Origin on every /v1 write, including login.                                                                                                                                                                                                                                                                                                     | 4.2.2                                   |
| Lockout bypass / victim denial of service   | S, D    | Atomic credential-row lock and bounded lock interval; mobile limits apply to nonexistent accounts too. Recovery/unlock UX P1.2/P1.3.                                                                                                                                                                                                                                                                                                            | 2.2.1                                   |
| Account enumeration                         | I       | Same 401 INVALID_CREDENTIALS for missing, wrong, locked or inactive accounts; dummy Argon2id verification; only internal audit distinguishes reasons.                                                                                                                                                                                                                                                                                           | 2.2.1, 7.4.1                            |
| 2FA bypass                                  | E       | pending_2fa never authorizes protected routes; only the configured factor can activate it, with mfaAt and a rotated ID. Active sessions without factor evidence fail when 2FA is required.                                                                                                                                                                                                                                                      | 2.8.1, 3.7.1                            |
| Session fixation / privilege escalation     | S, E    | Revoke prior ID on password login; rotate API revokes old ID and preserves absolute deadline on privilege change; current status/role/2FA checked on /me. Stale /me 401 responses never write cookies, protecting newer rotated sessions; explicit logout clears the cookie. Future privilege writers must call it.                                                                                                                             | 3.2.1, 3.3.4, 4.1.1                     |
| Auth event repudiation                      | R       | Durable audit of success, rejection, challenge issue, expiry and logout; denial hooks cover validation/CORS/CSRF errors under a shared Redis audit budget (100/minute by default); 429s are omitted and rate limiting precedes CSRF; anonymous cookie-free GET /me 401s are omitted, and login outcomes are recorded once. No raw mobile, secrets or token in metadata.                                                                         | 7.1.1, 7.2.1                            |
| Android money write tampering / spoofed fix | S, T    | Play Integrity is off by default. If on, a token (`X-Integrity`) on Android money writes binds to `rd-integrity-v1` canonical request hash (method, path, `Idempotency-Key`, raw body SHA-256, `X-Geo`), single-use in Redis, token age ≤ 120 s, plus location checks (explicit `real\|mock` flag, accuracy, age, India bounds, travel), recorded only; mocks refused. Modes `off`, `log_only`, `enforce`; audited bypass; tokens never stored. | 1.1.4, 7.1.1, 10.2.1                    |

The BFF and shared client use the neutral `X-Requested-With: portal` value.
Public ACCOUNT_LOCKED/ACCOUNT_DISABLED codes are deliberately not emitted before
authentication because they would disclose existence; audit stores those reasons.

Audit availability: migration 0003 adds an append-only default partition. A daily
migrator-only timer provisions current + three future months; missed maintenance
cannot turn an uncovered audit timestamp into an auth failure. Database outages
still fail closed. Monitor fallback usage and maintenance failures.

## Implemented P3a.1 and P3a.2 controls

- Login uses a password followed by SMS OTP or PIN. First-login setup requires
  separate PIN and TPIN values. Each money write verifies its own TPIN, including
  idempotent retries. TOTP and the reusable money step-up window were removed.
- Newly issued back-office temporary passwords expire after 24 hours by default
  (`TEMP_CREDENTIAL_TTL_HOURS`, 1–168). Login reveals expiry only after verifying
  the password and audits the denial as `temporary_expired`. A successful password
  replacement clears the deadline. Agent password reset by support issues a new
  deadline. Migration 0031 leaves existing credentials with a null deadline.
- A password being set (agent first-login setup, change and recovery; staff
  change and first-admin bootstrap) must be 8–20 code points of the string as
  hashed, with at least one ASCII letter and one digit; symbols are optional
  (owner decision AUTH-2, 23 Dec 2026). Login and current-password inputs accept
  up to 1024 units, so older longer passwords keep working with no forced reset.
  Web password fields refuse paste and drop. The shorter maximum, composition
  rule and paste block are accepted risks against ASVS 2.1.1, 2.1.2, 2.1.9 and
  2.1.11; the blocklist, lockout, captcha, second factor and Argon2id remain.
- Agent password change and recovery, staff password change, and first-admin
  bootstrap check new passwords against an offline blocklist of common passwords
  and predictable variants. The policy also rejects account details and long
  repeated or sequential runs. Comparison uses a normalized copy. Argon2id receives
  the password as entered. A recovery policy rejection leaves the reset token usable.
- Password lockout is five failures for one hour. PIN and TPIN lock after three
  wrong entries in one IST day and require support unlock. Argon2id hashing and
  verification run before taking Postgres row locks. Login rechecks the account
  and password hash under lock. Factor operations recheck the generation and
  relevant hashes under lock. Lockout decisions and counter updates use the
  locked row, including the IST day at the time of the decision. Credential
  changes increment the generation and rotate the current session. Other
  sessions become invalid.
- `GET /portal/auth/v1/me` and protected routes share the session, active profile, and
  credential-generation checks. A valid pending login gets `TWO_FACTOR_REQUIRED`.
  After factor verification, `/me` returns any required setup steps in the
  profile so the shell can complete them.
- Redis binds OTP challenges to a session or the recovery mobile and purpose.
  Each flow allows three sends, three tries per OTP and six wrong entries total.
  Recovery proofs share the six-entry budget. Password recovery also uses the
  shared per-agent and per-IP factor budgets. Wrong TPIN entries count toward
  its daily lock. Web PIN and PAN/DOB checks are read-only. The reset token is
  single-use. Both recovery flows revoke web sessions by changing credential
  generation and invalidating the Redis session index. Password recovery also
  revokes app sessions and the app device binding, and resets the app PIN for
  setup. The credential transaction clears push registrations. A password
  recovery sends push alerts to the retired registrations and queues an SMS
  alert. TPIN re-setup after a support reset also clears push registrations.
  Password recovery uses dummy factor and HMAC checks for missing accounts and
  the same public rejection responses and quota thresholds.
- Password recovery requires SMS OTP, the web PIN or TPIN, and PAN or date of birth.
  Web and app share the OTP and reset budgets. After a reset, the TPIN money
  guard reads the last reset time and the current global cooling-off setting.
  It refuses submits until the window closes and returns its end time. The
  default is 24 hours. Audited back-office admin changes take effect on the
  next submit, including for earlier resets.
  PIN recovery requires a pending password session, SMS OTP, and TPIN, PAN, or
  date of birth. The identity proofs are weak secrets used only with OTP and an
  additional secret. PAN and date of birth are stored as versioned HMACs.
- PIN changes and resets compare the new PIN to the TPIN only after verifying the current PIN or recovery proof. Matches use the shared per-IP and per-agent factor failure budgets.
- TPIN change uses SMS OTP in an active session. A SIM swap combined with a stolen
  session could enable a change. An immediate alert and a six-hour money
  cooldown reduce the risk. TPIN re-setup after support reset uses the same controls.
- Security alerts cover new-device sign-ins, wrong attempts, factor locks and TPIN
  changes. Only agents with registered FCM tokens receive them. Wrong attempts
  are coalesced by agent and factor for 15 minutes. Push delivery failures do not
  change the authentication outcome.

The logout body uses optional `{deviceId}` rather than a new device cookie: this
preserves existing empty-body logout clients and adds no cookie lifecycle. P1.3
must send its current device ID on logout and register the destination after login.
Logout records the agent ID in the audit event when the session is available.
Device IDs are notification routing signals, never authentication proof. Transfer
of a token or device follows the explicitly requested latest-active-agent policy.
Queue delivery uses current tokens; a send already in flight cannot be recalled.

Fake SMS/push providers log only masked destination/event metadata, and refuse
production delivery. Real SMS/Firebase credentials and transport, delivery-failure
handling and invalid FCM token cleanup remain open. Uniform recovery latency must be reassessed when
the real SMS sender is introduced. Short-lived OTP challenges can expire during
a data-key switch. Keep prior identity peppers available while stored proofs use
them.

Production acceptance includes
vendor captcha/accessibility evaluation, TLS/browser smoke against real subdomains,
full ASVS L2 review, ZAP, external penetration testing and compliance (P5).

## Applicant bearer tokens (P8 onboarding)

Onboarding applicants have no agent account, so `/sdk/onboarding/v1` has its own
credential. The threats and controls:

- **Proof of control.** SMS OTP to the mobile (shared per-flow limits and lockout:
  3 sends, 3 tries, 6 wrong entries, 15 minutes), bound to the mobile. Per-IP and
  per-mobile quotas apply to starts and verifies. A locked flow also rejects the
  right code. A mobile that already belongs to an agent cannot start a new
  application; re-KYC needs the registered agent's OTP and that agent's own review.
- **Token.** `oa_` plus 256 random bits, sent as `Authorization: Bearer` (no cookie,
  so no CSRF pair and no ambient authority). Redis keeps only its SHA-256 with
  `{applicationId, mobile HMAC}`, a 15 minute sliding idle TTL and a 2 hour absolute
  limit. `POST /sdk/onboarding/v1/logout` revokes it. A token reaches one application.
- **Isolation.** Agent routes answer 401 `APPLICANT_TOKEN_NOT_ACCEPTED` to any
  `oa_` bearer, and onboarding routes accept nothing but the bearer (agent cookies
  are ignored). Applicants cannot read other applications or documents: every
  Core call and file lookup uses the token's application ID.
- **Data.** Aadhaar number and OTP pass through to Core and are not logged, stored or
  audited. Documents are inspected and sealed with the data keyring. Audit rows
  have no actor and no PII. The email OTP and wallet/eSign redirects follow the same
  limits and allowlists as other flows.
- **Approved applicants.** The BFF provisions an account from the authenticated
  Core decision feed. The temporary password is random, stored as an Argon2id
  hash, and sent to the approved mobile via the worker sender. The pending outbox
  holds a sealed copy until delivery completes. Audit records contain opaque IDs.
  The credential expires after `TEMP_CREDENTIAL_TTL_HOURS`. Login requires the
  usual second factor, then password replacement, PIN, and six-digit TPIN setup.
  Core re-KYC decisions leave the portal credentials intact. The applicant bearer
  cannot exchange for an agent session or read the password. SMS still depends on
  control of the mobile number, including protection against SIM swaps.
- **Residual risk.** SMS pumping stays bounded only by the quotas. The mobile OTP is
  the only identity proof until a real partner check completes at review. Device
  attestation is future work (see ARCHITECTURE_V2).
