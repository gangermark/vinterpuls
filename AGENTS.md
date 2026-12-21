# Vinterpuls – instructions for local Codex

These guardrails apply to development agents working in this repository.

## Production protection

- Production Cloudflare Worker: `vinterpuls-garmin`. Treat as immutable unless
  the user explicitly authorizes a separate, reviewed production change.
- **Never** run `node worker/prepare-cloud.mjs --deploy` as part of research.
- **Never** use `wrangler deploy`, `wrangler versions deploy` or `wrangler rollback`
  with production Worker/configuration during research-lab work.
- Do not merge PR #19 or modify `main` without explicit user approval.
- Never alter existing D1 activities, RPE, Cron or production feature flags.
- No secrets, bearer tokens, raw FIT files, Garmin activity IDs, GPS or private
  reference values in source control, PR comments, shell logs or CI artifacts.

## Isolated FIT research lab

- Read `docs/fit-research-lab.md` before operating the lab.
- The ONLY intended research Worker name is `vinterpuls-fit-research`.
- Its entrypoint MUST remain `worker/research/isolated-entry.mjs`,
  which exports no scheduled handler and exposes no writing APIs.
- The same D1 is bound for READ ONLY in code; **Cloudflare does not enforce
  a read-only D1 binding here**. Review every research code change.
- To prepare/check without Cloudflare changes, run
  `node scripts/fit-research-lab.mjs check`.
- To deploy this separate lab Worker, obtain explicit user approval; then
  `node scripts/fit-research-lab.mjs deploy --approve-research-deploy`.
- Do not attempt to retrieve existing Cloudflare Secret values. Request one-time
  secure entry through Cloudflare dashboard instead; do not ask for secrets in chat.
- Only compare numerical FIT data via the authenticated read-only lab endpoint;
  print differences/tolerances, never personal raw measurements.
- Stop and report if production status, backups, permissions, tests or secrets
  do not satisfy the documented checks. Never work around safety gates.
