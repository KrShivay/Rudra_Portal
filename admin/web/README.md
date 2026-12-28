# Back-office web

The standalone SPA loads its API origin from `/config.json`. Local deployment
writes this file when it stages the release.

For frontend development, copy `public/config.example.json` to
`public/config.json`, set `adminApiUrl` to the API origin, and run
`pnpm --filter @rd/admin-web dev` (port 4300). The API's `ADMIN_WEB_ORIGIN` must
allow the exact development origin. Use the HTTPS local deployment to test
Secure cookies across the admin web and API hostnames.

Run `pnpm --filter @rd/admin-web generate` after updating the admin OpenAPI
document. The unit tests use MSW and require no running API.

## Design decisions (14 December 2026)

- Admin and KYC web share one sidebar shell, `BackofficeShell`.
- Credit requests and complaints open in a detail drawer.
- Show staff names, not actor UUIDs.
- The environment badge appears in non-production builds only.
- Back-office colours come from tokens only ([theme palettes](../../docs/THEME_PALETTES.md)).
