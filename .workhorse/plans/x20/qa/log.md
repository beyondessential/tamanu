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

## Rounds

(none yet)

## Wound up for a client restart (fourth time)

Done since the last note:

- The six security findings are filed as issues and fixed, each test-first in its own commit: `710fc2b239` (cancelled pre-admission closed to PUT), `c6534aadb9` (placeholder location refused on create for other types), `fad3a1ce69` (row lock on cancel), `e9707b81d1` (facility id check on create), `b73fccec39` (facility location routes refuse system locations), `d4e8dd2467` (single-line cancellation reason, anchored note matchers in the encounter record printout). `PreAdmission.test.js` 49 of 49, `LocationRoutes.test.js` 7 of 7, `EncounterRecordModalNotes.test.jsx` 2 of 2. Tests need `DATABASE_URL=postgresql://sprite@localhost:54329/tamanu-facility-test`.
- The QA loop's run had already ended, so no round could be reported for it.

Rig diagnosis, corrected: the lease never reached `serve`. It sits in `seed`, at `provision`, after "Importing data definitions from workbook". The import is not hung: Postgres shows one `INSERT` after another, each waiting on `WalSync`, so every row pays a slow disk sync. It was still importing after ten minutes when the restart arrived, and the lease was released. The template is seeded once per commit, so each new commit pays this again. Next: let one seed run to the end alone and time it, or speed it up for the rig only (for example `synchronous_commit = off` on the rig's template database, set in `seed` before `provision`).

Still waiting, in order: get a lease up at the current head; walk the six jobs in a browser; the refactor loop (no round begun).
