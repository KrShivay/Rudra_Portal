# OWASP ASVS 4.0.3 Level 2 checklist

Scope covers the v2 agent portal and its remotes, BFF, admin web, admin API, and the deployment controls at their boundaries. Core internals, the simulator, legacy apps and Android are outside scope. The checklist includes every requirement marked Level 2 in the [OWASP 4.0.3 requirement inventory](https://github.com/OWASP/ASVS/blob/v4.0.3/4.0/docs_en/OWASP%20Application%20Security%20Verification%20Standard%204.0.3-en.csv).

This is a source review. Test references point to existing coverage. Deployed controls and production settings require separate verification before sign-off.

| Met | Partial | Not met | N/A | Total |
| --- | ------- | ------- | --- | ----- |
| 70  | 136     | 15      | 32  | 253   |

**Met** means the applicable requirement has direct source evidence within scope. **Partial** means coverage is incomplete or needs runtime evidence. **Not met** means the review identified a missing control. **N/A** means the requirement's feature or technology is absent.

## Priority gaps

| Severity | Gap                                                                                                                          | Proposed fix                                                                                                                    | ASVS                          |
| -------- | ---------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------- | ----------------------------- |
| High     | Staff authentication is password-only. Privileged staff can reset credentials and decide credit requests.                    | Enforce phishing-resistant MFA for staff and require recent authentication or independent approval for sensitive actions.       | 2.3.2, 4.3.1, 4.3.3           |
| High     | Agent out-of-band authentication relies on SMS and production SMS delivery is pending.                                       | Offer a stronger independent factor, complete production delivery and test recovery and alert behavior.                         | 2.2.2, 2.5.6, 2.7.1, 2.7.4    |
| High     | Production Core transport now requires HTTPS with mutual TLS (BFF refuses to start otherwise); deployed evidence is pending. | Agree certificates and rotation with the Java team, verify the deployed handshake, and cover the other protected data services. | 1.2.2, 1.9.1, 1.9.2, 9.2.2    |
| High     | New credit slips are inspected and encrypted before storage. Existing plaintext slips can be re-sealed.                      | Verify deployed attachment delivery, backup and volume encryption for existing rows, and malware scanning coverage.             | 1.12.2, 6.1.3, 12.2.1, 12.4.2 |
| Medium   | Security metrics, alerts, a release SBOM and an advisory gate are in place. Our logger writes and rotates server log files.  | Logs stay on the server without central forwarding. Frontend logs are out of scope (item 15).                                   | 1.7.2                         |

## Owner-accepted risks (23 Dec 2026)

The owner accepted these gaps for now. The rows below keep their status; this list records the decision.

- **Staff authentication stays password-only** (no staff MFA): 2.3.2, 4.3.1, 4.3.3.
- **SMS stays the only agent out-of-band factor**: 2.2.2, 2.7.1, 2.7.4.
- **Recovery keeps PAN or date of birth** as a knowledge proof: 2.5.2.
- **6-digit OTP** (about 19.93 bits): 2.7.6.
- **No support-assisted reset proofing yet** (no support reset flow): 2.5.7.
- **No separate hashing secret (pepper)**: 2.4.5.
- **Password policy AUTH-2** (8–20, letter + digit, paste blocked): 2.1.1, 2.1.2, 2.1.9, 2.1.11 (these four rows are Not met).
- **Image captcha AUTH-3** has no audio alternative.

Decided the other way: temporary passwords go to the owner by email and SMS, not to staff screens (AUTH-5, closes 2.5.1); single-session binding becomes an admin setting, off by default (AUTH-4); per-device sign-out is a to-do (AUTH-6, 3.3.4).

## V1 Architecture, design and threat modeling

| ID     | Status  | Evidence                                          | Assessment and gap                                                                                                                                       |
| ------ | ------- | ------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1.1.1  | Partial | [CI and build gates](#evidence-ci)                | Automated verification exists. Document security gates from design through release and evidence of review.                                               |
| 1.1.2  | Partial | [Auth threat model](#evidence-threat)             | Auth has a threat model. Require a recorded assessment for each security-relevant change.                                                                |
| 1.1.3  | Partial | [Architecture and plan](#evidence-arch)           | Feature decisions describe constraints. Tie each story to authorization and abuse acceptance criteria.                                                   |
| 1.1.4  | Partial | [Architecture and plan](#evidence-arch)           | Trust boundaries and main data flows are documented. Add staff, reporting and support data-flow diagrams.                                                |
| 1.1.5  | Partial | [Architecture and plan](#evidence-arch)           | Core and notifications are described. Review production provider and RD-device boundaries.                                                               |
| 1.1.6  | Partial | [Server security and tests](#evidence-sec)        | Central hooks handle cookies, CORS and rate limits. Review per-module authorization and audit consistency.                                               |
| 1.1.7  | Partial | [CI and build gates](#evidence-ci)                | Engineering gates exist. Publish a secure coding and review checklist tied to those gates.                                                               |
| 1.2.1  | Partial | [Deployment runbook](#evidence-runbook)           | Separate server accounts are documented. Verify deployed identities and developer launchd isolation.                                                     |
| 1.2.2  | Partial | [Core client and config](#evidence-core)          | Roles and application sessions restrict access. Production Core transport requires mutual TLS; certificate issuance and rotation need deployed evidence. |
| 1.2.3  | Partial | [Auth services and tests](#evidence-auth)         | Shared guards and audit cover each API. Staff still uses password-only authentication.                                                                   |
| 1.2.4  | Partial | [Auth threat model](#evidence-threat)             | Agent second factor and recovery have distinct controls. Staff and support paths need comparable assurance.                                              |
| 1.4.1  | Met     | [Guards and access tests](#evidence-access)       | Server guards enforce ownership, agent entitlements and staff permissions.                                                                               |
| 1.4.4  | Partial | [Guards and access tests](#evidence-access)       | Shared guards exist within each trust boundary. Review complete route coverage and exceptions.                                                           |
| 1.4.5  | Met     | [Guards and access tests](#evidence-access)       | Agent entitlements and ownership complement role-derived staff permissions.                                                                              |
| 1.5.1  | Partial | [Contracts and API setup](#evidence-contracts)    | Schemas specify data shapes. Document legal handling requirements for each sensitive field.                                                              |
| 1.5.2  | Partial | [Contracts and API setup](#evidence-contracts)    | JSON is parsed and checked by schemas. Verify all binary and XML parser boundaries.                                                                      |
| 1.5.3  | Met     | [API setup and HTTP tests](#evidence-http)        | Trusted Fastify handlers validate input independently of clients.                                                                                        |
| 1.5.4  | Partial | [Client rendering and cache](#evidence-ui)        | React encodes text and APIs serialize JSON. Review PDF, URL and device-specific output.                                                                  |
| 1.6.1  | Partial | [Deployment runbook](#evidence-runbook)           | Rotation procedures exist. Document key inventory, lifetime, custody and destruction.                                                                    |
| 1.6.2  | Partial | [Deployment runbook](#evidence-runbook)           | SOPS protects env files at rest. Services receive usable secrets in environment variables.                                                               |
| 1.6.3  | Partial | [Crypto and key custody](#evidence-crypto)        | Versioned readers support rotation. Verify re-encryption and recovery for each persisted data class.                                                     |
| 1.6.4  | Met     | [Frontend release config](#evidence-frontend)     | Client configuration uses public deployment values and server-issued browser sessions.                                                                   |
| 1.7.1  | Partial | [Loggers and edge logging](#evidence-logs)        | APIs emit structured logs. Edge access and audit records use separate formats and need shared correlation.                                               |
| 1.7.2  | Partial | [Metrics and audit](#evidence-ops)                | Our logger rotates server log files on the host. Central forwarding and frontend logging are out of scope (item 15).                                     |
| 1.8.1  | Partial | [Auth threat model](#evidence-threat)             | Auth factors and identity proofs are identified. Add an inventory for slips, reports and device data.                                                    |
| 1.8.2  | Partial | [Crypto and key custody](#evidence-crypto)        | Some fields are sealed. Define classification rules for retention, access and handling of all copies.                                                    |
| 1.9.1  | Partial | [TLS and HSTS](#evidence-tls)                     | Edge TLS exists. Internal Core, database and Redis traffic need deployment evidence.                                                                     |
| 1.9.2  | Partial | [Core client and config](#evidence-core)          | Browser TLS authenticates the edge; production Core calls require verified mutual TLS. Verify deployed peer identities.                                  |
| 1.10.1 | Partial | [CI and build gates](#evidence-ci)                | Git and PR verification supply traceability. Mandatory ticket association and branch controls need evidence.                                             |
| 1.11.1 | Met     | [Architecture and plan](#evidence-arch)           | Architecture documents portal, remotes, APIs, storage, workers and Core ownership.                                                                       |
| 1.11.2 | Partial | [Money routes and tests](#evidence-money)         | Row locks, Redis scripts and idempotency protect tested operations. Complete cross-service concurrency review.                                           |
| 1.12.2 | Partial | [Slip routes and storage tests](#evidence-slips)  | New slips are inspected before storage. Staff downloads are session-bound sandboxed attachments with nosniff. Verify deployed delivery.                  |
| 1.14.1 | Partial | [Deployment runbook](#evidence-runbook)           | Separate local ports, roles and origins exist. Verify production reachability and network rules.                                                         |
| 1.14.2 | Partial | [Release scripts and tests](#evidence-deployment) | Releases transfer over SSH and pin asset paths. Verify signed artifact manifests before activation.                                                      |
| 1.14.3 | Partial | [CI and build gates](#evidence-ci)                | CI gates v2 production dependency advisories; triage and remediate findings.                                                                             |
| 1.14.4 | Partial | [CI and build gates](#evidence-ci)                | CI validates deployment artifacts. Add a rendered production smoke gate.                                                                                 |
| 1.14.5 | Partial | [Deployment runbook](#evidence-runbook)           | Loopback and separate roles limit exposure. Verify service-level sandboxing and isolation in production.                                                 |
| 1.14.6 | Met     | [Frontend release config](#evidence-frontend)     | Portal and staff clients use React and browser APIs.                                                                                                     |

## V2 Authentication

| ID     | Status  | Evidence                                         | Assessment and gap                                                                                                                        |
| ------ | ------- | ------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------- |
| 2.1.1  | Not met | [Password routes and tests](#evidence-passwords) | Owner-accepted (23 Dec 2026): new passwords need only 8 code points (AUTH-2).                                                             |
| 2.1.2  | Not met | [Password routes and tests](#evidence-passwords) | Owner-accepted (23 Dec 2026): setters cap new passwords at 20 code points. Login and current-password inputs allow up to 1024 units.      |
| 2.1.3  | Met     | [Password routes and tests](#evidence-passwords) | Password strings pass directly to Argon2id.                                                                                               |
| 2.1.4  | Met     | [Password routes and tests](#evidence-passwords) | Server setters accept any printable character, counted as code points; control characters are rejected.                                   |
| 2.1.5  | Met     | [Password routes and tests](#evidence-passwords) | Both APIs expose password change and have flow tests.                                                                                     |
| 2.1.6  | Met     | [Password routes and tests](#evidence-passwords) | Normal change validates the current password and accepts the replacement.                                                                 |
| 2.1.7  | Partial | [Password routes and tests](#evidence-passwords) | New passwords are screened against an offline blocklist. Checking existing passwords at login remains open.                               |
| 2.1.8  | Partial | [Password screens](#evidence-authui)             | Web password forms give a text hint on rule and length, not a scored meter. Server blocklist decides.                                     |
| 2.1.9  | Not met | [Password routes and tests](#evidence-passwords) | Owner-accepted (23 Dec 2026): new passwords need at least one ASCII letter and one digit.                                                 |
| 2.1.10 | Met     | [Password routes and tests](#evidence-passwords) | Forced initial/reset change is implemented. The ordinary change paths impose no history or periodic rotation.                             |
| 2.1.11 | Not met | [Password screens](#evidence-authui)             | Owner-accepted (23 Dec 2026): web password fields refuse paste and drop. Typing and password-manager autofill still work.                 |
| 2.1.12 | Met     | [Password screens](#evidence-authui)             | Every web password field (sign-in, setup, change, recovery, admin, KYC) has a show/hide toggle, with specs.                               |
| 2.2.1  | Partial | [Auth services and tests](#evidence-auth)        | Login limits and lockouts have tests. Verify configured limits and resistance to account lockout abuse in deployment.                     |
| 2.2.2  | Partial | [OTP store and tests](#evidence-otp)             | SMS is secondary and rate-limited. Add a stronger independent factor and production delivery evidence.                                    |
| 2.2.3  | Partial | [Notifications](#evidence-alerts)                | Agent push covers some credential events and devices. Cover all users, resets and staff security events.                                  |
| 2.3.1  | Met     | [Temporary credentials](#evidence-temporary)     | New temporary passwords use a CSPRNG, expire after 24 hours by default (1–168 hours), and force change.                                   |
| 2.3.2  | Not met | [Auth threat model](#evidence-threat)            | Add a staff phishing-resistant factor and assess agent enrollment of user-managed authenticators.                                         |
| 2.3.3  | N/A     | [OTP store and tests](#evidence-otp)             | No renewable time-bound enrolled authenticators. SMS codes are per challenge.                                                             |
| 2.4.1  | Met     | [Password hashing](#evidence-hash)               | Both APIs use salted Argon2id.                                                                                                            |
| 2.4.2  | Met     | [Password hashing](#evidence-hash)               | Native Argon2id generates and encodes per-hash salts.                                                                                     |
| 2.4.3  | N/A     | [Password hashing](#evidence-hash)               | Argon2id is used on both surfaces.                                                                                                        |
| 2.4.4  | N/A     | [Password hashing](#evidence-hash)               | Argon2id is used on both surfaces.                                                                                                        |
| 2.4.5  | Not met | [Password hashing](#evidence-hash)               | Add a separately protected verifier secret if required by the chosen ASVS profile.                                                        |
| 2.5.1  | Met     | [Temporary credentials](#evidence-temporary)     | Temporary passwords go only to the account owner by email and SMS (AUTH-5), expire and force a change at first login.                     |
| 2.5.2  | Partial | [Auth threat model](#evidence-threat)            | Recovery uses SMS OTP, web PIN or TPIN, and PAN or date of birth. PAN and DOB remain weak knowledge proofs.                               |
| 2.5.3  | Met     | [Password hashing](#evidence-hash)               | Recovery sets a replacement and stored passwords are one-way hashes.                                                                      |
| 2.5.4  | Partial | [Temporary credentials](#evidence-temporary)     | Named users are provisioned and fixtures are gated. Verify no shared or fixture accounts in production.                                   |
| 2.5.5  | Partial | [Notifications](#evidence-alerts)                | Agent password recovery sends SMS and push alerts. Verify delivery with production providers and coverage of staff resets.                |
| 2.5.6  | Partial | [OTP store and tests](#evidence-otp)             | Single-use recovery revokes web sessions, app sessions and the app device binding. SMS delivery and staff recovery assurance remain gaps. |
| 2.5.7  | Partial | [Auth threat model](#evidence-threat)            | Agent recovery combines multiple proofs. Define equivalent identity proofing for support-assisted resets.                                 |
| 2.6.1  | N/A     | [OTP store and tests](#evidence-otp)             | No pre-issued recovery code list. One-time recovery grants are tracked under recovery.                                                    |
| 2.6.2  | N/A     | [OTP store and tests](#evidence-otp)             | No pre-issued recovery secrets.                                                                                                           |
| 2.6.3  | N/A     | [OTP store and tests](#evidence-otp)             | No pre-issued recovery secrets.                                                                                                           |
| 2.7.1  | Not met | [OTP store and tests](#evidence-otp)             | SMS is the default out-of-band factor. Offer phishing-resistant authentication first.                                                     |
| 2.7.2  | Met     | [OTP store and tests](#evidence-otp)             | Config caps SMS OTP at 300 seconds and Redis enforces expiration.                                                                         |
| 2.7.3  | Met     | [OTP store and tests](#evidence-otp)             | Binding and atomic consumption enforce original flow and single use.                                                                      |
| 2.7.4  | Not met | [OTP store and tests](#evidence-otp)             | SMS has no secure independent-channel assurance. Production SMS transport is pending.                                                     |
| 2.7.5  | Met     | [OTP store and tests](#evidence-otp)             | Redis stores an HMAC digest of the code. Test inbox is independently gated.                                                               |
| 2.7.6  | Partial | [OTP store and tests](#evidence-otp)             | Six CSPRNG digits provide about 19.93 bits. Verify the strict 20-bit threshold with the owner.                                            |
| 2.8.1  | N/A     | [OTP store and tests](#evidence-otp)             | No enrolled time-based OTP generator. SMS challenge lifetime is covered in V2.7.                                                          |
| 2.8.2  | N/A     | [OTP store and tests](#evidence-otp)             | No enrolled time-based OTP keys.                                                                                                          |
| 2.8.3  | N/A     | [OTP store and tests](#evidence-otp)             | No enrolled time-based OTP generation or verification.                                                                                    |
| 2.8.4  | N/A     | [OTP store and tests](#evidence-otp)             | No enrolled time-based OTP generator.                                                                                                     |
| 2.8.5  | N/A     | [OTP store and tests](#evidence-otp)             | No enrolled time-based OTP token.                                                                                                         |
| 2.8.6  | N/A     | [OTP store and tests](#evidence-otp)             | No physical OTP generators.                                                                                                               |
| 2.9.1  | N/A     | [Auth services and tests](#evidence-auth)        | No cryptographic challenge-response authenticator is deployed.                                                                            |
| 2.9.2  | N/A     | [Auth services and tests](#evidence-auth)        | No cryptographic authenticator challenge is used.                                                                                         |
| 2.9.3  | N/A     | [Auth services and tests](#evidence-auth)        | No cryptographic authenticator protocol is implemented.                                                                                   |

## V3 Session management

| ID    | Status  | Evidence                                       | Assessment and gap                                                                                                                             |
| ----- | ------- | ---------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| 3.1.1 | Met     | [Session stores and tests](#evidence-sessions) | Browser session tokens use cookies. Credit download grants are scoped separately under V13.1.3.                                                |
| 3.2.1 | Met     | [Session stores and tests](#evidence-sessions) | Agent and staff authentication rotate session identifiers.                                                                                     |
| 3.2.2 | Met     | [Session stores and tests](#evidence-sessions) | Both stores issue 32 random bytes per identifier.                                                                                              |
| 3.2.3 | Met     | [Session stores and tests](#evidence-sessions) | Browser session identifiers use host-only protected cookies.                                                                                   |
| 3.2.4 | Met     | [Session stores and tests](#evidence-sessions) | Both stores use Node crypto randomBytes.                                                                                                       |
| 3.3.1 | Partial | [Session stores and tests](#evidence-sessions) | Logout and Redis expiry revoke authentication. Verify browser history behavior for every sensitive screen.                                     |
| 3.3.3 | Met     | [Auth services and tests](#evidence-auth)      | Credential changes or recovery invalidate other sessions using credential generations.                                                         |
| 3.3.4 | Not met | [Session stores and tests](#evidence-sessions) | Add a session and device list with reauthenticated revocation.                                                                                 |
| 3.4.1 | Met     | [Session stores and tests](#evidence-sessions) | Both session cookies set Secure.                                                                                                               |
| 3.4.2 | Met     | [Session stores and tests](#evidence-sessions) | Both session cookies set HttpOnly.                                                                                                             |
| 3.4.3 | Met     | [Session stores and tests](#evidence-sessions) | Agent uses Lax and staff uses Strict.                                                                                                          |
| 3.4.4 | Met     | [Session stores and tests](#evidence-sessions) | Both use `__Host-` names, root path and no Domain.                                                                                             |
| 3.4.5 | N/A     | [Session stores and tests](#evidence-sessions) | APIs use separate hosts and `__Host-` cookies, with no shared-host app scope.                                                                  |
| 3.5.1 | N/A     | [Session stores and tests](#evidence-sessions) | No OAuth-linked accounts.                                                                                                                      |
| 3.5.2 | Partial | [Session stores and tests](#evidence-sessions) | Browser auth uses session tokens. One-time bootstrap uses a configured static bearer secret.                                                   |
| 3.5.3 | N/A     | [Session stores and tests](#evidence-sessions) | Sessions are server-side Redis records.                                                                                                        |
| 3.7.1 | Partial | [Money routes and tests](#evidence-money)      | Full sessions and TPIN protect transaction creates. Credit requests and staff decisions use distinct authorization without fresh verification. |

## V4 Access control

| ID    | Status  | Evidence                                    | Assessment and gap                                                                                                                      |
| ----- | ------- | ------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------- |
| 4.1.1 | Met     | [Guards and access tests](#evidence-access) | Both APIs apply trusted service-layer authorization.                                                                                    |
| 4.1.2 | Met     | [Guards and access tests](#evidence-access) | Guards read role, entitlement and ownership from server data and privileged admin routes manage changes.                                |
| 4.1.3 | Partial | [Guards and access tests](#evidence-access) | Role and ownership checks have tests. Complete route-by-role review and evaluate separated approvals.                                   |
| 4.1.5 | Met     | [Guards and access tests](#evidence-access) | Guard failures reject access and generic handlers map dependency failures.                                                              |
| 4.2.1 | Partial | [Guards and access tests](#evidence-access) | Cross-agent credit and cross-session slip tests exist. Extend ownership tests to the full contract.                                     |
| 4.2.2 | Partial | [Server security and tests](#evidence-sec)  | Exact Origin plus a custom header protect browser writes. Bootstrap has its own bearer guard and needs deployment disablement evidence. |
| 4.3.1 | Not met | [Auth services and tests](#evidence-auth)   | Staff login is password-only. Require MFA before production.                                                                            |
| 4.3.2 | Partial | [nginx templates](#evidence-edge)           | Dotfile rules and no explicit autoindex help. Verify release allowlists and denied metadata on all hosts.                               |
| 4.3.3 | Partial | [Money routes and tests](#evidence-money)   | TPIN, cooldown and differentiated staff roles exist. Evaluate dual approval for high-impact staff actions.                              |

## V5 Validation, sanitization and encoding

| ID     | Status  | Evidence                                         | Assessment and gap                                                                                                     |
| ------ | ------- | ------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------- |
| 5.1.1  | Partial | [API setup and HTTP tests](#evidence-http)       | Schemas separate body, path and query. Add duplicate-parameter tests at nginx and Fastify.                             |
| 5.1.2  | Met     | [Guards and access tests](#evidence-access)      | Writes map allowed fields into service and repository operations.                                                      |
| 5.1.3  | Partial | [Contracts and API setup](#evidence-contracts)   | Most user fields have limits and shape checks. Review forwarded headers, file metadata and receipt fields.             |
| 5.1.4  | Met     | [Contracts and API setup](#evidence-contracts)   | Zod defines structured input types, patterns and field limits.                                                         |
| 5.1.5  | Partial | [Frontend release config](#evidence-frontend)    | Deployment config validates remote origin and path. Review app redirects and externally opened URLs.                   |
| 5.2.1  | N/A     | [Managed content](#evidence-content)             | Managed banners and notices store text and image references. No rich HTML editor.                                      |
| 5.2.2  | Partial | [Managed content](#evidence-content)             | Content schemas bound plain text. Review all other notes, external references and device data.                         |
| 5.2.3  | N/A     | [Notifications](#evidence-alerts)                | Current notification flows use SMS and push interfaces.                                                                |
| 5.2.4  | Met     | [Frontend release config](#evidence-frontend)    | Application bundles and JSON parsers avoid evaluating user input as code.                                              |
| 5.2.5  | N/A     | [Client rendering and cache](#evidence-ui)       | Runtime views use compiled JSX. No user-editable template language.                                                    |
| 5.2.6  | Partial | [Core client and config](#evidence-core)         | Upstream endpoints come from deployment config. Verify server egress policy and URL handling across integrations.      |
| 5.2.7  | Met     | [Slip routes and storage tests](#evidence-slips) | Upload parsers allow PNG, JPEG and PDF with file structure checks. SVG uploads are rejected.                           |
| 5.2.8  | N/A     | [Managed content](#evidence-content)             | Staff content is rendered as text. No user-defined CSS or expression templates.                                        |
| 5.3.1  | Partial | [Client rendering and cache](#evidence-ui)       | JSX and JSON serialization protect common outputs. Review URLs, log fields and generated receipts.                     |
| 5.3.2  | Partial | [Client rendering and cache](#evidence-ui)       | UI and JSON support Unicode. Verify unusual code points in exports and downloads.                                      |
| 5.3.3  | Partial | [Client rendering and cache](#evidence-ui)       | React escaping protects text. Review URL and DOM sinks and verify CSP in deployment.                                   |
| 5.3.4  | Met     | [Database repositories](#evidence-queries)       | Repositories use Drizzle parameters and bounded query schemas.                                                         |
| 5.3.5  | N/A     | [Database repositories](#evidence-queries)       | Runtime data queries use parameters and ORM predicates.                                                                |
| 5.3.6  | Met     | [API setup and HTTP tests](#evidence-http)       | Native JSON parsing and schema-driven serialization avoid evaluating JSON as source.                                   |
| 5.3.7  | N/A     | [Architecture and plan](#evidence-arch)          | No LDAP integration.                                                                                                   |
| 5.3.8  | Met     | [Slip routes and storage tests](#evidence-slips) | Upload and transaction routes use buffers and service calls, without shelling out with filenames.                      |
| 5.3.9  | Met     | [Slip routes and storage tests](#evidence-slips) | Slips use database IDs and data buffers. Static aliases constrain release and asset paths.                             |
| 5.3.10 | Partial | [RD parser and tests](#evidence-device)          | RD responses use browser XML parsing. Review parser inputs and add malformed-input tests.                              |
| 5.4.1  | Partial | [Dependencies and builds](#evidence-stack)       | Application uses managed Node and browser runtimes. Validate native Argon2 and compression dependency hardening.       |
| 5.4.2  | Met     | [Loggers and edge logging](#evidence-logs)       | Structured log calls use fixed message text and fields.                                                                |
| 5.4.3  | Partial | [Money routes and tests](#evidence-money)        | Limits and integer checks cover critical transaction inputs. Review currency conversion boundaries and maximum totals. |
| 5.5.1  | Partial | [Crypto and key custody](#evidence-crypto)       | Some stored data is sealed. Review integrity of cached and transmitted structured objects.                             |
| 5.5.2  | Partial | [RD parser and tests](#evidence-device)          | Review RD response XML handling for entity parsing and unexpected markup.                                              |
| 5.5.3  | Partial | [API setup and HTTP tests](#evidence-http)       | Fastify schemas check structured data. Exercise raw file and RD parsing paths against malformed content.               |
| 5.5.4  | Met     | [Session stores and tests](#evidence-sessions)   | Session JSON uses native JSON.parse and schema validation.                                                             |

## V6 Stored cryptography

| ID    | Status  | Evidence                                         | Assessment and gap                                                                                                      |
| ----- | ------- | ------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------- |
| 6.1.1 | Partial | [Crypto and key custody](#evidence-crypto)       | Identity proofs use HMAC and selected PII is sealed. Verify storage and backup encryption for all PII.                  |
| 6.1.2 | N/A     | [Architecture and plan](#evidence-arch)          | Portal scope contains no regulated health records. AePS biometric handling has separate review.                         |
| 6.1.3 | Partial | [Slip routes and storage tests](#evidence-slips) | New slips use versioned AES-256-GCM. Staff reads verify SHA-256. Verify backup and volume encryption for existing rows. |
| 6.2.1 | Partial | [Crypto and key custody](#evidence-crypto)       | AES-GCM authenticates ciphertext and errors are mapped. Verify uniform decrypt-failure handling at dependent endpoints. |
| 6.2.2 | Met     | [Crypto and key custody](#evidence-crypto)       | Node crypto and Argon2id provide standard cryptographic primitives.                                                     |
| 6.2.3 | Met     | [Crypto and key custody](#evidence-crypto)       | AES-GCM uses a fresh 96-bit IV per encryption.                                                                          |
| 6.2.4 | Partial | [Crypto and key custody](#evidence-crypto)       | Key versions support rotation. Plan algorithm and parameter migration for stored ciphertext and hashes.                 |
| 6.2.5 | Met     | [Crypto and key custody](#evidence-crypto)       | Reviewed first-party storage primitives use AES-GCM, SHA-256 and Argon2id.                                              |
| 6.2.6 | Met     | [Crypto and key custody](#evidence-crypto)       | Encryption chooses a fresh random IV for each operation.                                                                |
| 6.3.1 | Met     | [OTP store and tests](#evidence-otp)             | Session IDs, challenges, credentials and encryption IVs use Node crypto randomness.                                     |
| 6.3.2 | Met     | [OTP store and tests](#evidence-otp)             | Application-generated random challenges and server request IDs use cryptographic UUID generation.                       |
| 6.4.1 | Partial | [Deployment runbook](#evidence-runbook)          | SOPS and age protect committed configuration. Add lifecycle evidence for runtime credentials.                           |
| 6.4.2 | Not met | [Crypto and key custody](#evidence-crypto)       | Raw keys reach the Node runtime. Evaluate isolated encryption and signing services.                                     |

## V7 Error handling and logging

| ID    | Status  | Evidence                                    | Assessment and gap                                                                                                                                                     |
| ----- | ------- | ------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 7.1.1 | Partial | [Loggers and edge logging](#evidence-logs)  | Redaction and masked audit fields exist. Review edge logging for sensitive path values and download grants.                                                            |
| 7.1.2 | Met     | [Loggers and edge logging](#evidence-logs)  | Request logging omits sensitive payloads. Portal BFF and admin API nginx log `$request_method $uri` without query strings; verified on the local deploy (21 Nov 2026). |
| 7.1.3 | Partial | [Auth services and tests](#evidence-auth)   | Auth outcomes are audited. Verify access, parser and validation denials across all modules.                                                                            |
| 7.1.4 | Partial | [Loggers and edge logging](#evidence-logs)  | Audit records include event times, actors and request IDs. Verify end-to-end correlation with edge logs.                                                               |
| 7.2.1 | Partial | [Auth services and tests](#evidence-auth)   | Agent and staff suites assert auth audit records. Verify coverage of credential recovery, lockouts and session denials.                                                |
| 7.2.2 | Partial | [Guards and access tests](#evidence-access) | Some denials are audited. Verify consistent evidence across staff role and ownership checks.                                                                           |
| 7.3.1 | Partial | [Loggers and edge logging](#evidence-logs)  | Pino JSON encodes structured entries. Review edge log escaping with untrusted URI segments.                                                                            |
| 7.3.3 | Partial | [Loggers and edge logging](#evidence-logs)  | Database roles protect append-only audit rows. Verify retention and access controls on logs and backups.                                                               |
| 7.3.4 | Partial | [Deployment runbook](#evidence-runbook)     | Record production time synchronization and demonstrate cross-service UTC correlation.                                                                                  |
| 7.4.1 | Met     | [API setup and HTTP tests](#evidence-http)  | Errors use problem JSON and request IDs. Unknown failures return generic responses.                                                                                    |
| 7.4.2 | Met     | [API setup and HTTP tests](#evidence-http)  | Both APIs use central error mappers and tests for validation and unexpected errors.                                                                                    |
| 7.4.3 | Met     | [API setup and HTTP tests](#evidence-http)  | Both APIs install final Fastify error and missing-route handlers.                                                                                                      |

## V8 Data protection

| ID    | Status  | Evidence                                         | Assessment and gap                                                                                                                                               |
| ----- | ------- | ------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 8.1.1 | Partial | [nginx templates](#evidence-edge)                | No nginx proxy cache is configured. Review cache keys and sensitive Redis values across modules.                                                                 |
| 8.1.2 | Partial | [Slip routes and storage tests](#evidence-slips) | Sessions and slip grants expire, and orphan slips are pruned. Confirm retention and access for all copies.                                                       |
| 8.1.3 | Partial | [Contracts and API setup](#evidence-contracts)   | Typed requests limit accepted fields. Review redundant headers and form data.                                                                                    |
| 8.1.4 | Partial | [Metrics and audit](#evidence-ops)               | Rate limits and request metrics support detection. Verify abnormal per-user and per-IP alert routing.                                                            |
| 8.2.1 | Partial | [API setup and HTTP tests](#evidence-http)       | Admin sets no-store globally. BFF sets it per module. Add coverage across authenticated responses and errors.                                                    |
| 8.2.2 | Partial | [Client rendering and cache](#evidence-ui)       | Session cookies are protected and client API cache is in memory. Review storage and service worker behavior across remotes.                                      |
| 8.2.3 | Partial | [Client rendering and cache](#evidence-ui)       | Client reset hooks exist. Check session loss, back navigation and open tabs across both clients.                                                                 |
| 8.3.1 | Met     | [Sensitive URLs and edge logs](#evidence-urls)   | Recharge subscriber numbers, DMT sender mobiles and staff slip grants travel in authenticated JSON POST bodies; lookup responses keep `Cache-Control: no-store`. |
| 8.3.2 | Partial | [Guards and access tests](#evidence-access)      | Agents can view reports. Define data export and deletion request handling with retention rules.                                                                  |
| 8.3.3 | Not met | [Client rendering and cache](#evidence-ui)       | Provide a visible privacy notice and record consent where processing requires opt-in.                                                                            |
| 8.3.4 | Partial | [Auth threat model](#evidence-threat)            | Auth and transaction docs cover selected data. Complete a sensitive-data handling inventory.                                                                     |
| 8.3.5 | Partial | [Slip routes and storage tests](#evidence-slips) | Staff slip reads and failed integrity checks are audited. Review coverage for other sensitive reads and exports.                                                 |
| 8.3.6 | Not met | [Crypto and key custody](#evidence-crypto)       | Node strings and buffers can retain secrets. Reduce lifetime and zero mutable sensitive buffers where feasible.                                                  |
| 8.3.7 | Partial | [Crypto and key custody](#evidence-crypto)       | AES-GCM protects sealed fields. Verify coverage and approved encryption for financial and identity data.                                                         |
| 8.3.8 | Partial | [Slip routes and storage tests](#evidence-slips) | Orphan slip cleanup exists. Define retention and deletion schedules for attached slips, reports and backups.                                                     |

## V9 Communications

| ID    | Status  | Evidence                                 | Assessment and gap                                                                                                                                                       |
| ----- | ------- | ---------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 9.1.1 | Partial | [TLS and HSTS](#evidence-tls)            | nginx serves HTTPS and upgrades HTTP. Verify device loopback transport and browser enforcement.                                                                          |
| 9.1.2 | Partial | [TLS and HSTS](#evidence-tls)            | TLS protocol minimum is configured. Test deployed cipher suites and ordering.                                                                                            |
| 9.1.3 | Met     | [TLS and HSTS](#evidence-tls)            | nginx enables only TLS 1.2 and 1.3.                                                                                                                                      |
| 9.2.1 | Partial | [TLS and HSTS](#evidence-tls)            | Server and local CA setup are documented. Validate deployed chains and internal trust.                                                                                   |
| 9.2.2 | Partial | [Core client and config](#evidence-core) | With `DEPLOY_ENV=production` the BFF refuses to start unless Core uses HTTPS with CA, client certificate and key files. Verify deployed connectivity with the Java team. |
| 9.2.3 | Partial | [Core client and config](#evidence-core) | Production Core calls use mutual TLS with server verification. Certificates, rotation and other integrations still need deployed evidence.                               |
| 9.2.4 | Not met | [TLS and HSTS](#evidence-tls)            | TLS template lacks stapling settings. Establish a CA-compatible revocation policy and verify it.                                                                         |

## V10 Malicious code

| ID     | Status  | Evidence                                          | Assessment and gap                                                                                                            |
| ------ | ------- | ------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| 10.2.1 | Partial | [Frontend release config](#evidence-frontend)     | Firebase and external integrations have known purposes. Review production dependency and telemetry behavior.                  |
| 10.2.2 | Partial | [RD parser and tests](#evidence-device)           | Portal policy blocks camera and microphone and allows its own geolocation. Check permission use and minimize RD capabilities. |
| 10.3.1 | N/A     | [Release scripts and tests](#evidence-deployment) | Releases are explicitly activated by deployment tooling. No separate self-updater.                                            |
| 10.3.2 | Partial | [Release scripts and tests](#evidence-deployment) | Manifests pin release URLs. Add verified artifact integrity and establish remote asset trust.                                 |
| 10.3.3 | Not met | [Release scripts and tests](#evidence-deployment) | Require DNS inventory, ownership and expiry checks for production names.                                                      |

## V11 Business logic

| ID     | Status  | Evidence                                   | Assessment and gap                                                                                                      |
| ------ | ------- | ------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------- |
| 11.1.1 | Partial | [Money routes and tests](#evidence-money)  | Session states, setup and TPIN guard critical steps. Exercise all service and staff workflow sequences.                 |
| 11.1.2 | Partial | [Money routes and tests](#evidence-money)  | Auth resend and money rate controls constrain some flows. Assess minimum pacing for other fraud-sensitive operations.   |
| 11.1.3 | Partial | [Money routes and tests](#evidence-money)  | Per-agent money and upload limits exist. Check business limits across service and actor combinations.                   |
| 11.1.4 | Partial | [Server security and tests](#evidence-sec) | Redis rate limits protect BFF and admin login. Add runtime evidence for staff search, export and upload abuse controls. |
| 11.1.5 | Partial | [Money routes and tests](#evidence-money)  | TPIN, amount validation and idempotency cover documented threats. Review fraud limits jointly with Core.                |
| 11.1.6 | Partial | [Money routes and tests](#evidence-money)  | Concurrency tests cover credential locks and idempotency. Add cross-worker coverage for remaining workflows.            |
| 11.1.7 | Partial | [Metrics and audit](#evidence-ops)         | Auth and transaction audit record events. Verify abuse and unusual business activity detection.                         |
| 11.1.8 | Partial | [Metrics and audit](#evidence-ops)         | Push alerts and operational metrics exist. Configure and exercise security alert escalation.                            |

## V12 Files and resources

| ID     | Status  | Evidence                                         | Assessment and gap                                                                                                     |
| ------ | ------- | ------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------- |
| 12.1.1 | Met     | [Slip routes and storage tests](#evidence-slips) | Credit uploads are limited to 1 MiB at the route and nginx edge.                                                       |
| 12.1.2 | N/A     | [Slip routes and storage tests](#evidence-slips) | Uploads do not extract archive formats. PDF processing and viewing need separate review.                               |
| 12.1.3 | Partial | [Slip routes and storage tests](#evidence-slips) | Uploads have per-agent rate limits and orphan cleanup. Add total byte and file-count quotas.                           |
| 12.2.1 | Partial | [Slip routes and storage tests](#evidence-slips) | Before storage, check PNG chunks, JPEG markers and PDF 1.x headers, EOF and blocked names (including PDF hex escapes). |
| 12.3.1 | Met     | [Slip routes and storage tests](#evidence-slips) | Uploads store encrypted buffers by server-assigned database ID, without accepting a filename.                          |
| 12.3.2 | Met     | [Slip routes and storage tests](#evidence-slips) | User file metadata does not select a local path.                                                                       |
| 12.3.3 | Met     | [Slip routes and storage tests](#evidence-slips) | Upload endpoints accept bytes and do not retrieve a submitted file URL.                                                |
| 12.3.4 | Met     | [Slip routes and storage tests](#evidence-slips) | Download names are fixed from the validated content type.                                                              |
| 12.3.5 | Met     | [Slip routes and storage tests](#evidence-slips) | Upload processing uses bounded buffers and database writes without OS commands.                                        |
| 12.3.6 | Partial | [Frontend release config](#evidence-frontend)    | Remote origins are constrained and deploy paths pinned. Verify all script and dependency supply chains.                |
| 12.4.1 | Met     | [Slip routes and storage tests](#evidence-slips) | Uploaded files are stored in Postgres and accessed through a staff session-bound grant.                                |
| 12.4.2 | Partial | [Slip routes and storage tests](#evidence-slips) | Failed in-memory inspection blocks storage. The PDF scan checks raw bytes. General malware scanning remains open.      |
| 12.5.1 | Partial | [nginx templates](#evidence-edge)                | Static locations constrain extension or release path. Verify production maps, metadata and build outputs.              |
| 12.5.2 | Partial | [Slip routes and storage tests](#evidence-slips) | Downloads use MIME allowlists, nosniff and sandbox CSP. Verify browser isolation for PDFs.                             |
| 12.6.1 | Partial | [Core client and config](#evidence-core)         | Upstreams are selected through config. Enforce and verify deployed server egress allowlists.                           |

## V13 API and web services

| ID     | Status  | Evidence                                       | Assessment and gap                                                                                                                         |
| ------ | ------- | ---------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------ |
| 13.1.1 | Partial | [API setup and HTTP tests](#evidence-http)     | APIs use Fastify and Zod, with separate nginx path handling. Test consistent normalization across boundaries.                              |
| 13.1.3 | Met     | [Sensitive URLs and edge logs](#evidence-urls) | The agent BFF and admin API contracts carry subscriber, sender and slip-grant values only in request bodies; edge logs omit query strings. |
| 13.1.4 | Partial | [Guards and access tests](#evidence-access)    | Resource ownership and role checks have tests. Verify complete URI and resource permission coverage.                                       |
| 13.1.5 | Partial | [API setup and HTTP tests](#evidence-http)     | Unsupported file types are handled explicitly. Verify JSON content-type errors for all write endpoints.                                    |
| 13.2.1 | Met     | [Guards and access tests](#evidence-access)    | HTTP methods are explicitly routed and checks bind actions to valid permissions.                                                           |
| 13.2.2 | Met     | [Contracts and API setup](#evidence-contracts) | Zod runtime validators generate the API contract from route schemas.                                                                       |
| 13.2.3 | Met     | [Server security and tests](#evidence-sec)     | Exact Origin, custom headers and host-only SameSite session cookies protect both browser APIs.                                             |
| 13.2.5 | Partial | [API setup and HTTP tests](#evidence-http)     | File uploads allow only registered MIME types. Verify media type handling for all JSON endpoints.                                          |
| 13.2.6 | Partial | [TLS and HSTS](#evidence-tls)                  | Edge TLS protects external calls. Verify use of authenticated TLS for internal service hops.                                               |
| 13.3.1 | N/A     | [Contracts and API setup](#evidence-contracts) | No SOAP service. RD XML parsing is addressed under V5.                                                                                     |
| 13.3.2 | N/A     | [Contracts and API setup](#evidence-contracts) | No SOAP or WS-Security surface.                                                                                                            |
| 13.4.1 | N/A     | [Contracts and API setup](#evidence-contracts) | No GraphQL endpoint or client-defined data expression language.                                                                            |
| 13.4.2 | N/A     | [Contracts and API setup](#evidence-contracts) | No GraphQL layer.                                                                                                                          |

## V14 Configuration

| ID     | Status  | Evidence                                          | Assessment and gap                                                                                                          |
| ------ | ------- | ------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------- |
| 14.1.1 | Partial | [CI and build gates](#evidence-ci)                | Builds and release scripts are repeatable. Verify provenance and signed production artifacts.                               |
| 14.1.2 | Partial | [Dependencies and builds](#evidence-stack)        | Node and native add-ons use prebuilt binaries. Obtain documented build-hardening evidence.                                  |
| 14.1.3 | Partial | [nginx templates](#evidence-edge)                 | Edge and APIs configure limits and security controls. Verify rendered production hardening.                                 |
| 14.1.4 | Partial | [Release scripts and tests](#evidence-deployment) | Deploy and rollback procedures exist. A timed restoration rehearsal remains pending.                                        |
| 14.2.1 | Partial | [CI and build gates](#evidence-ci)                | CI gates high and critical v2 production advisories; triage findings and review dependency updates.                         |
| 14.2.2 | Partial | [Auth services and tests](#evidence-auth)         | Test-auth is gated and bootstrap optional. Prove production absence or disablement of test and provisioning features.       |
| 14.2.3 | N/A     | [Frontend release config](#evidence-frontend)     | First-party releases host executable web assets. Cross-origin remote integrity is assessed in V10.3.                        |
| 14.2.4 | Partial | [Dependencies and builds](#evidence-stack)        | Package lock pins dependencies. Verify registry policy and ongoing maintenance checks.                                      |
| 14.2.5 | Partial | [CI and build gates](#evidence-ci)                | CI retains CycloneDX SBOMs for v2 frontend and APIs; deployment image inventories remain open.                              |
| 14.2.6 | Partial | [Release scripts and tests](#evidence-deployment) | Separate origins and processes limit some exposure. Review dependency sandboxing and process privileges.                    |
| 14.3.2 | Partial | [Auth services and tests](#evidence-auth)         | Test flags have negative tests. Verify production startup arguments, deployment variables and source maps.                  |
| 14.3.3 | Partial | [nginx templates](#evidence-edge)                 | Verify version disclosures at nginx errors and API framework responses.                                                     |
| 14.4.1 | Partial | [API setup and HTTP tests](#evidence-http)        | APIs set JSON/problem types and explicit binary types. Verify content types and charsets across static and error responses. |
| 14.4.2 | Partial | [Slip routes and storage tests](#evidence-slips)  | Slip downloads use attachment disposition with a generic filename. Review applicability to standard API responses.          |
| 14.4.3 | Partial | [nginx templates](#evidence-edge)                 | CSP and frame controls are configured. Review inline style needs and verify deployed policy across release assets.          |
| 14.4.4 | Partial | [nginx templates](#evidence-edge)                 | Templates and Helmet set nosniff. Check nginx-generated responses and location header inheritance.                          |
| 14.4.5 | Partial | [TLS and HSTS](#evidence-tls)                     | HSTS max age is set. Establish a production includeSubDomains policy and validate coverage.                                 |
| 14.4.6 | Met     | [nginx templates](#evidence-edge)                 | Portal, remotes, admin, KYC and both APIs set it. Verify on deployed hosts.                                                 |
| 14.4.7 | Met     | [nginx templates](#evidence-edge)                 | Portal, remote direct pages and staff HTML use frame-ancestors none.                                                        |
| 14.5.1 | Partial | [API setup and HTTP tests](#evidence-http)        | Fastify registers allowed methods. Verify logging and alerting for unexpected methods at both edges.                        |
| 14.5.2 | Met     | [Server security and tests](#evidence-sec)        | Origin checks enforce browser request policy. Identity and authorization are validated separately.                          |
| 14.5.3 | Met     | [Server security and tests](#evidence-sec)        | Both APIs use strict exact-origin CORS allowlists. Remote release assets use the rendered portal origin.                    |
| 14.5.4 | Partial | [nginx templates](#evidence-edge)                 | nginx overwrites forwarding headers and APIs trust loopback. Verify production proxy binding and request-ID handling.       |

## Evidence index

<a id="evidence-ci"></a>

- **CI and build gates** [.github/workflows/verify.yml](../.github/workflows/verify.yml), [package.json](../package.json)

<a id="evidence-threat"></a>

- **Auth threat model** [docs/THREAT_MODEL_AUTH.md](../docs/THREAT_MODEL_AUTH.md), [docs/ARCHITECTURE_V2.md](../docs/ARCHITECTURE_V2.md)

<a id="evidence-arch"></a>

- **Architecture and plan** [docs/ARCHITECTURE_V2.md](../docs/ARCHITECTURE_V2.md)

<a id="evidence-sec"></a>

- **Server security and tests** [bff/src/platform/security.ts](../bff/src/platform/security.ts), [admin/api/src/platform/security.ts](../admin/api/src/platform/security.ts), [admin/api/spec/platform.spec.ts](../admin/api/spec/platform.spec.ts), [bff/spec/auth.spec.ts](../bff/spec/auth.spec.ts)

<a id="evidence-runbook"></a>

- **Deployment runbook** [deploy/RUNBOOK.md](../deploy/RUNBOOK.md), [deploy/local/lib.sh](../deploy/local/lib.sh)

<a id="evidence-core"></a>

- **Core client and config** [bff/src/platform/config.ts](../bff/src/platform/config.ts), [bff/src/core/http-client.ts](../bff/src/core/http-client.ts), [bff/spec/core-tls.spec.ts](../bff/spec/core-tls.spec.ts), [bff/spec/config.spec.ts](../bff/spec/config.spec.ts), [docs/CORE_CONTRACT.md](../docs/CORE_CONTRACT.md)

<a id="evidence-auth"></a>

- **Auth services and tests** [bff/src/modules/auth/service.ts](../bff/src/modules/auth/service.ts), [admin/api/src/modules/auth/service.ts](../admin/api/src/modules/auth/service.ts), [bff/spec/auth-integration.spec.ts](../bff/spec/auth-integration.spec.ts), [admin/api/spec/admin-integration.spec.ts](../admin/api/spec/admin-integration.spec.ts), [bff/spec/test-auth.spec.ts](../bff/spec/test-auth.spec.ts)

<a id="evidence-access"></a>

- **Guards and access tests** [bff/src/modules/transactions/routes.ts](../bff/src/modules/transactions/routes.ts), [admin/api/src/modules/auth/service.ts](../admin/api/src/modules/auth/service.ts), [bff/spec/credit-integration.spec.ts](../bff/spec/credit-integration.spec.ts), [admin/api/spec/admin-integration.spec.ts](../admin/api/spec/admin-integration.spec.ts)

<a id="evidence-contracts"></a>

- **Contracts and API setup** [contracts/bff-api/openapi.json](../contracts/bff-api/openapi.json), [contracts/admin-api/openapi.json](../contracts/admin-api/openapi.json), [bff/src/app.ts](../bff/src/app.ts), [admin/api/src/app.ts](../admin/api/src/app.ts)

<a id="evidence-http"></a>

- **API setup and HTTP tests** [bff/src/app.ts](../bff/src/app.ts), [admin/api/src/app.ts](../admin/api/src/app.ts), [bff/spec/http.spec.ts](../bff/spec/http.spec.ts), [admin/api/spec/platform.spec.ts](../admin/api/spec/platform.spec.ts)

<a id="evidence-ui"></a>

- **Client rendering and cache** [apps/shell/src/auth/screens.tsx](../apps/shell/src/auth/screens.tsx), [admin/web/src/App.tsx](../admin/web/src/App.tsx), [packages/api-client/src/base-api.ts](../packages/api-client/src/base-api.ts)

<a id="evidence-crypto"></a>

- **Crypto and key custody** [bff/src/platform/keyring.ts](../bff/src/platform/keyring.ts), [bff/src/modules/auth/proofs.ts](../bff/src/modules/auth/proofs.ts), [packages/server-kit/src/password.js](../packages/server-kit/src/password.js), [deploy/RUNBOOK.md](../deploy/RUNBOOK.md)

<a id="evidence-frontend"></a>

- **Frontend release config** [deploy/scripts/prepare-frontend.mjs](../deploy/scripts/prepare-frontend.mjs), [deploy/local/activate.sh](../deploy/local/activate.sh), [deploy/RUNBOOK.md](../deploy/RUNBOOK.md), [apps/shell/config.example.json](../apps/shell/config.example.json)

<a id="evidence-logs"></a>

- **Loggers and edge logging** [bff/src/platform/logger.ts](../bff/src/platform/logger.ts), [admin/api/src/platform/logger.ts](../admin/api/src/platform/logger.ts), [deploy/nginx/api.conf](../deploy/nginx/api.conf), [deploy/nginx/admin-api.conf](../deploy/nginx/admin-api.conf), [bff/spec/integration.spec.ts](../bff/spec/integration.spec.ts)
- **Rotating server log files** [packages/server-kit/src/log-file.js](../packages/server-kit/src/log-file.js), [packages/server-kit/spec/log-file.spec.ts](../packages/server-kit/spec/log-file.spec.ts), [bff/spec/log-file.spec.ts](../bff/spec/log-file.spec.ts), [admin/api/spec/log-file.spec.ts](../admin/api/spec/log-file.spec.ts), [deploy/RUNBOOK.md](../deploy/RUNBOOK.md#server-application-logs)

<a id="evidence-tls"></a>

- **TLS and HSTS** [deploy/nginx/snippets/tls.conf](../deploy/nginx/snippets/tls.conf), [deploy/nginx/snippets/hsts.conf](../deploy/nginx/snippets/hsts.conf), [deploy/RUNBOOK.md](../deploy/RUNBOOK.md)

<a id="evidence-money"></a>

- **Money routes and tests** [bff/src/modules/transactions/routes.ts](../bff/src/modules/transactions/routes.ts), [bff/src/modules/credit/routes.ts](../bff/src/modules/credit/routes.ts), [bff/spec/transactions-integration.spec.ts](../bff/spec/transactions-integration.spec.ts), [bff/spec/factors-integration.spec.ts](../bff/spec/factors-integration.spec.ts), [admin/api/spec/admin-integration.spec.ts](../admin/api/spec/admin-integration.spec.ts)

<a id="evidence-slips"></a>

- **Slip routes and storage tests** [bff/src/modules/credit/routes.ts](../bff/src/modules/credit/routes.ts), [bff/spec/slip-inspect.spec.ts](../bff/spec/slip-inspect.spec.ts), [bff/src/platform/db-schema.ts](../bff/src/platform/db-schema.ts), [admin/api/src/modules/credit/routes.ts](../admin/api/src/modules/credit/routes.ts), [bff/spec/credit-integration.spec.ts](../bff/spec/credit-integration.spec.ts), [admin/api/spec/credit-slips.spec.ts](../admin/api/spec/credit-slips.spec.ts), [admin/api/spec/admin-integration.spec.ts](../admin/api/spec/admin-integration.spec.ts)

<a id="evidence-deployment"></a>

- **Release scripts and tests** [deploy/RUNBOOK.md](../deploy/RUNBOOK.md), [deploy/scripts/prepare-frontend.mjs](../deploy/scripts/prepare-frontend.mjs), [deploy/tests/deploy.test.mjs](../deploy/tests/deploy.test.mjs)

<a id="evidence-passwords"></a>

- **Password routes and tests** [bff/src/modules/auth/factor-routes.ts](../bff/src/modules/auth/factor-routes.ts), [admin/api/src/modules/auth/routes.ts](../admin/api/src/modules/auth/routes.ts), [e2e/auth/flows.spec.ts](../e2e/auth/flows.spec.ts), [admin/api/spec/admin-integration.spec.ts](../admin/api/spec/admin-integration.spec.ts)
- **Offline password policy** [shared policy (BFF and admin API)](../packages/server-kit/src/password-policy.js), [policy tests](../packages/server-kit/spec/password-policy.spec.ts)

<a id="evidence-authui"></a>

- **Password screens** [apps/shell/src/auth/screens.tsx](../apps/shell/src/auth/screens.tsx), [apps/shell/src/auth/recovery/RecoveryPage.tsx](../apps/shell/src/auth/recovery/RecoveryPage.tsx), [admin/web/src/auth.tsx](../admin/web/src/auth.tsx), [kyc/web/src/auth.tsx](../kyc/web/src/auth.tsx), [apps/dashboard/src/ChangePasswordPage.tsx](../apps/dashboard/src/ChangePasswordPage.tsx), [shared masked input](../packages/ui/src/SensitiveInput.tsx), [strength hint](../packages/ui/src/PasswordStrengthHint.tsx)

<a id="evidence-otp"></a>

- **OTP store and tests** [bff/src/modules/auth/otp.ts](../bff/src/modules/auth/otp.ts), [bff/src/platform/config.ts](../bff/src/platform/config.ts), [bff/spec/otp.spec.ts](../bff/spec/otp.spec.ts), [bff/spec/factors-integration.spec.ts](../bff/spec/factors-integration.spec.ts)

<a id="evidence-alerts"></a>

- **Notifications** [bff/src/modules/notifications/alerts.ts](../bff/src/modules/notifications/alerts.ts), [bff/src/modules/notifications/sms.ts](../bff/src/modules/notifications/sms.ts), [docs/THREAT_MODEL_AUTH.md](../docs/THREAT_MODEL_AUTH.md)

<a id="evidence-temporary"></a>

- **Temporary credentials** [packages/server-kit/src/password.js](../packages/server-kit/src/password.js), [admin/api/src/modules/users/service.ts](../admin/api/src/modules/users/service.ts), [admin/api/src/modules/agents/service.ts](../admin/api/src/modules/agents/service.ts), [admin/api/spec/admin-integration.spec.ts](../admin/api/spec/admin-integration.spec.ts), [bff/spec/auth-integration.spec.ts](../bff/spec/auth-integration.spec.ts)

<a id="evidence-hash"></a>

- **Password hashing** [packages/server-kit/src/password.js](../packages/server-kit/src/password.js), [bff/spec/auth.spec.ts](../bff/spec/auth.spec.ts)

<a id="evidence-sessions"></a>

- **Session stores and tests** [bff/src/platform/session.ts](../bff/src/platform/session.ts), [admin/api/src/platform/session.ts](../admin/api/src/platform/session.ts), [bff/spec/session.spec.ts](../bff/spec/session.spec.ts), [admin/api/spec/admin-integration.spec.ts](../admin/api/spec/admin-integration.spec.ts)

<a id="evidence-edge"></a>

- **nginx templates** [deploy/nginx/portal.conf](../deploy/nginx/portal.conf), [deploy/nginx/remote.conf.template](../deploy/nginx/remote.conf.template), [deploy/nginx/admin.conf](../deploy/nginx/admin.conf), [deploy/nginx/snippets/security-headers.conf](../deploy/nginx/snippets/security-headers.conf), [deploy/nginx/snippets/bff-proxy.conf](../deploy/nginx/snippets/bff-proxy.conf)

<a id="evidence-content"></a>

- **Managed content** [admin/api/src/modules/content/routes.ts](../admin/api/src/modules/content/routes.ts), [bff/src/modules/dashboard/routes.ts](../bff/src/modules/dashboard/routes.ts), [contracts/admin-api/openapi.json](../contracts/admin-api/openapi.json)

<a id="evidence-queries"></a>

- **Database repositories** [bff/src/modules/transactions/repository.ts](../bff/src/modules/transactions/repository.ts), [bff/src/modules/credit/repository.ts](../bff/src/modules/credit/repository.ts), [admin/api/src/modules/agents/repository.ts](../admin/api/src/modules/agents/repository.ts)

<a id="evidence-stack"></a>

- **Dependencies and builds** [pnpm-lock.yaml](../pnpm-lock.yaml), [bff/package.json](../bff/package.json), [admin/api/package.json](../admin/api/package.json)

<a id="evidence-device"></a>

- **RD parser and tests** [packages/biometric/src/rd-service.ts](../packages/biometric/src/rd-service.ts), [packages/biometric/spec/rd-service.spec.ts](../packages/biometric/spec/rd-service.spec.ts), [deploy/nginx/snippets/portal-headers.conf](../deploy/nginx/snippets/portal-headers.conf)

<a id="evidence-ops"></a>

- **Metrics and audit** [BFF audit writer](../bff/src/platform/audit.ts), [BFF security event map](../bff/src/platform/security-events.ts), [admin audit writer](../admin/api/src/platform/audit.ts), [admin security event map](../admin/api/src/platform/security-events.ts), [Prometheus rules](../deploy/ops/alerts.yml), [rule tests](../deploy/ops/alerts.test.yml), [thresholds](../deploy/ops/README.md#alert-checks), [bff/src/modules/notifications/alerts.ts](../bff/src/modules/notifications/alerts.ts), [docs/ARCHITECTURE_V2.md](../docs/ARCHITECTURE_V2.md)

<a id="evidence-urls"></a>

- **Sensitive URLs and edge logs** [contracts/bff-api/openapi.json](../contracts/bff-api/openapi.json), [deploy/nginx/snippets/api.conf](../deploy/nginx/snippets/api.conf), [deploy/tests/deploy.test.mjs](../deploy/tests/deploy.test.mjs), [bff/src/modules/recharge/routes.ts](../bff/src/modules/recharge/routes.ts), [bff/src/modules/dmt/routes.ts](../bff/src/modules/dmt/routes.ts), [admin/api/src/modules/credit/routes.ts](../admin/api/src/modules/credit/routes.ts), [deploy/nginx/api.conf](../deploy/nginx/api.conf), [deploy/nginx/admin-api.conf](../deploy/nginx/admin-api.conf)
