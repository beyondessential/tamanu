# Pre-admission encounter type

Tech design notes for the [pre-admission encounters spec](../../../specs/encounters/pre-admission.md) (PREADM). No build checklist yet.

The guiding decision is that a pre-admission is just another encounter type. It is the patient's one active encounter, it always has a real location in the database, and nothing about sync, facility scoping or the one-active-encounter rule changes.

## Encounter type

- New value `ENCOUNTER_TYPES.PRE_ADMISSION = 'preAdmission'` in `packages/constants/src/encounters.ts`, with label "Pre-admission" and an abbreviation. It is left out of `ENCOUNTER_TYPE_PATIENT_STATUSES`, so it has no patient status.
- `encounters.encounter_type` is a plain varchar with model-level validation only, on server and mobile, so no migration is needed for the type itself.
- No encounter-type record in the codebase is exhaustive in TypeScript, so every gap is silent at build time. The touchpoints below are the checklist's raw material.
- Feature setting `features.preAdmission` (global scope, boolean, default false). `features` is already exposed to web as a group.

## Location: a hidden placeholder per facility

Decided with Edwin: a pre-admission is stored against a per-facility placeholder location, and no area or location is shown on a pre-admission's create form, edit form or encounter view.

A truly empty location was ruled out. Today it cannot be created at all (`mustHaveLocation` on the model, and `onCreateEncounterMarkPatientForSync` inserts the location's facility into a NOT NULL column). Beyond that, sensitive-network sync scoping reaches an encounter and its children only through the location's facility, about 15 queries scope by `locations.facility_id` and would drop the encounter, and about 7 screens and printouts read `encounter.location` without a null check.

How the placeholder works:

- One location per facility, named "Pre-admission", with a deterministic id and code derived from the facility id (a shared helper, e.g. `getPreAdmissionLocationId(facilityId)`), so either server can find it without a lookup table or a new column.
- No area (`locationGroupId` null), so the encounter history's Area column is blank without special casing.
- `maxOccupancy` null, so `Location.getAvailability()` always returns available and any number of pre-admissions can sit in it.
- `visibilityStatus` is a new value, `system`, meaning a record the system manages and staff never pick. The existing values are only current, historical and merged, and none of them describes this. Every location consumer filters on `= current` (the location suggester, the bed management query), so any non-current value hides the placeholder with no change to them. The `!= historical` filters in the codebase are all on other record types (surveys, programs, vaccine schedules, insurance plans).
- What the new value costs: add it to `VISIBILITY_STATUSES` and `HIDDEN_VISIBILITY_STATUSES`, give it a label in `TranslatedVisibilityStatus`, and add it to the dbt `accepted_values` test on `locations.visibility_status`. It stays out of `NONPATIENT_VISIBILITY_STATUS_VALUES`, so an admin cannot set it from the reference data Manage tab or an import.
- To handle at build: the reference data export and import round trip, and the Manage tab, must neither trip on the placeholder row nor flip it to current. Leaving system rows out of both is the simplest way.
- `Location` is `PULL_FROM_CENTRAL`, so the placeholder has to be created on central and synced down. A facility server cannot create it.
- Central provisions it with one idempotent function that inserts the missing placeholder for every facility while `features.preAdmission` is on. It runs after a settings save in the admin panel, and from a small scheduled task so that a facility created later also gets one.
- Switching the setting off leaves the placeholders in place, since existing pre-admissions still point at them.

On the facility server:

- `createEncounterSchema` accepts a pre-admission without `locationId`, and the create route fills in the facility's placeholder. A missing placeholder (not yet synced) is a clear error, not a crash.
- The create route rejects a pre-admission while the feature setting is off.
- Admitting has to move the encounter off the placeholder: the update is rejected when the type changes from pre-admission to admission without a location other than the placeholder.

Known and accepted: outside the encounter view, anything that prints or lists an encounter's location will show "Pre-admission" for one, such as the location line on a lab request printout, and the system note on admission will read "Changed location from 'Pre-admission' to ...".

## Planned admission date

A pre-admission exists so that staff can record against it in the present, well before the planned admission: forms, notes, and even vitals reported from home. So the encounter starts when it is created, and the planned admission date is held separately.

- New nullable column `encounters.planned_admission_date`, a date-only string, set on a pre-admission. One DDL-only server migration, the matching mobile migration and entity field, and the dbt model regenerated and documented.
- `startDate` on a pre-admission is the time it was created, as for any other encounter. Everything that checks a record against the encounter's start then behaves as usual with no special cases.
- This replaces an earlier idea of holding the planned date in `startDate`, which needed no migration but left the encounter starting in the future. That breaks at least: the prescription routes, which reject a prescription starting before the encounter's start (`medication.js`, two places), and the MAR view and date selector, whose earliest day is the encounter's start and latest is two days from now.
- Admitting rewrites `startDate` from the admit modal's "Admission date & time", as it does when admitting from triage or clinic today, so records made during the pre-admission predate the admission's start in the same way triage records do.
- The planned admission date stays on the encounter after admission. Nothing shows it then.
- Display: the patient summary card, encounter view, and history Date column show the planned admission date for an active pre-admission, where other types show the start date.

## Creating and editing

- `ENCOUNTER_OPTIONS` (`packages/web/app/constants/encounters.js`) gets the pre-admission entry: icon, pink (`Colors.pink`, Pink-T 100) and its 10% background. Missing from here, `MoveModal` and `DiagnosisPane` crash and `EncounterForm` rejects the type.
- `SelectEncounterTypeModal` filters the option out when the setting is off, and gains the description. The five-option layout wraps to a second row as in the design.
- `EncounterForm` for a pre-admission: date-only "Planned admission date" in place of the start date and time, no location field, diet shown (currently inpatient only), title and actions per the design.
- `EditEncounterModal` has a template per encounter type and renders "No edit template for this encounter type found" otherwise, so it needs a pre-admission template with the same fields as creation.

## Encounter view and patient summary

- Colour comes from patient status today (`PATIENT_STATUS_COLORS`, falling back to blue for no status). Pre-admission needs colour by encounter type in: `PatientEncounterSummary`, `PatientHistory` status indicator (currently emits `1px solid undefined` for no status), `TopBar` dot, `RecentlyViewedPatientsList`, `PatientMedicationPane`.
- `EncounterView.getHeaderText`, `getEncounterStartDateLabel` ("Planned admission date") and `CheckInModal` titles each need a pre-admission case.
- `EncounterInfoPane`: hide location, show diet, show the planned admission date as a date.
- `PatientEncounterSummary`: hide the location and the "Current admission" status line for a pre-admission.
- `PatientHistory` date cell: planned admission date alone for an active pre-admission.
- `EncounterActions`: for an active pre-admission, show only Admit to hospital, with Edit encounter details and Cancel pre-admission in the overflow menu. Today `isProgressionForward` has no entry for the type, so Admit would be missing while Prepare discharge and Move patient would show.

## Admitting

- Reuses `MoveModal` with `newEncounterType` admission. For a pre-admission it differs in three ways: Area and Location are required and start empty (not prefilled with the placeholder), the finalise or plan choice is not offered even when `features.patientPlannedMove` is on, and a required "Time of transfer" field is shown.
- "Time of transfer" maps onto the existing `submittedTime` the modal already sends as the current time. The server uses it to date the encounter history snapshot and the system notes, so no server change is needed for it.
- The system note text is built with `capitalize`, which lower-cases the rest of the word, so the note reads "Changed encounter type from 'Preadmission' to 'Admission'". `EncounterRecordModal` then parses that note and lower-cases it to look the type up, which fails for a camelCase value. Fix by matching parsed types case-insensitively against the known types, which also repairs the same latent problem for `surveyResponse`.

## Cancelling

- A new facility route (e.g. `POST /encounter/:id/cancelPreAdmission`) that checks write on Encounter, checks the encounter is an active pre-admission, and ends it through the existing `Encounter.update` discharge path, with the current user as discharger and a system note carrying the reason: "Cancelled pre-admission. Reason: ...".
- Going through the existing path keeps every side effect of ending an encounter: tasks ended, administration records cleaned up, discharge drafts cleared. It also creates the `Discharge` record that `onDischarge` always creates.
- No new column. A cancelled pre-admission is recognisable as an ended encounter whose type is still pre-admission, because an admitted one has changed type. The reason lives in the system note.
- UI for an ended pre-admission: the history row is marked cancelled, and the encounter view offers the encounter record but not a discharge summary.
- A patient's death closes an active pre-admission through the existing dischargers, which act on every open encounter. It then reads as cancelled, which is accurate enough.

## Listing

- `PatientListingView` gains a Pre-admissions view beside the inpatient and outpatient ones: a new filter in `patientFilters.js` (`encounter_type = 'preAdmission'`, scoped to the facility through the placeholder location like the others), a sort key and a search field on the planned admission date, a new `PatientSearchKeys` entry so the search is kept, and a new `TABLE_PAGE_SIZE_PREFERENCE_KEYS` entry.
- Route `/patients/pre-admission` in `PatientsRoutes.jsx`; sidebar item `patientsPreAdmissions` in `FacilityMenuItems.jsx` with `enabledBySetting: 'features.preAdmission'`; matching entry under `layouts.sidebar.patients` in the settings schema.
- `RecentlyViewedPatientsList` takes the encounter type filter and the pink colour.
- Query cost: the listing reuses the existing latest-open-encounter subquery with one more equality filter on the indexed `encounter_type`, so no new index.

## Elsewhere

- **Location bookings:** `LocationBookingDrawer` hard-codes the encounter types its Link encounter suggester offers; add pre-admission.
- **Bed management:** the `currentPatient` filter in `patientFilters.js` excludes a list of types; add pre-admission so pre-admitted patients are not listed as current patients.
- **Invoicing:** `Invoice.automaticallyCreateForEncounter` runs for every type except form response and vaccination, so a pre-admission gets an invoice when invoicing is on, and it carries into the admission. Left as is.
- **Discharge dispositions:** `DischargeModal` throws for an unknown patient status when `features.filterDischargeDispositions` is on. Not reachable while Prepare discharge is hidden, but worth a guard.
- **FHIR:** an unmapped type materialises with an empty class and status "in-progress". Map pre-admission to class `PRENC`, status "planned" while active and "cancelled" once ended as a pre-admission. `FHIR_ENCOUNTER_STATUS` already has both statuses; check `PRENC` is in `FHIR_ENCOUNTER_CLASS_DISPLAY`.
- **Mobile:** the mobile app keeps its own `EncounterType` object, names and icons (`types/IEncounter.ts`, `ui/helpers/constants.ts`). Add the type, name and icon so a pre-admission reads correctly in mobile history. The only mobile migration is the planned admission date column. Mobile attaches forms and vaccines to any open encounter, which includes a pre-admission.
- **dbt:** `database/model/public/encounters.yml` and `encounter_history.yml` have `accepted_values` tests on the type, and the `.md` docs list the values; add the new one.
- **Fake data and tests:** `fake-data` and the demo data pick encounter types at random from the full list, so tests will start generating pre-admissions. Check the suites that loop over every type (`Encounter.test.js`, `RecentlyDischargedPatients.test.js`).
- **Recently discharged patients:** lists only types with a patient status, so a cancelled pre-admission is excluded with no change, as the RDISCH spec says.

## Not changing

- The one-active-encounter rule (`encounter.js` create route) counts any open encounter, which is exactly the behaviour wanted.
- Appointment check-in is disabled while a patient has any current encounter, including a pre-admission.
- Outpatient auto-discharge only closes clinic encounters, so a pre-admission whose planned date passes stays active until admitted or cancelled.
- Sync, sync lookup, and facility scoping: unchanged, because every pre-admission has a location in its facility.

## Settled with Edwin

- The cancellation reason lives in the system note only. No stored field.
- Where invoicing is on, a pre-admission opens an invoice on creation like any other type, and it carries into the admission.
- Printouts made from a pre-admission show "Pre-admission" as the location.
- FHIR and mobile are both mapped in this card, as described under Elsewhere.

## Design: this card needs none

The design loop's step 0 call, recorded here with its reason.

Every surface this card touches is already designed, and each one follows a pattern the app already has:

| Surface | Designed in | Pattern it follows |
|---|---|---|
| Create encounter modal with Pre-admission | `figma-create-encounter-pre-admission-disabled.png` (four options in one row, which is what we build once Telehealth is out) | the shipped `SelectEncounterTypeModal` |
| Pre-admission create and edit form | `figma-create-pre-admission-form.png` | `EncounterForm` in its `FormGrid` |
| Pre-admission encounter view | `figma-pre-admission-encounter-view.png` | `EncounterInfoPane` |
| Admit to hospital | `figma-admit-to-hospital.png` | `MoveModal` admitting from triage or clinic |
| Cancel pre-admission | `figma-cancel-pre-admission.png` | `ConfirmModal` |
| Pre-admissions listing | `figma-pre-admissions-listing.png` | the Inpatients and Outpatients listings |
| Patient summary card, encounter history row | the card and row in `figma-patient-summary-encounter-and-pre-admission.png` | `PatientEncounterSummary` and `PatientHistory` |

So there is no direction to choose. Diverging into three directions would re-open a design the product designer has settled and the spec is written to, criterion by criterion.

The deviations from the designs are subtractions the spec already states, each keeping the same grid: no Area or Location on the create form, the edit form or the encounter view, and no Telehealth option. The build is compared against the filed screenshots and the spec rather than against a mockup of our own.

What this leaves for the build to get right, rather than for a design round to decide: the pink colour coding carried through every surface that colours by encounter type, and the four-option row in the Create encounter modal.

---

# Build loop

## The brief

- **Card and surface:** X20, the Pre-admission encounter type: a new encounter type, its create and edit forms, its encounter view actions, the admit and cancel modals, and a Pre-admissions patient listing.
- **The ask, in the user's words:** "Supports creation of a pre-admission encounter... Another encounter may be open while a patient has an active pre-admission" (the Slab notes), narrowed on the call to "it's just another encounter type, and only one can exist at a time" (YAGNI).
- **Reference product:** none. The reference is the Figma design, filed as screenshots in `.workhorse/design/mockups/x20/`, and the app's own neighbouring surfaces.
- **Decisions already made:** everything under "Settled with Edwin" and "Design: this card needs none" above, and the spec PREADM. Do not reopen them.
- **Out of scope:** a second encounter open alongside a pre-admission; more than one active pre-admission; choosing an area or location before admission; Telehealth.
- **Delivery:** one PR on this card.
- **Phase to stop at:** build, then rounds.

## The jobs

1. **Book a pre-admission.** A booking clerk, when a surgeon books a patient for surgery next month, opens a pre-admission with its planned admission date, department and supervising clinician. Done: it is the patient's current encounter, and the patient appears in the Pre-admissions listing.
2. **Prepare the patient.** A pre-admission nurse, in the weeks before, records clinical history, a form the patient filled in, and vitals the patient reported from home, against the pre-admission, today, while its planned admission date is still in the future. Done: each record saves and shows on the encounter.
3. **Admit on the day.** A ward clerk, on the morning of surgery, admits the patient to a bed. Done: a hospital admission with area and location, everything recorded carried over, a system note recording the change, and the bed shown as occupied.
4. **Call it off.** A booking clerk, when the surgery is cancelled, cancels the pre-admission with a reason. Done: the encounter is closed, the history row reads cancelled, the reason is on the encounter, and the patient can be given a new encounter.
5. **See who is coming.** A charge nurse reviews the facility's active pre-admissions, searching by name or planned admission date, leaves the page and comes back to the same search. Done: the listing answers, and the search is still there.
6. **Turn it on.** A system administrator switches the type on for a deployment. Done: the option, the listing and the sidebar item appear, each facility has its pre-admission location, and with the setting off none of them show.

## Design

Decided above under "Design: this card needs none". New UI follows the filed Figma screenshots and the neighbouring surfaces. No feature batch in this run may add a surface or change a layout without bringing the design loop back for it.

## Feature ledger

**Asked** (fixed, may be refined, never dropped)

- A pre-admission encounter type: create, view, edit, admit to hospital, cancel.
- Area and location optional (narrowed on the call and in the spec to: not captured at all until admission).
- Only one pre-admission at a time.
- Linkable to a location booking.
- A Pre-admissions patient listing, with its search retained.
- Able to be switched off for a deployment.
- The Create encounter modal updated to the new design.

**In** (decided, with the job each serves)

- Planned admission date in its own column, so records are made in the present against an encounter whose admission is in the future (job 2). Evidence: the prescription routes and the medication administration view both bound records by the encounter's start date.
- A per-facility "Pre-admission" placeholder location, hidden by a new `system` visibility status (jobs 1 and 6). Evidence: an encounter's facility is derived from its location, and a null location breaks creation, sync scoping and about seven screens.
- Pink colour coding through every surface that colours by encounter type (jobs 1, 3, 5).
- Cancelling closes the encounter through the existing discharge path, with the reason in a system note (job 4).

**Changed and cut**

- Cut: a second encounter open alongside a pre-admission, and the three surfaces that serve it. Cut on the call as YAGNI.
- Changed: Area and Location, optional in the design, are not shown at all before admission.

**Backlog** (candidates for a feature round)

- (empty at the start of the run)

**Out** (do not build)

- More than one active pre-admission per patient. Ruled out by the user.
- Telehealth. Ruled out by the user.
- A stored cancellation-reason field. Ruled out by the user; the system note carries it.
- An invoice that waits until admission. Ruled out by the user; a pre-admission opens one like any other type.

## Shared components fence

These are the shared registries and components the work is expected to change, because they are where the app enumerates encounter types. Changing any other shared component needs a reason here and a before-and-after screenshot of every place it appears.

- Constants: `packages/constants/src/encounters.ts`, `enumRegistry.ts`, `fhir.ts`, `userPreferences.ts`; mobile's `App/types/IEncounter.ts` and `App/ui/helpers/constants.ts`.
- Settings: `packages/settings/src/schema/global.ts`.
- Server: `packages/database/src/models/Encounter.ts`, `Location.ts`; `packages/shared/src/schemas/facility/requests/createEncounter.schema.ts`; `packages/facility-server/app/routes/apiv1/encounter.js`, `patient/patientFilters.js`, `patient/patient.js`; FHIR `Encounter/getValues.ts`.
- Web: `constants/encounters.js`, `constants/patient.js`, `utils/getPatientStatus.js`, `utils/getEncounterStartDateLabel.jsx`, `components/SelectEncounterTypeModal.jsx`, `components/PatientHistory.jsx`, `components/TopBar.jsx`, `components/RecentlyViewedPatientsList.jsx`, `components/Sidebar/FacilityMenuItems.jsx`, `forms/EncounterForm.jsx`, `views/patients/PatientListingView.jsx`, `views/patients/components/{EncounterActions,MoveModal,EditEncounterModal,PatientEncounterSummary}.jsx`, `views/patients/panes/EncounterInfoPane.jsx`, `views/patients/EncounterView.jsx`.

## Technical design review: what changed

A fresh-eyes review of the design above (report kept in the card's work directory as `design-review.md`) found both load-bearing decisions sound, with these changes. Each is decided here; overrule any of them by saying so.

**Placeholder location: provisioned always, not when the setting is switched on.**

- One central-only DML migration inserts the placeholder for every existing facility, and a `Facility` `afterCreate` hook creates it for every facility made afterwards. Both use `INSERT ... ON CONFLICT (id) DO NOTHING`, since `locations.id` and `code` are unique and the constraint is deferrable.
- This replaces the settings-save hook and the scheduled task. It removes the window where the setting has reached a facility server before its location has, and the gap for a facility created after the setting was switched on. Facilities arrive on a facility server through sync with hooks off, so only central ever creates one.
- The cost is a hidden row per facility where the feature is off. Nothing a user sees differs from the spec's "switching it on gives each facility a location": with the setting on, every facility has one. Recorded as a build decision rather than a deviation, because the row is not visible in any location picker, bed management, the reference data export or the Manage tab.

**The `system` visibility status needs guards the design did not have.**

- The reference data importer validates against every visibility status and defaults a blank cell to current, so an export and re-import would flip the placeholder to current. The Manage tab's save does no server-side check either. So: placeholder rows are left out of the reference data export, and the importer and the Manage tab refuse writes to a `system` row, following the existing `systemRequired` pattern.
- `LAB_TEST_TYPE_VISIBILITY_STATUSES` spreads `VISIBILITY_STATUSES`, so it must not pick up `system`.
- `historical` would be no safer: it is listable and restorable from the Manage tab.

**Planned admission date: no mobile migration.** The mobile `Encounter` entity already leaves out `estimatedEndDate`, mobile sync drops columns its model does not declare, and the spec is desktop-only. The server migration and the dbt model stand.

**Admitting.** With `features.patientPlannedMove` on, `MoveModal` starts in plan mode and submits `plannedLocationId`. Hiding the choice is not enough: for a pre-admission the modal uses the plain location path. Location is only required today once an area is chosen, so Area needs its own required rule.

**Cancelling.** Confirmed workable through `Encounter.update({ endDate, discharge: { dischargerId }, systemNote })` from a dedicated route, which bypasses the "Patient discharged by" note the general update route adds. "Ended and still a pre-admission" is a reliable test for cancelled, because admitting changes the type. The encounter history lists whoever cancelled it as the discharging clinician, so the row has to read cancelled.

**FHIR.** `PRENC` is not in `FHIR_ENCOUNTER_CLASS_DISPLAY` and has to be added. Status: planned while active, cancelled once ended as a pre-admission.

**Known and left:** bed-fee nights between a backdated admission time and the admit are attributed to the placeholder and skipped, the same shape as admitting from a clinic today.
