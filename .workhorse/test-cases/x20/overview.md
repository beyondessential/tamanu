# X20 test cases: pre-admission encounters

The scenarios card X20 owes, for the [pre-admission spec](../../../specs/encounters/pre-admission.md) (PREADM). A ticked case names what exercised it: the automated test on the branch, as `[file: test title]`, or the browser run that walked it, as `[browser, QA round N at <commit>: screenshots]` (the screenshots and scripts are in the card's rig work directory, not the repository). An unticked case is still owed.

Test files are abbreviated: `PreAdmission.test.js` is `packages/facility-server/__tests__/apiv1/PreAdmission.test.js`, `preAdmission.test.ts` is `packages/database/__tests__/models/preAdmission.test.ts`, and web tests are under `packages/web/__tests__/`.

## What a pre-admission is

- [x] With `features.preAdmission` on, open the encounter type list for a patient with no active encounter: Pre-admission is offered, described as "Record details of an admission ahead of time" (verifies spec: PREADM) [browser, QA round 1 at 3338aeb920: shots/r1/02]
- [x] With `features.preAdmission` off, open the Create encounter modal: Pre-admission is not offered (verifies spec: PREADM) [forms/EncounterForm.test.jsx: omits the Pre-admission option when features.preAdmission is off]
- [x] With the feature on, the Create encounter modal does offer Pre-admission [forms/EncounterForm.test.jsx: shows the Pre-admission option when features.preAdmission is on]
- [x] With the feature off, post a pre-admission to the create route: it is refused [PreAdmission.test.js: with the feature off, is refused]
- [x] Create a pre-admission for a patient who has an active encounter: refused (verifies spec: PREADM) [PreAdmission.test.js: is refused when the patient already has an active encounter]
- [x] Create a pre-admission, then try to start a clinic encounter for the same patient: refused while it is active (verifies spec: PREADM) [PreAdmission.test.js: stops a clinic encounter being created while it is active]
- [x] Create a pre-admission, then open the Create encounter modal for the patient from the UI: no encounter can be started until the pre-admission is admitted or cancelled [browser, QA round 1 at 3338aeb920: shots/r1/06 (the summary card offers View encounter only; no Admit or check in action)]
- [x] A pre-admission lands in the facility's placeholder location and starts now, not at the planned date [PreAdmission.test.js: lands in the placeholder location, starting now]
- [x] A planned admission date is refused on any other encounter type, and other types still create as before [PreAdmission.test.js: refuses a planned admission date on any other type; still creates an ordinary encounter]
- [x] A pre-admission requires a planned admission date at the model level; other types do not [preAdmission.test.ts: rejects a pre-admission without a planned admission date; does not require it for other encounter types]
- [x] Open an active pre-admission: the patient is not shown as an inpatient, outpatient or emergency patient (verifies spec: PREADM) [browser, QA round 1 at 3338aeb920: shots/r1/76, 77, 77b]
- [x] Open an active pre-admission in the encounter view: every tab other encounters have (notes, forms, vitals, requests) is present (verifies spec: PREADM) [browser, QA round 1 at 3338aeb920: shots/r1/10]

## Creating a pre-admission

- [x] Choose Pre-admission: the form is titled "Create encounter | Pre-admission", with Cancel and Create encounter actions and the encounter type shown unchangeable (verifies spec: PREADM) [browser, QA round 1 at 3338aeb920: shots/r1/03b]
- [x] The form has a required date-only Planned admission date, and no location or start date field [forms/EncounterForm.test.jsx: has a required date-only planned admission date and no location or start date]
- [x] Submitting with the planned admission date empty is blocked; no location or start date is required [forms/EncounterForm.test.jsx: requires the planned admission date but not a location or start date]
- [x] Submit with Department or Supervising clinician empty: each is flagged as required (verifies spec: PREADM) [browser, QA round 1 at 3338aeb920: shots/r1/04b]
- [x] Post without a planned admission date, or with an empty one: refused [PreAdmission.test.js: is refused without a planned admission date; is refused with an empty planned admission date]
- [x] Post with no area and no location: created against the placeholder location [PreAdmission.test.js: lands in the placeholder location, starting now]
- [x] Post with a location: refused, since none can be chosen [PreAdmission.test.js: is refused with a location]
- [x] Leave Patient type, Referral source, Diet and Reason for encounter blank (empty strings): accepted as not given [PreAdmission.test.js: treats empty optional fields as not given]
- [x] The other encounter types keep their required location and have no planned admission date [forms/EncounterForm.test.jsx: keeps the required location and has no planned admission date]
- [x] Checking in from a location booking with a pre-admission type: the form values and submitted body carry no location field, the clinician is kept, and an ordinary type still prefills the location [forms/EncounterForm.test.jsx: never carries a location into the form values or the submitted body; still prefills the location for an ordinary type]
- [x] The pre-admission form orders Patient type before Referral source (as the design), and other types keep Referral source first [forms/EncounterForm.test.jsx: puts Patient type before Referral source on a pre-admission; leaves Referral source before Patient type on other types]
- [x] Post a pre-admission with `__proto__`, `constructor`, `hasOwnProperty`, `global` or an unknown facility: refused as a client error saying a facility of this server is required, never a 500 [PreAdmission.test.js: is refused as a client error for the facility %s]
- [x] Create a pre-admission at a facility whose placeholder has not synced down: a clear refusal, not a crash [PreAdmission.test.js: is refused when the facility has no placeholder location yet]
- [x] Create a pre-admission with invoicing on: an invoice opens as for any other type [PreAdmission.test.js: with invoicing on opens an invoice on creation]

## Recording against a pre-admission today

- [x] Add a note to a pre-admission planned for next month: accepted [PreAdmission.test.js: accepts a note on a pre-admission planned for next month]
- [x] Prescribe a medication starting today on a pre-admission planned for next month: accepted [PreAdmission.test.js: accepts a prescription starting today]
- [x] Submit a form response against a pre-admission planned for next month: saved and shown on the encounter (verifies spec: PREADM) [browser, QA round 1 at 3338aeb920: shots/r1/19]
- [x] Record vitals, as if reported from home, against a pre-admission planned for next month: saved and shown on the Vitals tab (verifies spec: PREADM) [browser, QA round 1 at 3338aeb920: shots/r1/14]
- [x] Open the medication administration view on a pre-admission planned for next month: the dates shown include today [browser, QA round 1 at 3338aeb920: shots/r1/25]
- [x] A new procedure on a pre-admission has no default location or area, so the user must choose; any other encounter keeps its location and area as the default [components/ProcedureModal.test.jsx: leaves the location unset for an encounter at the pre-admission placeholder; defaults to the encounter's location and area for an ordinary encounter]

## Viewing and editing

- [x] View encounter from the patient summary card: the encounter view shows type, planned admission date, department, supervising clinician, patient type, referral source, diet and reason for encounter, and no location (verifies spec: PREADM) [browser, QA round 1 at 3338aeb920: shots/r1/10]
- [x] The encounter view's start label reads "Planned admission date" [browser, QA round 1 at 3338aeb920: shots/r1/10]
- [x] Admit to hospital is the only action button, with Edit encounter details and Cancel pre-admission in the overflow menu (verifies spec: PREADM) [views/patients/EncounterActions.preAdmission.test.jsx: offers only Admit to hospital, with Edit and Cancel in the menu]
- [x] An admission still offers Prepare discharge, Move patient and its menu [views/patients/EncounterActions.preAdmission.test.jsx: still offers Prepare discharge, Move patient and its menu]
- [x] Choose Edit encounter details: the form has the same required and optional fields as creating, with no "No edit template" message (verifies spec: PREADM) [browser, QA round 1 at 3338aeb920: shots/r1/51b]
- [x] Edit the planned admission date through the update route: saved [PreAdmission.test.js: edits the planned admission date]
- [x] Editing the planned admission date writes a system note with the old and new dates, and an edit that leaves it unchanged writes none [PreAdmission.test.js: records a change of planned admission date in a system note; writes no planned admission date note when the date is unchanged]
- [x] Edit with an invalid planned admission date: refused [PreAdmission.test.js: refuses an invalid planned admission date]

## Admitting

- [x] Admit to hospital opens the admission move modal [views/patients/EncounterActions.preAdmission.test.jsx: opens the move modal for an admission from Admit to hospital]
- [x] The admit form starts with Area and Location empty, Time of transfer set to now, and the existing details prefilled (verifies spec: PREADM) [views/patients/MoveModal.preAdmission.test.jsx: starts with no location, the time of transfer now, and the existing details prefilled]
- [x] Submit with Area, Location or Time of transfer empty: blocked (verifies spec: PREADM) [views/patients/MoveModal.preAdmission.test.jsx: requires area, location and time of transfer]
- [x] The admit modal states the change from Pre-admission to Hospital admission, each type underlined in its colour (verifies spec: PREADM) [browser, QA round 1 at 3338aeb920: shots/r1/30c]
- [x] Admit with `features.patientPlannedMove` off and on: the modal offers no plan-move choice and submits `locationId` and `submittedTime`, never `plannedLocationId` (verifies spec: PREADM) [views/patients/MoveModal.preAdmission.test.jsx: submits locationId and submittedTime, never plannedLocationId, with planned moves false/true]
- [x] Admit into a real location: the type becomes admission, the location is the chosen one, and system notes record the change of type and of location (verifies spec: PREADM) [PreAdmission.test.js: admits into a real location, writing the system notes]
- [x] The encounter record's type history built from the real admit note ('Preadmission' to 'Admission') yields the preAdmission then admission keys, and a form response yields surveyResponse, so the printout shows the type [components/EncounterRecordModalNotes.test.jsx: maps an admitted pre-admission back to the encounter type keys; maps a form response back to the encounter type key]
- [x] The encounter record's location history built from the admit note ('Pre-admission' to 'Emergency Department, Bed 1') gives the placeholder a blank area rather than the text "False", then the real area and bed [components/EncounterRecordModalNotes.test.jsx: gives a location with no area a blank area, never false]
- [x] Admitting a pre-admission: Time of transfer sits on its own row above the Patient care heading, and the location section reads "Location" / "Confirm or select the patient location below." [views/patients/MoveModal.preAdmission.test.jsx: puts Time of transfer above Patient care and words the location section for confirming]
- [x] Admitting another encounter type keeps the "Move location" / "Select new patient location." wording and adds no Time of transfer [views/patients/MoveModal.preAdmission.test.jsx: keeps the move wording and adds no Time of transfer for another type being admitted]
- [ ] The type-change system note reads with the type names legibly ("Pre-admission" to "Hospital admission") and the encounter record modal parses it without error
- [x] Admit, then check the encounter: everything recorded during the pre-admission (note, form, vitals, prescription) is still on it (verifies spec: PREADM) [browser, QA round 1 at 3338aeb920: shots/r1/36 to 39]
- [x] Admit into a bed: bed management shows the bed occupied by the patient (verifies spec: PREADM) [browser, QA round 1 at 3338aeb920: shots/r1/40]
- [x] Admit: the admission starts at the Admission date & time chosen, and the planned admission date is no longer shown [browser, QA round 1 at 3338aeb920: shots/r1/35b]
- [x] Server refuses a change to any type but admission, a discharge, a discharge end date, a location or planned location without a type change, admitting without a location, admitting into the placeholder, and admitting with a planned move; the encounter is unchanged [PreAdmission.test.js: refuses %s (each row)]
- [x] Server refuses changing another encounter to a pre-admission, and moving another encounter into the placeholder location [PreAdmission.test.js: refuses changing another encounter to a pre-admission; refuses moving another encounter into the placeholder location]

## Cancelling

- [x] Choose Cancel pre-admission: the confirmation warns it cannot be undone, takes an optional reason, and offers Go back and Cancel pre-admission (verifies spec: PREADM) [browser, QA round 1 at 3338aeb920: shots/r1/54b]
- [x] Confirm with a reason: the reason is posted to the cancel route, then the user returns to the patient [views/patients/CancelPreAdmissionModal.test.jsx: posts the reason to the cancel route, then returns to the patient]
- [x] The cancellation reason field stops at the 255 characters the server accepts [views/patients/CancelPreAdmissionModal.test.jsx: limits the reason to the 255 characters the server accepts]
- [x] Confirm with the reason blank: no reason is sent [views/patients/CancelPreAdmissionModal.test.jsx: omits the reason when it is blank]
- [x] Cancel with a reason: the encounter ends, is discharged by the current user, and a note records the cancellation and the reason (verifies spec: PREADM) [PreAdmission.test.js: ends the encounter, discharging it with a note carrying the reason]
- [x] Cancel without a reason (omitted, empty, or null): the note is written without a reason [PreAdmission.test.js: writes the note without a reason; accepts an empty reason; treats a null reason as no reason]
- [x] The encounter history row for a cancelled pre-admission reads "Pre-admission (cancelled)" (verifies spec: PREADM) [components/PatientHistory.cancelledPreAdmission.test.jsx: marks a cancelled pre-admission as cancelled]
- [x] An active pre-admission and any other ended encounter are not marked cancelled [components/PatientHistory.cancelledPreAdmission.test.jsx: does not mark an active pre-admission as cancelled; does not mark another ended encounter as cancelled]
- [x] A second cancel is refused [PreAdmission.test.js: refuses a second cancel]
- [x] Cancelling a clinic encounter through the route is refused [PreAdmission.test.js: refuses cancelling a clinic encounter]
- [x] Cancel without write access to encounters: forbidden [PreAdmission.test.js: is forbidden without write access to encounters]
- [x] After cancelling, a new encounter can be created for the patient (verifies spec: PREADM) [PreAdmission.test.js: lets a new encounter be created afterwards]
- [x] A cancelled pre-admission offers only the encounter record, no actions [views/patients/EncounterActions.preAdmission.test.jsx: offers only Encounter record once cancelled]
- [x] Open a cancelled pre-admission: everything recorded against it is still viewable, and it accepts notes and vitals as any closed encounter does (decided 1 December: the same as other encounter types) [browser, QA closing round at 9f1ef7c606: shots/r2/62-*, n4-*; identical to a discharged clinic encounter]
- [x] Admit and cancel posted at once: exactly one succeeds, the other gets a client error, and the encounter is never an ended admission; the loser of two cancels at once also gets a client error [PreAdmission.test.js: lets only one of an admit and a cancel made at once succeed; writes one discharge and one note when cancelled twice at once]
- [x] Edit an ordinary encounter while another transaction holds a key-share lock on its row (as inserting a child row does): the edit is not blocked [PreAdmission.test.js: does not wait for a transaction that only references the encounter row]
- [x] Cancel an encounter that is gone by the time it is locked: not found, not a 500 [PreAdmission.test.js: is not found when the encounter is gone by the time it is locked]
- [ ] Cancel a pre-admission with open tasks and medication administrations: tasks end and administration records are cleaned up as on discharge
- [x] A cancelled pre-admission does not appear in recently discharged patients [browser, QA closing round at 9f1ef7c606: shots/r2/n5b-recently-discharged]

## Location bookings

- [x] Open the location booking drawer for a patient with an active pre-admission and use Link encounter: the pre-admission is listed with their other encounters, and linking it saves (verifies spec: PREADM) [browser, QA closing round at 9f1ef7c606: shots/r2/n5a-*]

## Pre-admission listing

- [x] With the feature on, the sidebar lists Pre-admissions under Patients, after Outpatients (verifies spec: PREADM) [browser, QA round 1 at 3338aeb920: shots/r1/70c]
- [x] The sidebar offers pre-admissions after outpatients where the feature is on, and leaves them out where it is off [components/sidebar.test.js: offers pre-admissions after outpatients where the feature is on; leaves pre-admissions out where the feature is off]
- [x] Open the listing: titled "Pre-admissions", with columns Patient ID, First name, Last name, DOB, Sex, Planned admission date, Department, Clinician in that order (verifies spec: PREADM) [browser, QA round 1 at 3338aeb920: shots/r1/70 (Patient ID shows under the deployment's own label, NHN on the rig)]
- [x] The listing returns only the facility's active pre-admissions, soonest planned date first by default, and sortable both ways [PreAdmission.test.js: returns only active pre-admissions of the facility, sortable by planned date]
- [x] An admitted pre-admission, a cancelled one, and a clinic patient are not listed [PreAdmission.test.js: returns only active pre-admissions of the facility, sortable by planned date]
- [x] Search by a listing field filters the rows [PreAdmission.test.js: returns only active pre-admissions of the facility, sortable by planned date]
- [x] The search bar shows Patient ID, First name, Last name and Planned admission date, with further fields under advanced search [browser, QA round 1 at 3338aeb920: shots/r1/70, 73]
- [x] Search, open a patient, return to the listing: the search fields are kept (verifies spec: PREADM) [browser, QA round 1 at 3338aeb920: shots/r1/74, 75]
- [x] Click a row: the patient's summary page opens [browser, QA round 1 at 3338aeb920: shots/r1/74]
- [x] Recently viewed patients with an active pre-admission show above the search [browser, QA round 1 at 3338aeb920: shots/r1/70]
- [x] Change the page size, leave and return: the choice is remembered [browser, QA closing round at 9f1ef7c606: shots/r2/n5b-*]
- [x] The Pre-admissions item appears in the admin panel's facility sidebar layout settings under Patients [browser, QA round 1 at 3338aeb920: shots/r1/81]
- [x] A patient with an active pre-admission is not a current patient in bed management [PreAdmission.test.js: is left out of the current patients of bed management]

## On the patient summary and encounter history

- [x] The patient summary card shows the active pre-admission with its planned admission date where others show the start date, no location, no "Current admission" line, and a View encounter action (verifies spec: PREADM) [browser, QA round 1 at 3338aeb920: shots/r1/06, 07b]
- [x] The encounter history Date column shows the planned admission date alone for an active pre-admission (verifies spec: PREADM) [components/PatientHistory.preAdmission.test.jsx: shows an active pre-admission as its planned admission date alone]
- [x] An ended pre-admission shows a date range [components/PatientHistory.preAdmission.test.jsx: shows an ended pre-admission as a range]
- [x] The history API carries the planned admission date [PreAdmission.test.js: carries the planned admission date]
- [x] The encounter history Area column is blank for an active pre-admission [browser, QA round 1 at 3338aeb920: shots/r1/06, 07c]

## Colour coding

- [x] Pre-admission is pink [utils/getEncounterTypeColor.test.js: is pink for a pre-admission]
- [x] A pre-admission has no patient status, as before [utils/getEncounterTypeColor.test.js: leaves a pre-admission without a patient status, as before]
- [x] No existing type changes colour, and a caller's fallback colour still applies [utils/getEncounterTypeColor.test.js: keeps the colour %s has always had; uses the fallback colour a caller supplies for an existing type]
- [x] Pink shows in the Create encounter modal for the Pre-admission option [browser, QA round 1 at 3338aeb920: shots/r1/02]
- [x] Pink shows on the patient summary card [browser, QA round 1 at 3338aeb920: shots/r1/06]
- [x] Pink shows in the encounter history table status indicator [browser, QA round 1 at 3338aeb920: shots/r1/06]
- [x] The encounter history bar is a white outlined bar for a type with no patient status, solid pink for a pre-admission, and the status colour for an admission [components/PatientHistory.statusIndicator.test.jsx: draws an outlined white bar for a type with no patient status; draws a solid pink bar for a pre-admission; draws a solid bar in the status colour for an admission]
- [x] Pink shows in the encounter view header and top bar dot [browser, QA round 1 at 3338aeb920: shots/r1/10]
- [x] Pink shows in the sidebar [browser, QA round 1 at 3338aeb920: shots/r1/70]
- [x] Pink shows in recently viewed patients [browser, QA round 1 at 3338aeb920: shots/r1/70]
- [x] The medication pane colours a pre-admission patient pink, and a patient with an existing type keeps their colour [browser, QA closing round at 9f1ef7c606: shots/r2/n5c-medication-tab (the pre-admission half; existing types by `utils/getEncounterTypeColor.test.js`)]

## Placeholder location

- [x] Create a facility: its placeholder location exists, with the id and code derived from the facility id [preAdmission.test.ts: is created with every facility; derives the id and code from the facility id; recognises a placeholder location id]
- [x] A new facility gets only the placeholder location [preAdmission.test.ts: is the only location a new facility gets]
- [x] Creating the placeholder again is a no-op [preAdmission.test.ts: creating it again is a no-op]
- [x] Open any location or area picker (encounter forms, move modal, booking drawer, appointment forms): the placeholder is never offered [browser, QA round 1 at 3338aeb920: shots/r1/32, 33, 97, 98 (the admit modal and the location booking form; other forms use the same suggester)]
- [x] Open bed management: the placeholder is not listed [browser, QA round 1 at 3338aeb920: shots/r1/40]
- [x] Export the Location tab: placeholder rows are left out [central-server exporters/referenceDataExporter.test.js: Should leave system-managed locations out of the location export]
- [x] Import a locations sheet that sets visibilityStatus to system, or names an existing placeholder: refused; an ordinary import leaves the placeholder untouched [central-server importers/referenceDataImporter.test.js: refuses a row that sets visibilityStatus to system; refuses a row that names an existing placeholder; leaves a placeholder untouched by an ordinary locations import]
- [x] The Manage tab does not list the placeholder, even when asked for system records [central-server admin/referenceDataManage.test.js: lists ordinary records but not the placeholder; does not list the placeholder even when asked for system records]
- [x] The Manage tab refuses to update the placeholder, to create a record as system, or to set an ordinary record to system; ordinary edits still work [central-server admin/referenceDataManage.test.js: refuses to update the placeholder; refuses to create a record with visibilityStatus system; refuses to set an ordinary record to system; refuses to set a plain reference data record to system; still updates an ordinary record]
- [x] At the model level, only a pre-admission may be in the placeholder and no encounter may plan a move into it, on create and on update; admitting (type and location changed in one update) still saves [preAdmission.test.ts: refuses an ordinary encounter created in the placeholder; refuses an encounter planned to move into the placeholder; refuses a pre-admission planned to move into the placeholder; refuses moving an ordinary encounter into the placeholder on update; refuses retyping a pre-admission while it is still in the placeholder; admits a pre-admission into a ward in one update]
- [x] A triage posted with the placeholder location is refused as a client error and creates no encounter [PreAdmission.test.js: refuses a triage in the placeholder location]
- [x] An existing ordinary location whose code starts `preadmission-` can still be edited (route, Manage tab) and re-imported with its code unchanged; changing or creating a code to a reserved one is still refused [LocationRoutes.test.js: still edits an existing ordinary location whose code starts with the placeholder prefix; referenceDataManage.test.js: still updates an existing ordinary location whose code starts with the placeholder prefix; referenceDataImporter.test.js: re-imports an existing ordinary location whose code starts with the placeholder prefix; refuses changing an existing location to a placeholder code]
- [x] An ordinary encounter already in the placeholder (a synced create skips validation) can still be closed, but not retyped [preAdmission.test.ts: lets an ordinary encounter already in the placeholder be closed; still refuses changing an ordinary encounter already in the placeholder]
- [ ] Lab test type visibility statuses do not offer system
- [ ] The system visibility status has a translated label and passes the dbt accepted_values test
- [ ] Anything printing an encounter's location for a pre-admission shows "Pre-admission", as accepted in the plan
- [x] A new vaccine record on a pre-admission has no default area or location (it takes the vaccination defaults, as with no encounter), so the user must choose; any other encounter keeps its location and area as the default [forms/VaccineForm.locationDefaults.test.jsx: takes no encounter-derived area or location for an encounter at the pre-admission placeholder; defaults to the encounter's location and area for an ordinary encounter; uses the vaccination defaults when there is no current encounter]

## Configuration

- [x] Switch the feature off while a pre-admission is active: it stays the patient's active encounter and can still be viewed [browser, QA round 1 at 3338aeb920: shots/r1/88, 89]
- [x] With the feature off and a pre-admission active, admit it: succeeds (verifies spec: PREADM) [browser, QA round 1 at 3338aeb920: shots/r1/90]
- [x] With the feature off and a pre-admission active, cancel it: succeeds (verifies spec: PREADM) [browser, QA round 1 at 3338aeb920: shots/r1/92]
- [x] With the feature off and a pre-admission active, the Pre-admissions sidebar item is absent but the patient summary still shows the encounter [browser, QA round 1 at 3338aeb920: shots/r1/86, 88]
- [x] Switch the feature on: the option, listing and sidebar item appear, and each facility has its placeholder (verifies spec: PREADM) [browser, QA round 1 at 3338aeb920: shots/r1/93, 94; the placeholder read back over the facility API]
- [x] A patient dies while a pre-admission is active: the pre-admission closes and reads as cancelled [browser, QA closing round at 9f1ef7c606: shots/r2/n5d-*]
- [x] Appointment check-in is disabled while a pre-admission is active [browser, QA closing round at 9f1ef7c606: shots/r2/n5a-checkin-hover (check-in from a location booking; disabled with "Patient already admitted")]
- [ ] An active pre-admission whose planned date has passed stays active (not auto-discharged)

## Sync and other facilities

- [ ] Create a pre-admission at one facility, sync: it reaches central with its planned admission date and placeholder location
- [ ] Sync on to a second facility server: the pre-admission, its planned admission date and the placeholder location arrive, and it does not appear in that facility's listing
- [ ] Admit or cancel at the first facility, sync: the change reaches central and the second facility
- [x] A facility created on central syncs its placeholder location down to its facility server before any pre-admission is created [rig seed at 3338aeb920: facilities provisioned on central, each facility server synced, and `location-preadmission-facility-1` read back from facility-1]
- [ ] A pre-admission for a patient in a sensitive network is scoped to its facility through the placeholder location

## FHIR and mobile

- [x] Materialise an active pre-admission: class is PRENC and status is "planned" [central-server hl7fhir/materialised/Encounter.test.js: is planned, classed as pre-admission, and has no ward or bed]
- [x] Materialise a cancelled pre-admission: status is "cancelled" [central-server hl7fhir/materialised/Encounter.test.js: is cancelled once ended, even with a discharge row]
- [ ] Materialise an admitted pre-admission: it reads as an admission like any other
- [ ] `PRENC` has a display in the FHIR encounter class display map
- [x] Mobile creates an encounter in a current location, never the hidden placeholder; with only the placeholder it throws the existing no-default-location error [mobile models/Encounter.defaultLocation.test.ts: skips the placeholder location and uses a current one; throws the no-default-location error when only the placeholder exists]
- [ ] Mobile history shows a pre-admission with its name and icon
- [ ] Mobile syncs a pre-admission without error, with the planned admission date column ignored
- [x] Fake data never generates a pre-admission, and keeps start date and location populated [fake-data fakeCreateEncounterRequestBody.test.ts: never produces a pre-admission; keeps the start date and location populated]

## Central migration

- [x] Run the central migration against a database with existing facilities: each gets a placeholder location [manual run, 1 December: the migration's insert executed twice in a rolled-back transaction on a migrated central test database holding a bare facility, one already provisioned and one soft-deleted]
- [x] Run it a second time: no duplicates, no error [manual run, 1 December: the migration's insert executed twice in a rolled-back transaction on a migrated central test database holding a bare facility, one already provisioned and one soft-deleted]
- [x] Run it where a facility already has the placeholder: the row is left as it is [manual run, 1 December: the migration's insert executed twice in a rolled-back transaction on a migrated central test database holding a bare facility, one already provisioned and one soft-deleted]
