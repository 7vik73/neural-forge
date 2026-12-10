# Backend refactor verification

Date: 10 December 2026 (IST).

## Baseline and isolation

The working copy was cloned from original commit `d9af1928c45e83b5500189dabdb6b2de1b4e2e5c`. The original folder and the earlier Reworked Neural Forge folder were not edited. This is the local branch `refactor/backend-structure`; nothing was pushed or deployed.

Backend integration verification used dedicated `forge_backend_modular_1210_test` and `forge_backend_finish_1210_test` databases. Browser checks used freshly created `forge_modular_browser_*_test` databases, separate application ports 4400/4401, synthetic accounts, a separate queue and isolated managed folders. Tests used Redis database 15, which was checked empty before use. Fixture databases and browser services were removed/stopped afterward. No live workflow was executed for verification.

## Results

| Check | Result |
|---|---|
| Original unit baseline | 95 passed |
| Original integration baseline after aligning three stale assertions | 50 passed, 6 live-provider cases skipped |
| Final refactored unit suite | 98 passed (including 3 focused AI-limit tests) |
| Final refactored integration suite | 50 passed, 6 live-provider cases skipped |
| Backend build and backend/frontend type checking | Passed |
| Module dependency boundary check | Passed |
| Static HTTP route/guard/role comparison | All 84 routes retained; no additions or omissions |
| Frontend production build | Passed with `next build --webpack` |
| Full browser suite | 20 passed, 3 failed |
| Separate original-backend comparison of those 3 browser cases | Same 3 cases failed |
| Final refactored browser rerun excluding only those baseline failures | 20 passed |
| Focused account browser checks after finer separation | 3 passed |
| Frontend source, shared packages and Prisma schema/migration comparison | Unchanged |

Turbopack production builds were blocked by this execution environment's build-worker port binding restriction. Webpack mode built the unchanged frontend successfully. The pinned pnpm version switch also could not fetch/verify its registry package in this environment, so checks invoked the installed TypeScript, Prisma, Vitest and Next CLIs directly rather than altering package-manager settings or dependencies.

## Existing browser failures preserved

1. `studio.spec.ts`: guided creation first expects Templates to be absent, but the original frontend includes a Templates button. It fails before the workflow execution portion.
2. `studio.spec.ts`: multi-word email trigger search drops phrases such as “when I get email.” The original operation picker applies an additional frontend token filter even though backend search supports email intent.
3. `workspaces.spec.ts`: a test searches for “Switch workspace / Members,” while the original UI button is “Switch workspace.”

These failures were reproduced against a separately compiled original backend with the same unchanged frontend. They were not hidden by weakening assertions or changing the search phrases. Frontend fixes are outside this backend-only refactor. The refactor is not a claim that every existing project feature or live external connection is fault-free.

## Test maintenance

Three existing account API expectations were stale before refactoring. Two expected HTTP 410 from the retired invitation registration endpoint, but the original returns HTTP 400. One expected a workspace viewer to be forbidden from listing members, but the original permits the read and returns HTTP 200. Expectations now match the observed original implementation; application responses/permissions were not changed.

Two integration test implementation references were updated after polling extraction: Outlook catch-up calls the extracted Outlook poller, and Gmail burst tests stub the shared trigger reader. The assertions for durable collection, admission, deduplication and restart behaviour remain.

## Evidence

Local verification logs are under `.local/backend-verification/` (ignored by Git). The complete source file index is in `docs/backend-file-map.md`.

The working copy's private `.env` is restored from the original installation after verification so it uses the same existing database, encryption key and absolute managed-storage paths when intentionally run. No service from this copy is left running. Configuration secrets remain ignored by Git. No schema migration or workflow-data copying is required by the code refactor itself.

## Reproduce checks

From the project root, after dependencies are installed:

```sh
node node_modules/typescript/bin/tsc -p packages/contracts/tsconfig.json
node node_modules/typescript/bin/tsc -p packages/workflow/tsconfig.json
node node_modules/typescript/bin/tsc -p packages/connectors/tsconfig.json
node apps/backend/node_modules/prisma/build/index.js generate --schema apps/backend/prisma/schema.prisma
node node_modules/typescript/bin/tsc -p apps/backend/tsconfig.json
node node_modules/vitest/vitest.mjs run
node scripts/check-module-boundaries.mjs
node scripts/check-rework.mjs
```

`check-rework.mjs` creates and removes its own temporary test database. Do not replace its test database URL with the live database when running integration fixtures. Browser verification likewise requires a temporary database and separate ports; the existing `scripts/check-browser.mjs` provides that workflow after the frontend is built.

## Final finer-separation checks

Authentication/password/profile logic, AI admission limits and the three control handlers were separated after the first structural pass. The final unit suite passes 98 cases, including new checks for lease ownership on release, exhausted quota and cancelled acquisition. All 50 integration cases still pass with 6 live-provider cases skipped. These include registration, password recovery/change, session revocation, persisted approvals, delays, empty/non-empty loops, cancellation and restart recovery.
