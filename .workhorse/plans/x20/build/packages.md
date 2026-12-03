# X20 work packages

Rules every package follows, then the packages. Each package is a brief an implementing agent can finish without asking anything.

## Rules for every package

- **Working directory** is the card's worktree. Run everything from there; never cd to the bare repo.
- **Read first:** `AGENTS.md` and the rules it points at, especially `llm/project-rules/git-workflow.md`, `coding-rules.md`, `important-project-rules.md`, `translations.md`, `settings.md`, `sequelize-transactions.md`, and `packages/database/CLAUDE.md` for anything touching the database.
- **The spec is `specs/encounters/pre-admission.md`** (PREADM). The design decisions are in `.workhorse/plans/x20/plan.md`. Neither is yours to change: if one is wrong, say so in your report and carry on.
- **Commits:** `type(scope): X20: description`, from the allowed type list. Commit only your own paths, with `git commit -F <message-file> -- <paths>`. Never `git add -A`, never `--amend`, never `git stash`: other agents are working in the same worktree. Commit per item, not once at the end.
- **Australian/NZ English** in every string, comment and message.
- **Every user-facing string** is wrapped in `TranslatedText`, `TranslatedEnum` or `TranslatedReferenceData`, with a stable literal `stringId` and the English as `fallback`.
- **Settings, not config files,** for anything configurable.
- **Transactions** are managed (`sequelize.transaction(async () => ...)`) and the transaction object is never passed down.
- **Migrations** are created with the repo's script (`npm run create-migration -- <name>` at the root, `npm run migrate-create <name>` in `packages/mobile`), never hand-named. Never mix DDL and DML in one migration. A server migration gets its mobile counterpart in the same package.
- **Prefer what exists.** Before writing a component, helper or query, find the one the codebase already has. Say in your report what you reused.
- **Do not start servers or databases yourself.** The rig does that. Do not run `npm install` or `npm ci`: dependencies are installed at the root by the orchestrator.
- **Do not touch** `.workhorse/plans/`, `specs/`, or any file another package owns.
- **Report in at most 10 lines:** what you changed, commit shas, what you ran and its result, and anything you could not do under a "Blocked" heading.

## Contracts settled before the build

These are fixed. Build against them; do not redesign them.

| Thing | Value |
|---|---|
| Encounter type | `ENCOUNTER_TYPES.PRE_ADMISSION = 'preAdmission'`, label `Pre-admission`, abbreviation `PA`, no patient status |
| Feature setting | `features.preAdmission`, boolean, default `false`, global scope (so it reaches web through the `features` group, which is already `exposedToWeb`) |
| Planned admission date | `encounters.planned_admission_date`, nullable, date-only (`dateType`), model field `plannedAdmissionDate` |
| Encounter start | a pre-admission's `startDate` is the time it was created, as for every other type |
| Placeholder location | one per facility: id `location-preadmission-${facilityId}`, code `preadmission-${facilityId}`, name `Pre-admission`, `facilityId` set, `locationGroupId` null, `maxOccupancy` null, `visibilityStatus` hidden |
| Page size key | `TABLE_PAGE_SIZE_PREFERENCE_KEYS.PRE_ADMISSIONS` |
| Listing route | `/patients/pre-admission`, sidebar key `patientsPreAdmissions` |
| Colour | pink: `TAMANU_COLORS.pink` (`#D10580`) with its 10% background `#FBE7F3` |

## Packages

- **P1 Constants and the feature setting** — the encounter type, its labels, the page-size key, `features.preAdmission`. *Launched.*
- **P2 Database** — the `planned_admission_date` migration (server and mobile), the `Encounter` model field, the placeholder-location helper, the dbt model.
- **P3 Central provisioning** — creating the placeholder location per facility, idempotently.
- **P4 Facility server** — create, edit, cancel and the listing query.
- **P5 Web: the create flow** — the Create encounter modal and the pre-admission form.
- **P6 Web: the encounter view** — header, info pane, actions, admit, edit, cancel.
- **P7 Web: the listing, the sidebar and the colour coding.**
- **P8 FHIR and mobile.**

Each package's full brief is in the agent's prompt; this file records the shared rules and the contracts, which are what must not drift between them.
