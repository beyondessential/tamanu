# X20 build loop log

The loop's memory. A fresh session resumes from here.

## Where it stands

Building the first version (playbook steps 1 to 4). No round reported yet; round 1 starts once the first version works.

## Load rule (after the machine stopped once)

The machine (15 GB) stopped without warning while a first rig build, a dependency install inside it, and four agents were running together. From here: **one heavy thing at a time.** One rig build or one test run at once, tests by named file and never a whole suite, at most one working agent beside a read-only one, and never an agent beside a rig build.

The card's specs and designs are now **locked**: a spec change is filed as an issue, not written.

## Environment

- Dependencies installed at the repo root (`npm ci`, clean).
- Postgres for tests and rigs: `postgresql://sprite@127.0.0.1:54329/`. Databases `tamanu-central-test` and `tamanu-facility-test` created.
- **Running a server test:** `DATABASE_URL="postgresql://sprite@127.0.0.1:54329/tamanu-facility-test" npm run --workspace @tamanu/facility-server test -- <path>`. Proven: `__tests__/apiv1/Allergy.test.js` green in 24s, migrations applied.
- Rig recipe present and valid (`.workhorse/rig/`): central, two facility servers, web. No lease taken yet.
- `tsc --noEmit -p packages/constants` does not run: the installed TypeScript rejects values in `common.tsconfig.json`. Pre-existing, not ours. The repo's own checks are `npm run lint-all` and the per-workspace vitest suites.

## Rigs and disk

- Round 0: free 94.8 GB, 0 leases, card use 0 of 10 GB budget, rig memory 0 of 6 GB.
- Before the first lease: free 90.9 GB, 0 leases, card use 20 KB, rig memory 0. One stale build record (423277c5, `building`) left by the cut-off; `rig gc --card x20` does not collect it.

## Packages

All eight packages and two fix batches are in. First version built; not yet seen running.

| Package | State |
|---|---|
| P1 Constants and the feature setting | done |
| P2 Database: migrations, model, placeholder hook, fake data, dbt | done. The central-only provisioning migration has not run anywhere yet: the rig seed is its first run |
| P3 Central guards: exporter, importer, Manage tab | done |
| P4 Facility server: schema, create, PUT guard, cancel, listing | done |
| P5 Web: the create flow | done |
| P6 Web: the encounter view, admit, edit, cancel | done; no screen seen in a browser yet |
| P7 Web: listing, sidebar, colour | done |
| P8 FHIR and mobile constants | done |
| F1 importer translation count, blank optional fields, request fakers | done |
| F2 two failing tests the checkpoint found | done |

## Checkpoint 0 (before round 1)

Lint: 0 errors, 3 `react-hooks/exhaustive-deps` warnings on lines the branch did not write. Every new or changed test file passes run on its own, plus `Encounter.test.js`, `Patient.test.js`, `Suggestions.test.js`, `referenceDataManage.test.js`. Two failures found and fixed (34a67ad5e1, fa7b7af776): both were this branch's. CI gives each test file its own database, so the second would have failed there.

## In flight

Nothing. The run was wound up for a Workhorse client restart; no agent, lease or background job is left running.

## Blocker to pick up first

The first rig lease at fa7b7af776 **failed in the recipe's `deps` step**: `npm ci` inside the rig died in esbuild's install script (`spawnSync` error from `node install.js`, in `deps/9ee76f24e79e2d3d/work/node_modules/esbuild`). The full output is `lease.err` in the work directory and the npm log it names. Not yet diagnosed: memory was nearly exhausted at the time (about 200 MB free), so it may be the same pressure that stopped the machine, or the lockfile change in e082852720 (a vitest devDependency added to `packages/fake-data`). Try the lease once more with nothing else running before changing anything. Two build records are left behind: 423277c5 (`building`, from the cut-off) and fa7b7af7 (`failed`).

## Next

1. Walk the six jobs in a browser on the rig, with screenshots (one Sonnet agent, on the orchestrator's lease). Look at every screenshot against the Figma files.
2. The package lenses over the whole first version: correctness and conventions review, security (Opus), then fixes re-checked by another agent.
3. Round 1: feature round from the walkthrough, then the first backend round.

## Seed

The rig's provisioning now switches `features.preAdmission` on. There is no separate edge-case seed in the recipe: the rig's reference data has no patients at all, so awkward patients and encounters are created per lease by a script kept in the work directory. Revisit if a backend round needs the same shapes twice.

## Notes and corrections

- **My mistake:** I committed with `git add -A` while P1's agent was mid-edit, so P1's three files landed under the commit message `chore(encounters): X20: write the work package rules and contracts` (97775c2adb) instead of their own. The content is right; only the message is wrong. From here every commit names its own paths.
- **Fake data now generates pre-admissions.** `packages/fake-data/src/fake/fake.ts` (275, 766, 954) and `packages/database/src/demoData/patients.js:95` pick an encounter type at random from all of them, so they will now produce pre-admissions with an ordinary location, which the product never does. Two suites loop over every type: `RecentlyDischargedPatients.test.js:215` and `Encounter.test.js:1131`. Decide in P2 or P4 whether random generation should exclude the type.
- **Still needed, owner not yet assigned:** the `layouts.sidebar.patients` entry for `patientsPreAdmissions` in `packages/settings/src/schema/global.ts`.

## Taste and decisions

- The pre-admission create form gets Cancel and Create encounter buttons, as the design and the spec say. The other encounter types keep their single Confirm button, so this is a deviation between forms; revisit in a feature round if it reads as inconsistent.
- **The repo's `.gitignore` line 23 is a bare `build`,** which matches `.workhorse/plans/x20/build/`. That is a build-output rule catching a Workhorse folder by accident, so this log and `packages.md` were force-added once. Being tracked, they behave normally from now on; a later `qa/` or `design/` log folder will not hit it.
- **Cut-off, 04:56.** Lost: the design review's report (agent resumed from its transcript), the rig preflight (a build at 423277c5 left in state `building` with no lease), the test-cases draft (file truncated to empty; to redo). Survived: P1, P5, and most of P7.
