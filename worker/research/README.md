# Research-only Garmin FIT 1.1 entrypoint

This folder is **not** referenced by normal `worker/wrangler.jsonc`.
`entry.mjs` bundles the official, pinned Garmin SDK and opts into
`createWorker(fetch, {Decoder,Stream})`, which is required for the
`/research/fit-segments` route to exist. The additional research flag
`FIT_SEGMENT_PROBE_ENABLED` must **explicitly equal `"true"`** to
allow requests. All normal Worker auth/Origin checks and read-only D1
activity-ID checks still apply.

Install SDK **locally and separately**, with `npm install --prefix
worker/research --ignore-scripts --no-audit --no-fund`, never at the
repository root. Before any authorized deployment, back up D1, confirm
all Worker vars/Secrets/Cron, inspect `worker/wrangler.local.jsonc`,
and ensure its `main` is set to `research/entry.mjs` **only for
the temporary verification**. Keep all originals for rollback.
The official SDK version is pinned in this folder's package.json.

After testing restore the previously deployed Worker code / original
`main: index.mjs`, set `FIT_SEGMENT_PROBE_ENABLED: "false"`
**explicitly**, then verify 404 for both valid auth and invalid activity
IDs; also check baseline endpoints and read-only D1 counts.

**Do not run `node worker/prepare-cloud.mjs --deploy` as a research
deployment.** It recreates the local Wrangler config and can remove
flags. Follow the gated step-by-step runbook instead:
`docs/passanalys-1-1-real-garmin-runbook.md`.

No real Garmin files are recorded, saved or printed from this entrypoint.
