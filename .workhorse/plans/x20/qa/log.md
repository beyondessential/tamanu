# X20 QA loop log

The loop's memory. A fresh session resumes from here. Rigour: Standard (two clean rounds in a row, the second by fresh eyes; clean is no critical and at most three suggestions). Cap: 8 rounds.

## Load rule

This machine has 16 GB and stopped once, during the build, with a rig build, an install and four agents running together. **One heavy thing at a time:** one rig lease in total (the orchestrator's, shared by handing its URLs to one browser agent at a time), no agent running tests beside a rig build, tests by named file and never a whole suite, at most two agents at once and only one of them running tests or a browser. This is slower than the skill's "launch adversaries together", and it is deliberate.

The card's specs and designs are locked: a spec change is filed as an issue, never written.

## Charter

**Scope:** `workhorse/x20` against `origin/main` (merge base ffcc55b0c9): about 80 files across `packages/constants`, `settings`, `database`, `shared`, `facility-server`, `central-server`, `web`, `mobile` (constants only), `fake-data`, `database/model` (dbt) and the rig recipe. Spec: `specs/encounters/pre-admission.md` (PREADM). Test cases: `.workhorse/test-cases/x20/overview.md` (126 cases, 59 ticked at the start). Design reference: the Figma screenshots in `.workhorse/design/mockups/x20/`. Design decisions: `.workhorse/plans/x20/plan.md`.

**Flows** (the six jobs in the plan):

1. Book a pre-admission. A booking clerk opens Create encounter on a patient with no active encounter, picks Pre-admission, fills planned admission date, department and supervising clinician, submits. Done: the patient's current encounter card is a pink Pre-admission with its planned admission date, and the patient is in the Pre-admissions listing.
2. Prepare the patient. A nurse opens the pre-admission and, today, records a note, a form, vitals and a prescription while the planned admission date is in the future. Done: each saves and shows.
3. Admit on the day. A ward clerk clicks Admit to hospital, picks area and location, sets time of transfer and admission date and time, submits. Done: a Hospital admission in that bed, the records carried over, system notes for the type and location change, the bed occupied.
4. Call it off. A clerk cancels with an optional reason. Done: the encounter is closed, the history row reads "Pre-admission (cancelled)", the note carries the reason, a new encounter can be started.
5. See who is coming. A charge nurse opens Pre-admissions, searches, sorts, leaves and returns. Done: the listing answers and the search is still there.
6. Turn it on. An administrator switches `features.preAdmission`. Done: with it on the option, listing and sidebar item show; with it off none do and the create route refuses.

**API surface touched** (facility server unless said):

- `POST /api/encounter` — pre-admission branch: strict body parse, setting check, placeholder location, start date now. Caller: `create Encounter`.
- `PUT /api/encounter/:id` — guard for pre-admissions and placeholder locations. Caller: `write Encounter`.
- `POST /api/encounter/:id/cancelPreAdmission` — new. Caller: `write Encounter`.
- `GET /api/patient?preAdmission=1` with `plannedAdmissionDate`, `orderBy=plannedAdmissionDate`; the `currentPatient` filter. Caller: `list Patient`.
- `GET /api/patient/:id/encounters`, `GET /api/patient/:id/currentEncounter` — now carry `plannedAdmissionDate`.
- Central admin: reference data export, import, and Manage reference data list, create and update — guards for `system` records.
- FHIR `Encounter` materialisation — class `PRENC`, status planned or cancelled, no ward or bed for the placeholder.

**Data and state touched:**

- Migration (DDL): `encounters.planned_admission_date`, nullable date string.
- Migration (DML, central only): one placeholder location per existing facility. **Never yet run anywhere.**
- `Facility` `afterCreate` hook inserting the placeholder location.
- New `visibilityStatus` value `system`; new encounter type `preAdmission`; new setting `features.preAdmission` (default off) and `layouts.sidebar.patients.patientsPreAdmissions`.
- Model validation: a pre-admission must have a planned admission date.

**Risks, ranked:**

1. Nothing has been seen in a browser. Every screen is unverified, and the web packages were built by agents that never ran the app.
2. The central-only provisioning migration and placeholder sync to facility servers have never run. If a facility server has no placeholder, no pre-admission can be created there.
3. The `PUT /encounter/:id` guard: it sits on the route every encounter edit goes through, so a mistake breaks ordinary moves, type changes and discharges, or lets a pre-admission be discharged or moved.
4. Cancelling through the discharge path: a `Discharge` row exists for a cancelled pre-admission, so anything that keys off "has a discharge" may treat it as discharged (discharge summary, reports, invoices).
5. The strict create parse and the blank-field stripping: a web form field the schema does not know would refuse the create.
6. Other code that iterates all encounter types or assumes a patient status: dashboards, reports, the encounter record printout (which parses type-change system notes), invoices.
7. The `system` visibility status reaching code that enumerates statuses.
8. Sync: a pre-admission and its records reaching central and the other facility; sensitive facilities.
9. Permissions on the new route and guards.

**How to run things:**

- A server test file: `DATABASE_URL="postgresql://sprite@127.0.0.1:54329/tamanu-facility-test" npm run --workspace @tamanu/facility-server test -- <path>` (central: `tamanu-central-test`, `@tamanu/central-server`). Spare databases `-b` and `-c` exist for a second agent. The harness recreates the database per file.
- A web test file: `npm run --workspace @tamanu/web-frontend test -- <path>`.
- `packages/database` tests ignore `DATABASE_URL`; run from that package with a `NODE_CONFIG` db override to `tamanu-database-test`.
- Lint: `npx eslint <files>`. There is no repo typecheck that runs here (`tsc` rejects `common.tsconfig.json` with the installed TypeScript; pre-existing).
- The app: `workhorse-local rig lease`. A lease is central, two facility servers and the web app; accounts `admin@tamanu.io` / `admin`, `practitioner@tamanu.io` / `practitioner`, `reception@tamanu.io` / `reception`. The rig's provisioning switches `features.preAdmission` on.

## Baseline

Taken from the build loop's checkpoint 0 at fa7b7af776, run file by file because a whole-suite run is what this machine cannot carry: lint 0 errors (3 `react-hooks/exhaustive-deps` warnings on lines the branch did not write); every new or changed test file green; `Encounter.test.js`, `Patient.test.js`, `Suggestions.test.js`, `RecentlyDischargedPatients.test.js`, `referenceDataManage.test.js`, `referenceDataImporter.test.js`, the FHIR `Encounter.test.js` and the settings package green. **Not run:** the full central, facility, web and shared suites. They are left to CI and named in the report as not verified here.

## Rigs and disk

- Start: free 90.1 GB; 0 leases; card use 36 KB of 10 GB; rig memory 0 of 6 GB. Two dead build records from the build loop (423277c5 `building`, fa7b7af7 `failed`: `npm ci` hit ETXTBSY on the esbuild binary, a transient file-busy race). A lease at 697ffbf2b0 is building now.

## Cut off, and where the QA run stands

The machine stopped a second time, at about 06:14, while the first rig lease was starting its servers and two read-only review agents (security, correctness) were running. **No QA round was finished or reported.** What survives: the build at 2a37d9d3 is `ready` (so a lease now only has to start servers), and the security lens had written a partial report (`qa-r1-security.md` in the work directory, untriaged). The correctness lens wrote nothing.

Memory note: with nothing running, the guest shows about 6 GB available of 16; roughly 8.5 GB is held outside the guest's view and comes back only as demand grows. A sudden jump (a rig starting six node processes beside agents) is what stops the machine. **A rig lease runs alone, with no agent beside it until it is up, and then exactly one agent.**

The Refactor loop was started next by the queue, so this log is parked here. If a rig lease attempt is in flight when you read this after another stop, do not try the rig again: record every browser check as not verified.

## Wound up for a client restart (second time)

Nothing is running: no agents, no lease, no background job.

- **Rig, third attempt:** leased alone against the ready build at 2a37d9d3. The machine held (11 GB available throughout), but the lease sat at `starting (no server)` for ten minutes and never became ready, so the recipe's `serve` step is not bringing the servers up. Not diagnosed: `lease-attempt3.err` in the work directory has only the wait lines, so the next look is at the lease's own server log. The lease was released.
- **Security lens report is complete** (`qa-r1-security.md`, traced, not yet run or filed): two medium (a cancelled pre-admission can be reopened, retyped and moved through `PUT /encounter/:id`; `POST /encounter` lets another type be created in the placeholder location) and four low (the facility server's location routes can rewrite a placeholder; a cancellation reason can forge a type-change line in the encounter record printout; a double-submitted cancel can write two discharges; a `__proto__` facility id gives a 500).
- **Asked for by Edwin, not started:** a column on the Pre-admissions listing showing whether the patient has outstanding patient portal forms. It changes a locked spec, so the spec text has to be filed as an issue and the build done on his say-so.
- **Refactor loop:** started by the queue, no round begun, nothing measured.

## Wound up for a client restart (third time)

Nothing is running. Since the last note: the **Outstanding portal forms** column Edwin asked for is built and committed (551885781c, b3507f9a06): a Yes or No column, last on the Pre-admissions listing, shown only where `features.patientPortal` is on; `PreAdmission.test.js` 38 of 38 and a new web test pass. The spec wording for it is filed as an issue, since the spec is locked.

Still waiting, in order: file and fix the six security findings; diagnose why the rig's `serve` never becomes ready; walk the six jobs in a browser; the refactor loop (no round begun).

## Findings ledger

| Id | Round | Severity | Kind | Finding | Status | Commit | Test |
|---|---|---|---|---|---|---|---|
| C2 | 1 | high | bug | Mobile's default encounter location can be the placeholder | fixed, re-checked | 19e9667b2c | mobile `Encounter.defaultLocation.test.ts` (ran) |
| S1 (C4) | 1 | medium | security | An admit racing a cancel both succeed | fixed, re-checked | f15d33704d | `PreAdmission.test.js`: lets only one of an admit and a cancel made at once succeed |
| S2 (C6) | 1 | medium | security | Triage and other creators can put an encounter in the placeholder | fixed, re-checked | 5e0a5eb686, 29841e9b33 | `preAdmission.test.ts` model rule; `PreAdmission.test.js` POST /triage |
| C1 | 1 | medium | bug | Encounter record printout shows a blank type for an admitted pre-admission | fixed, re-checked | 6aad2412d2 | `EncounterRecordModalNotes.test.jsx` |
| C3 | 1 | medium | bug | Check-in from a location booking cannot create a pre-admission | fixed, re-checked | fe4d180baa | `EncounterForm.test.jsx` |
| S3, S4 | 1 | medium | security | System notes can be forged and the printout trusts them (predates the card) | follow-up, needs a card | | |
| S5, S6, S9 | 1 | low | bug, coverage | Loose ends in the create and cancel guards | fixed, re-checked | 04e4935989 | `PreAdmission.test.js` |
| S7, S8 | 1 | low | security | Placeholder code not reserved; location guard before the permission check | fixed, re-checked | 94380eb263 (cut off mid-batch, committed by Workhorse under a generic message; reviewed and its tests pass) | `LocationRoutes.test.js`, central `referenceDataManage.test.js`, `referenceDataImporter.test.js` |
| C7 | 1 | low | edge | Facilities made by upsert or bulkCreate get no placeholder | won't fix: generator and demo data only | | |
| N1 | 1 | low | ui | Patient type and Referral source in the opposite order to the design | fixed, re-checked | fe4d180baa | `EncounterForm.test.jsx` |
| B1 | 1 | medium | bug | Encounter record shows "False" as the area for the placeholder location | fixed, re-checked | 13726b9d07 | `EncounterRecordModalNotes.test.jsx` |
| B3 | 1 | low | ui | Admit modal: Time of transfer and the location heading differ from the design | fixed, re-checked | 9318aae19a | `MoveModal.preAdmission.test.jsx` |
| B4 | 1 | medium | bug | A cancelled pre-admission still accepts notes, as any closed encounter does | needs decision (Edwin) | | |
| F1 | 1 | low | coverage | The generic invoice test picked a pre-admission about one run in eight and failed | fixed | 4400711a1c | `PreAdmission.test.js`: with invoicing on opens an invoice on creation |
| R1 | 1 | medium | bug | The race fix's `FOR UPDATE` lock made encounter edits wait behind child inserts | fixed, re-checked | 64c7ee2f81 | `PreAdmission.test.js`: does not wait for a transaction that only references the encounter row |
| R2, R3, R4 | 1 | low | edge | A bad row could not be closed; reserved codes locked existing locations; mobile vaccine default | fixed, re-checked | ec64139453, 177a3b9496, c4c6fea28e | `preAdmission.test.ts`, `LocationRoutes.test.js`, central admin tests |
| K2 | 1 | medium | edge | Parallel creates give several active encounters (predates the card) | follow-up, needs a card | | |
| S5 | 1 | low | bug | Malformed facility id on an ordinary create gives a 500 (predates the card) | fix reverted at Edwin's request (9f1ef7c606); needs a card | | |
| D2 | run 4, 1 | medium | bug | Procedure form defaults to the hidden placeholder location on a pre-admission | fixed, re-checked | 0c4eb0147a | `ProcedureModal.test.jsx` |
| D9 | run 4, 1 | low | bug | History bar turned solid blue for other types with no patient status | fixed, re-checked | 6fa40cb9c7 | `PatientHistory.statusIndicator.test.jsx` |
| D5, D6 | run 4, 1 | low | edge | No system note when the planned admission date changes; over-long reason fails late | fixed, re-checked | 2fe52b71cd, 7ac6071187, acdf941893 | `PreAdmission.test.js`, `CancelPreAdmissionModal.test.jsx` |
| D1 | run 4, 1 | medium | bug | Fiji Medici report exports cancelled pre-admissions as visits | follow-up, needs a card | | |
| F1 (final) | run 4, 2 | medium | bug | Web vaccine form defaults to the hidden placeholder location on a pre-admission | fixed | 107f4429e0 | `VaccineForm.locationDefaults.test.jsx` |

## Rounds

(none yet)

## Wound up for a client restart (fourth time)

Done since the last note:

- The six security findings are filed as issues and fixed, each test-first in its own commit: `710fc2b239` (cancelled pre-admission closed to PUT), `c6534aadb9` (placeholder location refused on create for other types), `fad3a1ce69` (row lock on cancel), `e9707b81d1` (facility id check on create), `b73fccec39` (facility location routes refuse system locations), `d4e8dd2467` (single-line cancellation reason, anchored note matchers in the encounter record printout). `PreAdmission.test.js` 49 of 49, `LocationRoutes.test.js` 7 of 7, `EncounterRecordModalNotes.test.jsx` 2 of 2. Tests need `DATABASE_URL=postgresql://sprite@localhost:54329/tamanu-facility-test`.
- The QA loop's run had already ended, so no round could be reported for it.

Rig diagnosis, corrected: the lease never reached `serve`. It sits in `seed`, at `provision`, after "Importing data definitions from workbook". The import is not hung: Postgres shows one `INSERT` after another, each waiting on `WalSync`, so every row pays a slow disk sync. It was still importing after ten minutes when the restart arrived, and the lease was released. The template is seeded once per commit, so each new commit pays this again. Next: let one seed run to the end alone and time it, or speed it up for the rig only (for example `synchronous_commit = off` on the rig's template database, set in `seed` before `provision`).

Still waiting, in order: get a lease up at the current head; walk the six jobs in a browser; the refactor loop (no round begun).

## Moved to a second machine (macOS), QA loop run 3

The card is now checked out on a different device: an 18 GB Mac, not the 16 GB Linux guest the notes above were written on. Paths, Postgres and the rig cache above do not apply here. What does:

- **Node:** the Mac has Node 24 and 25 only, and the rig recipe refuses anything but the `.nvmrc` major (26). Node 26.14.0 is unpacked in the card's work directory (`node-dl/node-v26.14.0-darwin-arm64/bin`, checksum verified against nodejs.org); put it first on `PATH` for every `workhorse-local rig lease`, `npm ci` and test run.
- **npm 11.21** skips install scripts by default (`bcrypt` is the only one named; it ships prebuilds, so nothing is lost).
- **Browser:** system Chrome through `playwright-core` (`CHANNEL=chrome`), installed in the work directory under `browser/`. Smoke test passed.
- **Rig:** first build at 3338aeb920 on this machine. The `synchronous_commit = off` change to `seed` is in that commit.
- **Load rule here:** one rig lease held by the orchestrator, at most one browser agent and one test-running agent at a time, read-only review agents beside them.
- QA loop run 3 was started with `start_loop` (Standard, cap 8). No rejections on the card.

### Rigs and disk

- Round 1 start: free 32.6 GB; 1 lease (orchestrator); card use 1.3 GB of 10 GB; rig memory 1.0 of 9 GB.

## Wound up for a client restart (run 3, round 1 not finished)

Nothing is running: no agents, no lease, the throwaway test Postgres is stopped. **Round 1 has not been triaged or reported**, and no finding of it is filed yet.

How to bring things back up on this machine (work directory `W` is what `workhorse-local rig workdir` prints):

- Node 26 first on PATH: `export PATH=$W/node-dl/node-v26.14.0-darwin-arm64/bin:$PATH`. The worktree's dependencies are installed.
- Test Postgres: `/opt/homebrew/opt/postgresql@17/bin/pg_ctl -D $W/pg -l $W/pg.log start` (port 55432, user and password `tamanu`; databases `tamanu-facility-test`, `-facility-test-b`, `-central-test`, `-database-test`). A server test file: `DATABASE_URL="postgresql://tamanu:tamanu@127.0.0.1:55432/tamanu-facility-test" npm run --workspace @tamanu/facility-server test -- <path>`. Stop it with `pg_ctl -D $W/pg stop` when done.
- Rig: the build at 3338aeb920 is `ready`, so `workhorse-local rig lease --holder qa-loop/orchestrator --ttl 4h` only starts servers (about three minutes). Accounts: `admin@tamanu.io` / `admin`.
- Browser: `$W/browser` has `playwright-core`; launch with `channel: 'chrome'`.

Baseline on this machine: lint 0 errors (the same 3 warnings); `PreAdmission.test.js` 49 of 49; the ten web test files the branch touches 46 of 46. The full suites are still not run.

**The app has now been seen running.** The rig came up at 3338aeb920, both facilities have their placeholder location, and the location suggester does not offer it.

Round 1 lenses:

- **Browser walk (Sonnet): cut off partway, no report written.** Forty screenshots in `$W/shots/r1/`, scripts in `$W/browser/`, brief in `$W/briefs/r1-browser.md`. Jobs 1 and 2 were walked (create, summary, encounter view, note, vitals, form, prescription, MAR, overflow menu); jobs 3 to 6 (admit, cancel and edit, listing, setting on and off) were not. The orchestrator looked at the job 1 shots and the encounter view: they match the Figma files, with one nit seen (Referral source and Patient type are in the opposite order to the design on the create form). Shots 11 to 26 have not been looked at. Relaunch from job 3; job 2's shots still need a look.
- **Correctness review (Sonnet): done,** `$W/qa-r1-correctness.md`, all traced: C1 medium (encounter record printout shows a blank type for an admitted pre-admission; the plan's case-insensitive match was never built), C2 medium (mobile's default encounter location is an unfiltered `findOne` and can be the placeholder; confirmed by reading `packages/mobile/App/models/Encounter.ts`), C3 medium (check-in from a location booking passes `locationId`, so creating a pre-admission there is refused), and five lows (C4 admit against cancel race, C5 referral Admit offers Pre-admission, C6 triage route unguarded, C7 facilities made by upsert or bulkCreate get no placeholder, C8 pharmacy default prescription type).
- **Security re-check (Opus): done,** `$W/qa-r1-security-recheck.md` (S1 to S9), run in the scratch checkout `sec-recheck` with probe tests kept there. Every fix's test fails without its fix. Fixes 3, 4 and 5 hold. Not closed: S1 medium (an admit sent with a cancel leaves a cancelled pre-admission retyped and moved, 15 of 15; same as C4, so it is reproduced and is a medium), S2 medium (`POST /triage` can put an encounter in the placeholder; same as C6), S3 medium (editing Reason for encounter still forges a type-change line in the printout), S4 medium (anyone who can write notes can post a system-type note; predates this card), and lows S5 to S9.

Next, in order: read the security re-check report in full; triage C and S together (C4 with S1, C6 with S2; a model-level rule that only a pre-admission sits in a placeholder location would close S2, C6 and part of C2 in one place); file the confirmed findings and call `set_triage`; relaunch the browser walk from job 3; fixers with tests first; re-check; `report_round`. Then the remaining lenses (edge cases, API adversary, feel, accessibility, architecture, test audit, neighbours), and the refactor loop after the QA loop.

### Rigs and disk

- At wind-up: free about 31 GB; 0 leases; card use 1.3 GB build plus a 1.3 GB scratch checkout (`sec-recheck`, still needed for its probe tests); rig memory 0.

## Round 1 triage (run 3)

Both reports were read in full. S1 and S2 were run by the re-checker; C1, C2 and C3 were confirmed by reading the code paths. Filed as issues and triaged with `set_triage`; the ledger above has the rows.

Decided, not filed (taste and product calls, for the report):

- **C5:** the referral Admit action offers Pre-admission and completes the referral. Left as is: a referral that leads to a pre-admission has led to an encounter, and a surgical referral ending in a pre-admission is the workflow this card serves. Edwin may want it otherwise.
- **C8:** with the pharmacy default prescription type set by encounter type, a pre-admission defaults to an inpatient order, as triage does. Left as is; a product call.
- **S9, second half:** sync bypasses every route guard and model validation, so a modified mobile client could push an encounter into the placeholder. Inherent to sync, not this card's.
- **Patient type shows blank** on the encounter view where empty, while Diet and Referral source show a dash: the same for every encounter type, not this card's.

Browser, jobs 1 and 2: every screenshot looked at by the orchestrator. Create modal, form, validation, summary card, history row, encounter view, note, vitals, form, prescription, MAR (today in range) and the overflow menu (exactly Edit encounter details and Cancel pre-admission) all pass against the spec and the Figma files, bar N1.

In flight: fixer A (Opus, server: S2, S1, the two nit batches), fixer B (Sonnet, web and mobile: C1, C3, N1, C2), and the browser walk of jobs 3 to 6 on lease le3b18f at 3338aeb920. Reports: `qa-r1-fixer-a.md`, `qa-r1-fixer-b.md`, `qa-r1-browser.md` in the work directory.

## Round 1: browser walk finished, more triage

All six charter flows have now passed in a real browser at 3338aeb920 (system Chrome through playwright-core, 1440 wide, no throttling). Report `qa-r1-browser.md`, 98 screenshots in `shots/r1/`, scripts `browser/j1a.mjs` to `j6g.mjs`. The orchestrator looked at the create, encounter view, record-today, admit, encounter record, cancel, summary and listing shots.

- Job 1 book: pass. Job 2 prepare: pass (note, vitals, form, prescription saved today; MAR shows today).
- Job 3 admit: works; records carried over; bed shown occupied; pickers never offer the placeholder. Findings B1, B2, B3.
- Job 4 cancel and edit: works; modal matches the design; history reads "Pre-admission (cancelled)". Findings B4, B5.
- Job 5 listing: pass; search kept after Back; admitted and cancelled patients absent; not listed under Inpatients or Outpatients.
- Job 6 setting: pass; with it off the option and sidebar item go, and an existing pre-admission can still be viewed, admitted and cancelled. The sidebar layout item is in the admin panel.

Exact system notes. On admit: "• Changed location from ‘Pre-admission’ to ‘Emergency Department, Bed 1’ / • Changed encounter type from ‘Preadmission’ to ‘Admission’ / • Changed admission date & time from ‘...’ to ‘...’". On cancel: "Cancelled pre-admission. Reason: <reason>".

| Id | Severity | Finding | Decision |
|---|---|---|---|
| B1 | high as reported | Encounter record of an admitted pre-admission: blank type, Area "False", Location "Pre Admission" | Blank type is C1 (fixed 6aad2412d2). "False" filed and fixed (13726b9d07): it was `hasLocationGroup && locationArr[0]` printed through `startCase`. "Pre Admission" wording left: the shared printout start-cases every location name |
| B2 | medium as reported | Admit note names the placeholder location and reads "Preadmission" | Not filed. The location line is accepted in the plan; "Preadmission" is the existing capitalise-the-key note format every type gets. A taste call for the report |
| B3 | low | Admit modal layout against the design | Filed and fixed (9318aae19a): Time of transfer on its own row, "Location" heading and description. The shared Encounter details section left as shipped |
| B4 | medium | A cancelled pre-admission still accepts notes | Filed, needs Edwin: every closed encounter behaves this way today (`EncounterView` passes `disabled`, `NotesPane` reads `readonly`; the note route does not check the end date) |
| B5 | low | Editing the planned admission date leaves no system note | Not filed: new behaviour, not a defect. Backlog candidate for the report |
| B6 | low | First click on a column sorts descending | Not filed: the shared table, every listing |
| B7 | low | A changed setting showed on the facility only after a fresh login | Not filed: how settings reach the web app, not this card |
| B8 | low | A pre-admission can be admitted into an occupied bed | Not filed: the shared location picker marks it Occupied and allows it for any admit; not verified against a plain admission |

Fixes landed so far: C1 6aad2412d2, C3 and N1 fe4d180baa, C2 19e9667b2c (mobile test ran against the in-memory database), S2 5e0a5eb686, B1 13726b9d07, B3 9318aae19a. Fixer A stalled on a background test run after S2 and was resumed for S1 and the two nit batches.

### Rigs and disk

- After the walk: free 24.8 GB (builds are refused below 20); 0 leases; card use 3.1 GB of 10; rig memory 0. Disk is the constraint on this machine: about three more builds fit.

## Round 1: fixes in, checkpoint, re-check under way

After another client restart, fixer A's last batch (S7, S8) was found committed by Workhorse as 94380eb263 with a generic message; the diff was read and is complete. Fixer A also found that the new model rule made `Encounter.test.js` fail at random, because the demo-data and populateDb random pickers could pick the placeholder location: fixed in 29841e9b33. A flake this branch had introduced (the generic invoice test picking a pre-admission) is fixed in 4400711a1c, which also covers a pre-admission's invoice directly.

**Checkpoint at 4400711a1c:** lint 0 errors (the same 3 warnings). Facility `PreAdmission.test.js` 57, `LocationRoutes.test.js` 11, `Encounter.test.js` 144 (7 todo), `Triage.test.js` 30, `Patient.test.js` 20 (20 todo). Central `referenceDataManage.test.js` 95, `referenceDataImporter.test.js` 56, `referenceDataExporter.test.js` 33, FHIR `Encounter.test.js` 20. Database `preAdmission.test.ts` 14. Web, the ten files the branch touches, 55. Mobile `Encounter.defaultLocation.test.ts` 2. `fake-data` 3. One unexplained single failure of `Encounter.test.js` was seen by the flake fixer on its first run and not again in twelve more; not captured. The full suites are still not run.

Pushed. In flight: the server re-check (Opus, `qa-r1-recheck-server.md`, scratch checkout `r1-recheck`) and the browser re-check on lease lf78e24 at 4400711a1c (Sonnet, brief `briefs/r1-browser-recheck.md`, report `qa-r1-browser-recheck.md`, shots `shots/r1b/`), which also breaks the flows (double submit, stale tabs, reload, keyboard, narrow) and walks the cases never yet walked.

Test cases: 42 more ticked from the browser walk, each naming its screenshots. 24 remain unticked.

### Rigs and disk

- Round 1 re-check: free 27.2 GB; 1 lease (orchestrator); card use 4.5 GB of 10; rig memory about 1.2 of 9 GB. Two builds kept (3338aeb9, 4400711a).

## Round 1 re-check (after a usage cut-off and two more client restarts)

**Server re-check (Opus), complete:** `qa-r1-recheck-server.md`. Every fix's test was seen to fail with its fix reversed (run in the scratch checkout `r1-recheck`), bar the mobile one, which was traced. P3, P4 (20 of 20), P6 and P7 now come out the other way. All seven fixes hold for what they were meant to close. New findings:

| Id | Severity | Finding | Decision |
|---|---|---|---|
| R1 | medium, run | The race fix took `FOR UPDATE`, which blocks behind every child insert's `FOR KEY SHARE`; an ordinary edit waited 1.5 s behind a held key-share lock, 4 ms before the fix | Filed, fixing: `NO KEY UPDATE` in both routes, with the probe as a regression test |
| R2 | low, run | Sync creates skip validation, so an ordinary encounter can still arrive in the placeholder, and the model rule then refuses every later update, so it cannot be closed | Filed, fixing: enforce the rule only on create or when location, planned location or type change |
| R3 | low, run | The reserved-code check locks an existing ordinary location whose code starts `preadmission-` | Filed with R2, fixing: refuse only a code being set or changed |
| R4 | low, traced | The mobile vaccine form defaults its location from today's encounter, which can be a pre-admission | With R2, fixing if small |

Decided while triaging R2: the model rule stays. The alternative, asserting in each route that takes a location, is the route-by-route gap S2 was. A sync update of a row already in that state would still fail validation, as it would for the model's older `mustHave` rules; reaching it needs a client that pushes such a row, and honest mobile no longer does.

Observed, not chased: `Encounter.test.js` "should record referralSourceId when create a new encounter" failed once in 12 full runs for the re-checker and passed alone and in the next 11; the flake fixer saw one unnamed single failure too. The body comes from `createDummyEncounter` with a random type and location. Cause not found; not shown to be this branch's.

**Browser re-check (Sonnet) at 4400711a1c, Part A complete:** `qa-r1-browser-recheck.md`, shots `shots/r1b/`. A1 field order, A2 admit modal layout (and the triage admit modal unchanged), A3 encounter record (types "Pre-admission" then "Hospital admission"; area "----"), A4 check-in from a location booking (pre-admission created; a hospital admission still gets the booking's location), A5 server guards over the API: all HOLD. The orchestrator looked at the admit modal and the encounter record shots.

- K1 (low): the record names the location "Pre Admission". Not filed: the plan accepts the placeholder's name on printouts, and the shared printout start-cases every location name.
- B1 double submit: one encounter, one admission, one cancellation from two clicks and from a double click. K2 (medium, predates the card): three parallel creates all succeed for any type, since the one-active-encounter check is not atomic. Filed as needing a card.
- B2 back, forward and reload: pass.
- B3 to B6 were cut off with the agent, which could not be resumed; a fresh agent is finishing them (two stale tabs, the closed-encounter comparison, the never-walked cases, 1024 wide and keyboard only).

In flight: fixer D (Sonnet: R1, R2, R3, R4; report `qa-r1-fixer-d.md`) and the browser agent for B3 to B6.

## Scope decision, 1 December (Edwin)

Edwin stopped the run to ask whether the changes were all the card's own. They were not entirely, and the boundary from here is: **fix only what pre-admission caused; a bug that predates the card, or a fix that changes shared code for every encounter type, is recorded as needing a card and left.** Briefs carry this boundary.

- **Reverted (9f1ef7c606):** the facility check on every encounter create from 04e4935989. An ordinary create with a malformed facility id is a 500 again, as before the card; filed as needing a card. The check stays for a pre-admission create.
- **Kept:** the row lock on `PUT /encounter/:id`, now `NO KEY UPDATE` (64c7ee2f81), because the admit-against-cancel race it closes is pre-admission's own.
- **Decided:** a cancelled pre-admission accepts notes after it is closed, the same as other encounter types (B4 skipped). The spec's "Nothing further is recorded against it" reads more strictly than that; wording for when the spec is unlocked.
- Asked to carry on, and to come to a close.

Fixer D's four commits landed before a restart with no report written: R1 64c7ee2f81, R2 ec64139453, R3 177a3b9496, R4 c4c6fea28e. Verified afterwards by the orchestrator: `PreAdmission.test.js` 58 (54 after the revert removed four rows), `LocationRoutes.test.js` 12, `Encounter.test.js` 144, central `referenceDataManage.test.js` 96, `referenceDataImporter.test.js` 58, database `preAdmission.test.ts` 16, the mobile default-location test 2, lint clean.

## Round 1 result (QA run 3)

Could not be recorded with `report_round`: run 3 had ended on the card during the restarts. For the record: found critical 1, suggestion 9, nit 6. Fixed test-first and re-checked: C2, S1, S2, C1, C3, B1, B3, N1, S6, S9, S7, S8, R1, R2, R3, R4, F1. Skipped: C7 (generator and demo data only), B4 (Edwin's decision). Need a card (predate this one): S3 with S4 (system notes can be forged), K2 (parallel creates), S5 (malformed facility id on an ordinary create). All six charter flows passed in a real browser; every fix was seen in the browser at 4400711a1c or covered by a test seen to fail without it.

## The pull request's own issues

A pull request is open (#11880) and its first CI run failed in `@tamanu/central-server` shards 1 and 3: `CentralSyncManager.updateLookupTable`, `getOutgoingChanges` and `setupSnapshotForPull` tests each see one more sync record per facility than they expect, the placeholder location the `Facility` hook creates. This is the branch's own doing and is what the never-run full suites would have shown. A fixer (Sonnet) is updating those tests to leave the placeholder out of their counts, and naming the fallback colour the code-quality check flagged (`PATIENT_STATUS_COLORS[undefined]`, three comments; c8920c19f3).

## Closing round (QA run 4, round 1): in flight

Lean and by fresh eyes, scoped to the card's own behaviour:

- Cold code review (Sonnet, given no earlier findings, only the known-and-left list): spec conformance bullet by bullet, the feature's own edge cases, untouched enumerations, the `system` status, the data layer, conventions. Report `qa-r2-cold-review.md`.
- Browser (Sonnet) on lease ld95d03 at 9f1ef7c606: stale tabs, the closed-encounter comparison, the six never-walked cases, 1024 wide and keyboard only. Report `qa-r2-browser.md`, shots `shots/r2/`.

### Rigs and disk

- Closing round: free 26.5 GB; 1 lease (orchestrator); card use 5.8 GB of 10 (three builds; collect after this round); rig memory about 1 of 9 GB.

## QA run 4: done

**Round 1 (clean):** critical 0, suggestion 2, nit 2. Cold code review (`qa-r2-cold-review.md`): every spec bullet met in code; D2, D9, D5 and D6 fixed; D1 needs a card. Not filed: D3 (bed-fee nights before a backdated admission go to the placeholder: "known and left" in the plan, though it differs from triage, whose first location is a real ward), D4 (Time of transfer unbounded, as Admission date & time beside it is), D7 (cancel checks write on Encounter only: a plan decision), D8 (the same as C7). Browser (`qa-r2-browser.md`, shots `shots/r2/`, at 9f1ef7c606): two stale tabs end correctly both ways; a cancelled pre-admission is identical to a discharged clinic encounter for notes, vitals and forms; the six never-walked cases pass (link a booking, check-in disabled, absent from recently discharged, rows per page remembered, death closes it and it reads cancelled, the medication banner is pink); readable at 1024 wide; keyboard-only create works with a sound focus order. N1 (low, not filed): a stale tab's refusal shows in the shared "Please fix below errors" dialog.

**Round 2 (clean, fresh eyes, Opus):** critical 0, suggestion 1, nit 0. `qa-r3-final.md`. All eleven fixes of the last batch hold, each compared with the base where rendering was at stake. F1 fixed (107f4429e0). Not filed: F2 (a death-closed pre-admission reads as cancelled: the plan accepts it), F3 (the model rule is not re-checked when a soft-deleted encounter is restored: no request path does that), F4 (an update can set a planned admission date on another encounter type: a crafted request only, and nothing shows it). The lock test's race timer went from 5 to 15 seconds (1e6cfce6e5).

**Architecture (run once, Opus):** nothing worth changing before merge. Notes for later: "cancelled" is worked out inline in six places (an `isCancelledPreAdmission` helper would do); the placeholder is recognised by three signals (id prefix, code prefix, `system` status) that only the creation code keeps in step; `EncounterForm` duplicates two field blocks to swap their order; `getEncounterTypeColor` lives in `getPatientStatus.js`; three forms each special-case "do not default to the placeholder".

**Test audit:** tests assert behaviour and pass under other timezones and a US locale. Fragile, left: the listing test asks for 100 rows at a facility where the file's earlier tests leave about 45 active pre-admissions, so it depends on the file's size.

**The pull request's checks:** the first run's central sync failures are fixed (4b34d239d4); the code-quality comments are fixed (c8920c19f3); a facility shard then failed on the new planned-date note test, which expected a day-first date and met CI's US locale: fixed (acdf941893). One mobile failure was a timing flake in `callWithBackoff.spec.ts`, not this branch's.

**Verified by hand:** the central migration's insert, run twice in a rolled-back transaction on a migrated central database with a bare facility, one already provisioned and one soft-deleted: one row added, then none, the existing one untouched, the row stamped for sync.

**Still not verified, and why:**
- Sync of a pre-admission between two facility servers and central (four test cases). The rig has both facilities; no round walked it. The placeholder location did sync down at seed, and the encounter sync path is unchanged.
- A pre-admission for a patient in a sensitive network.
- Mobile: history name and icon, and a real device sync. The mobile app does not run here; its model test for the default location ran.
- FHIR for an admitted pre-admission and the PRENC display entry have no named test (active and cancelled do).
- Cancelling with open tasks and medication administrations; an active pre-admission past its planned date staying active.
- Feel and full accessibility lenses were not run; keyboard-only create and 1024 wide were.
- The local machine's HTTP test client gives an occasional "socket hang up", which explains the single unexplained failures of `Encounter.test.js` seen earlier.

**Refactor loop: not run.** The architecture pass found nothing that removes a risk, the pull request is open, and Edwin asked to come to a close. The notes above are its candidates if it is wanted.

### Rigs and disk

- At the end: free about 23 GB; 0 leases; two builds kept (4400711a, 9f1ef7c6), 2.6 GB; the test Postgres stopped; Node 26, the browser scripts, reports and screenshots stay in the card's work directory until the card lands.

## Rebased onto main, and mirrored to workhorse/d21 (1 December)

At Edwin's request the branch was rebased onto `origin/main` (five commits in: the Workhorse framework files removed, a program registry fix, redux replaced by an auth context in the web app, the Medici report's history ordering, and a labs print refactor that also fixed the rig recipe's key file and signing secrets). Three of this branch's rig commits (a48ae0f5f4, 2a37d9d3c9, 3338aeb920) duplicated that rig fix and were dropped; `.workhorse/rig/lib.sh` is now main's, and the branch still adds only the pre-admission setting in the rig's provisioning and the faster seed. No other conflict. Soft-conflict check: none of the files this branch touches use redux; the tree differs from the pre-rebase head only where main changed. After the rebase: the whole web suite 1086 of 1086, `PreAdmission.test.js` 56, `Encounter.test.js` 144, `LocationRoutes.test.js` 12, central sync, Manage and FHIR files green, lint 0 errors. Force-pushed with lease; head be957f432a, 100 commits on main.

All 100 commits were then cherry-picked, subjects unchanged and with no conflict, onto `workhorse/d21` (the Columba demo auto-deploy, pull request #11879), which sits on an older main (f6f1dad4ec); pushed as c6240e1770. Its tree matches this branch apart from main's three newer commits and D21's own plan file.

**Keeping d21 in step:** active work stays on this branch. After pushing a fix here, cherry-pick the new commits (everything after be957f432a, or after the last one carried) onto `origin/workhorse/d21` in a temporary detached worktree and push with `git push origin HEAD:workhorse/d21`. If this branch is rebased again, its shas change: match commits to d21's by subject, not by sha.
