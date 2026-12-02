# Columba demo autodeploy site

The site is this card's PR deploy, set up like card B14's Mercy Hospital site but kept up for 7 days rather than indefinitely, with Columba at Ascot's own areas, locations and departments, and clinical reference data and forms from the presentation site. The PR is never merged.

The branch carries card X20's pre-admission work, cherry-picked onto it on 1 December so the demo runs that feature. Active work on it stays on X20's own branch; see the note at the end of `.workhorse/plans/x20/qa/log.md` for how new commits are carried across. This card adds only this plan.

## The deploy

The deploy line in the PR body reads:

```
- [x] **Deploy** <!-- #deploy --> %config=demo %facilities=1 %ttlhours=168
```

- **`%config=demo`** picks the infra repo's `demo` provisioning template. It creates only the `admin@tamanu.io` / `admin` user, the facility and a few settings, and seeds no reference data and no programs.
- **`%facilities=1`** runs one facility server, `facility-1`, named Test Facility 1.
- **`%ttlhours=168`** suspends the site 7 days after the latest deploy, instead of the default 4 hours. The option accepts 0 to 720 hours. Every push to the branch redeploys and restarts the 7 days.
- Separately, a daily sweep tears the site down with its data once the PR has had no activity for 7 days. A comment holds off the sweep but doesn't redeploy, so only a push within the week keeps the site up past both limits.
- The deploy name is `workhorse-d21`, so the site is at `https://central.workhorse-d21.cd.tamanu.app` and `https://facility-1.workhorse-d21.cd.tamanu.app`.
- Checked against `parseDeployConfig` in `packages/scripts/src/ghaCdHelpers.mjs`: the line parses to `config: demo`, `facilities: 1`, `ttlhours: 168`, `fakedata: 0`, no snapshot seed.
- Tick the box by editing the body text, changing `[ ]` to `[x]` and adding the options in the same save. Clicking the rendered checkbox saves at once and deploys with the default options, which provisions the standard reference data, two facility servers and a 4 hour TTL.
- Changing the options on a running deploy redeploys onto the same database, and provisioning only adds. To start clean, untick, wait for the site to stop responding, then tick again.
- Untick by writing `[ ]` with a space. `[]` doesn't match the deploy line at all, so CD neither keeps nor tears down the site and nothing happens.
- CD runs one job at a time per PR, so a hung run holds every later one, the teardown included. On 1 December a build hung on the patient-portal image for over five hours and the teardown waited behind it until the hung run was cancelled.
- Each push runs CD twice, once on `push` and once on `pull_request`, and only one of the two deploys. A failure in the other is not necessarily a failure to deploy: check which run carries the `Deploy workhorse-d21` job before reading anything into it.
- CI fails here now and then on `BedFee.test.js`, from a clock race on main rather than anything on this branch, and the same commit passes on a re-run. CD is a separate workflow, so it does not hold up the deploy. Filed as an issue wanting a card.

## Seeded on the site

Added through the API on 2 December 2026, before the site had areas, locations or departments, and with no villages.

By then B14's site no longer held what its own plan records: its people had been replaced with five other roles, eight users (two of them real Mercy Hospital staff) and 23 patients whose suburbs are village reference data. So the roles, clinicians and patients B14's plan describes were recreated here rather than copied. Only the Vitals program came from B14's site.

- **Roles**: Doctor (`doctor`) and Nurse (`nurse`), both with the practitioner permission set from `packages/shared/src/roles.js` (246 permissions, one duplicate dropped), imported as Role and Permission sheets.
- **Users**: 10 clinicians, password `test`, at `firstname.lastname@demo.tamanu.io`. Doctors are Hannah Mitchell, Rangi Parata, Priya Raman, James Sutherland and Mele Taufa. Nurses are Sophie McKenzie, Aroha Tipene, Liam O'Connor, Grace Chen and Tom Henderson. Imported as a User sheet with the password set in it.
- **Patients**: 100 new test patients registered at facility-1 by Hannah Mitchell, not B14's own. Names are NZ European, Māori, Pacific and Asian; 11 are children, 54 adults under 65 and 35 over 65. Addresses are a street and suburb in Dunedin, or a street in another Otago town, held as free text so no village data is needed. No phone numbers.
- **Vitals**: the Vitals program and its one survey (28 questions), exported from B14's site. It refers to no reference data.
- The seeding scripts live outside the repository, in `/tmp/d21/`. The patient script is seeded, so a re-run finds the same 100 patients and skips them.

## Copied from the presentation site

Copied on 2 December 2026 from `presentation.demos.tamanu.app` (v2.67.0) with the admin spreadsheet export and import, each type dry-run before its real import. Every count on facility-1 matches the presentation site's, apart from what is left out below.

- **Reference data**: allergies, reactions, the imaging areas it has (angiogram, colonoscopy, CT, ECG, fluoroscopy, MRI, X-ray), appointment, arrival and booking types, designations, diagnoses, diets, discharge dispositions, drugs, encounter fees, lab sample sites, test categories, methods, priorities, test types and panels, medication dispense-modify and not-given reasons, medication templates and sets, note types, patient billing types, payment methods, procedure types, task deletion and not-completed reasons, task templates and sets, and triage reasons.
- **Invoicing**: 5,549 invoice products, the one price list (Tamanu Hospital Standard Fees, applied to `facility-1`) with its prices, and four insurance plans. The insurance plan items sheet holds no coverage values there either, so the plans use their default coverage.
- **Programs**: Neurological assessment, Pain assessment and Wound assessment (charts; desktop charting is already on), Patient Forms (five forms) and Surgical (`program-surgery`: Preoperative Checklist, Intraoperative nursing record, Operation report, Anaesthesia Record, Implant record). Procedure types link to the surgical forms, so programs went in first.
- **Templates**: Comprehensive admission note, ISOBAR, Comprehensive treatment plan and Pre-op surgical note, plus the Medical certificate patient letter, with the Columba admin as their author.

What the newer importer needed changed:

- **Invoice product links**: the v2.67 export leaves out what each product bills for. Each product's source record was read from the presentation facility's product list and its category set from the type of that record.
- **Drug routes** mapped onto the newer fixed list by meaning: case changes, plus IV to intravenous, IM to intramuscular, S/C to subcutaneous, Inhalation to inhaled, Opthalmic and Ophthalmic to eye, and Supp to rectal. Each drug keeps the presentation site's route, odd ones included. The `facility-2` stock column was dropped.
- **IDs** trimmed: one triage reason's id ended in a space.

Left out:

- **Insurer**: the newer version removes this type; insurance plans replace it.
- **C-arm imaging area**: v2.67 has no such type. These are empty there, so had nothing to copy (echocardiogram, endoscopy, Holter monitor, orthopantomography, the three mammogram types, stress test, ultrasound, vascular study and portable X-ray imaging areas, medication not-dispensed reasons, medication preset labels).
- **Seven lab test panels** whose tests span categories, which the newer version refuses. Others, Comprehensive Metabolic Panel (CMP) and Bloods are retired on the presentation site. Thyroid Function Test, CSF Chemistry, PT (the Haematology one) and Coagulation Studies are current, but each has a near-duplicate already imported (Thyroid function, PT under Coagulation, Coagulation), apart from CSF Chemistry. Their invoice products are left out with them.

> Re-filing the odd tests into each panel's category was considered and turned down: TSH, CSF Glucose and INR each also sit in a consistent panel of their own category, so moving them would make Thyroid function, CSF Microscopy Tests, PT and Coagulation mixed instead.
- **Eight bed fees**, priced inpatient stays for the presentation site's Ward 1 and Ward 2 beds, which the Columba site doesn't have.
- **The other Surgical program** (`program-surgical`), whose three forms are all retired.

Patient Forms asks for ethnicity and country of birth, which come from reference data not copied, so those two questions have no options yet.

## Areas, survey defaults and the theatre roster

Columba at Ascot's areas, locations and departments were imported by hand on 2 December 2026, renaming `facility-1` to Columba at Ascot. Checked on central and facility-1:

| Area | Locations |
|---|---|
| Operating Theatres | Theatre 1, Theatre 2 |
| Recovery (PACU) | PACU Bed 1 to 4 |
| Second Stage Recovery | Recliner Lounge |
| Admission and Pre-op | Pre-op Bay 1 to 4 |
| Reception | Reception and Waiting |

On 3 December the two Recovery Areas were renamed PACU Bed 1 and 2 and joined by PACU Bed 3 and 4, each holding one patient. The beds were imported on central with `pacu-beds.mjs`, which also updated the snapshot's locations, and checked on facility-1 after a sync.

Departments: Gynaecology, Ophthalmology, Orthopaedics, Urogynaecology, Urology, General Surgery and Anaesthesia.

- **Survey defaults**: facility-1's `survey.defaultCodes` set to location `COL-RECEP` (Reception and Waiting) and department `COL-GENSURG` (General Surgery), replacing the demo template's `WaitingArea` and `Emergency`, which don't exist here. Read back on central; the facility API has no endpoint that returns them, so they couldn't be read back on facility-1.
- **Bookable theatres**: Operating Theatres is bookable by the day, so Theatre 1 and 2 show on the location bookings calendar and can take location assignments. Every other area stays unbookable.
- **Theatre roster**: the five doctors are assigned to the theatres as weekly-repeating location assignments from 2 December 2026 to 2 June 2027, 393 in all. A theatre holds one clinician at a time, so nurses aren't rostered. Each doctor has four half-day sessions a week, and none is in both theatres at once.

| | Theatre 1 | Theatre 2 |
|---|---|---|
| Mon | Hannah Mitchell, 09:00–17:00 | Rangi Parata 09:00–13:00, Priya Raman 13:00–17:00 |
| Tue | James Sutherland 09:00–13:00, Mele Taufa 13:00–17:00 | Rangi Parata, 09:00–17:00 |
| Wed | Priya Raman, 09:00–17:00 | Mele Taufa 09:00–13:00, James Sutherland 13:00–17:00 |
| Thu | Hannah Mitchell 09:00–13:00, Rangi Parata 13:00–17:00 | James Sutherland, 09:00–17:00 |
| Fri | Mele Taufa, 09:00–17:00 | Priya Raman 09:00–13:00, Hannah Mitchell 13:00–17:00 |

The roster script is `/tmp/d21/theatre-roster.mjs`, outside the repository. A re-run skips sessions already in place, since the server refuses an overlapping assignment.

## Fresh redeploy for pre-admission

Creating a pre-admission on facility-1 failed with "Pre-admission is not yet available at this facility": the facility had no pre-admission placeholder location. The site was first deployed from this card's first commit, before X20's commits were cherry-picked in, so facility-1 existed and had synced when X20's backfill migration created the placeholder on central. Migrations run with the sync tick trigger off, so the row kept tick 0, which only a facility's first full sync pulls. Central has the row; facility-1 never received it. No API can write a system location, so the site is redeployed from scratch: on a fresh database the placeholder is created with the facility and comes down in facility-1's first sync. The defect, which would hit any upgraded deployment, is filed on X20.

Before the teardown on 2 December 2026, a snapshot was saved outside the repository (`/tmp/d21/snapshot/`, copied with the seeding scripts to `~/.cache/workhorse-d21/`):

- the Facility, Location Group, Location and Department sheets, as exported
- every settings scope, to compare against the fresh site and restore anything set by hand
- what else was on the site: all of it came from the seeding scripts except one admission for William Clark (Pre-op Bay 1, Orthopaedics, 2 December 07:34) and one Theatre 1 booking for him (2 December 09:00–11:00, Grace Chen, Surgical, Confirmed), both entered in the app and to be recreated

Rebuild order, as followed on 2 December: check facility-1 has `location-preadmission-facility-1`; import the facility, areas, locations and departments; roles and users; the Vitals and presentation programs; the reference data; templates; settings; patients; survey defaults; the theatre roster; William Clark's admission and booking.

The fresh site came up at 02:14 UTC on 2 December with the placeholder on facility-1 and no reference data. Everything was rebuilt in that order with no import errors, and the settings match the snapshot in every scope. William Clark has new record ids, as his patient record was created again. A test pre-admission for Sarah Bennett was created in the placeholder location and then cancelled with the reason "Set-up check", so it shows in her history as a cancelled pre-admission.

## DB reports

The site has no standard DB reports, by decision on 3 December. The presentation site's 41 reports read the datasets tamanu-source-dbt builds in the reporting schema (`ds__patients`, `ds__admissions` and the rest). CD deployments don't run dbt and no deploy option turns it on, so D21's reporting schema is empty and every import fails query validation. Generic Survey Export, the only one that doesn't need them, is already on the site, identical to the presentation site's. Nothing was imported.

## Inpatients and theatre lists

Seeded through the facility API early on 3 December 2026, for a demo later that day. William Clark's and Lin Chen's admissions and bookings, entered in the app, are left as they are.

Eight surgical inpatients, each admitted on the day of their operation and booked on that day's list with the rostered surgeon:

| Admitted | Patient | Place | Case | Surgeon |
|---|---|---|---|---|
| 1 Dec | Robert Robertson | Pre-op Bay 2 | Open removal of bladder stone, Theatre 1 09:00 | James Sutherland |
| 1 Dec | Claire Fraser | Recliner Lounge | Total thyroidectomy, Theatre 2 09:00 | Rangi Parata |
| 1 Dec | Thomas Fraser | Recliner Lounge | Laparoscopic cholecystectomy, Theatre 2 11:30 | Rangi Parata |
| 2 Dec | Kiri Tāwhai | PACU Bed 1 | Total abdominal hysterectomy, Theatre 1 11:00 | Priya Raman |
| 2 Dec | Ananya Sharma | PACU Bed 2 | Vaginal hysterectomy for prolapse, Theatre 1 13:30 | Priya Raman |
| 2 Dec | Kauri Parata | Recliner Lounge | Open removal of bladder stone, Theatre 2 13:00 | James Sutherland |
| 3 Dec 07:00 | Rangi Waaka | Pre-op Bay 3 | Total knee replacement, Theatre 1 09:00 | Hannah Mitchell |
| 3 Dec 10:30 | Tama Tikao | Pre-op Bay 4 | Laparoscopic cholecystectomy, Theatre 1 13:00 | Rangi Parata |

- **Each admission** has a confirmed primary diagnosis, six tasks and three or four prescriptions started as the patient left theatre.
- **Tasks** by stage of stay. Earlier ones are completed or not completed with a reason; one high-priority task is overdue from 04:00 on 3 December; a repeating pain or vitals check and later tasks are due through the day. The encounter's task list shows to-do tasks due within the next 8 hours, so later ones appear as the day goes on.
- **Prescriptions**: paracetamol, ibuprofen, enoxaparin, docusate and cefazolin on schedules, and oxycodone and ondansetron as needed. Doses due before the seeding were charted as given by the rostered nurses, apart from one refused paracetamol for Claire Fraser. Sixteen prescriptions were sent to pharmacy, so they show as medication requests dated 3 December, as the server dates a request when it is sent.

Theatre 1 and 2 are booked solid from 09:00 to 17:00 on every weekday from 26 November to 10 December, 181 bookings around the ten already there. Each session goes to the surgeon on the theatre roster, extended back over the week before it started, with procedures of their specialty (Hannah Mitchell orthopaedics, Rangi Parata general surgery, Priya Raman gynaecology, James Sutherland urology, Mele Taufa ophthalmology). Patients are adults, matched by sex and age to the procedure; 91 are booked, most more than once. Past cases are Seen apart from one No-show and one Cancelled (Theatre 1, 30 November, 09:00), today's morning cases are Arrived, and the rest Confirmed.

Later on 3 December, Theatre 2's cases from that day to 10 December were made at least an hour long. Each session's seeded cases were laid out again back to back, the last running to the session's end. Bookings linked to an encounter or entered by hand stayed put, and the 17 cases that no longer fitted were cancelled. Theatre 2 now holds 38 cases over those days, still gapless from 09:00 to 17:00.

Ten active pre-admissions, for patients on the next week's theatre lists whose first case there warrants a stay. Each is planned for the day of the operation, with the operating surgeon as supervising clinician, their department, the procedure as reason for encounter, and the theatre booking linked to it. Patient types and diets vary, and five carry a note from the surgeon or Sophie McKenzie (pre-anaesthetic call, consent call, pre-op bloods, a reported cough). Namesakes of patients already in hospital are left out.

| Planned | Patient | Case | Surgeon |
|---|---|---|---|
| 4 Dec | Fiona McKenzie | Ovarian cystectomy, Theatre 2 09:00 | Priya Raman |
| 4 Dec | Hine Walker | Ovarian cystectomy, Theatre 2 11:30 | Priya Raman |
| 4 Dec | Michael Fraser | Total knee replacement, Theatre 2 14:00 | Hannah Mitchell |
| 7 Dec | Marama Te Maiharoa | Total thyroidectomy, Theatre 2 09:00 | Rangi Parata |
| 7 Dec | Lachlan Murray | Arthroscopic debridement of shoulder, Theatre 1 13:00 | Hannah Mitchell |
| 7 Dec | Losaline Faleolo | Ovarian cystectomy, Theatre 2 13:00 | Priya Raman |
| 8 Dec | Min-jun Singh | Laparoscopic cholecystectomy, Theatre 2 09:00 | Rangi Parata |
| 8 Dec | Rebecca Gray | Laparoscopic cholecystectomy, Theatre 2 10:30 | Rangi Parata |
| 8 Dec | Min-jun Santos | Laparoscopic cholecystectomy, Theatre 2 12:00 | Rangi Parata |
| 9 Dec | Huia Parata | Ovarian cystectomy, Theatre 1 13:00 | Priya Raman |

The scripts are `seed-inpatients.mjs`, `seed-theatres.mjs`, `seed-theatre2-longer.mjs` and `seed-preadmissions.mjs` in `/tmp/d21/`, copied to `~/.cache/workhorse-d21/`. Run with `--real` to write. Re-running the inpatient script resumes the admissions it made and charts the scheduled doses that have since come due; the theatre script skips any slot already taken; the pre-admission script keeps the pre-admissions it made and adds only what is missing.

## Steps

- [x] Open the PR and set the deploy line above by editing the body text (#11879)
- [x] Check the site once up: facility-1 only ("Test Facility 1"), no reference data, no programs. Deployed 1 December 03:30 UTC, from the run on `c6240e1770`
- [x] Recreate the roles, clinicians and patients, and copy the Vitals program from B14's site
- [x] Check on facility-1 after a sync: Tom Henderson signs in and sees all 100 patients, and the Vitals form is there
- [x] Copy the reference data, programs and templates from the presentation site, and check counts on facility-1
- [x] Decide what to do with the seven mixed lab test panels (left out)
- [x] Check the hand-imported areas, locations and departments; set survey defaults; make Operating Theatres bookable by the day
- [x] Roster the five doctors to Theatre 1 and 2 for six months
- [x] Snapshot the site's hand-made set-up before the redeploy
- [x] Untick Deploy, wait for the site to stop responding, then re-tick it by editing the body text
- [x] Check the fresh site: facility-1 has its pre-admission placeholder, and no reference data
- [x] Rebuild the site in the order above, then create a pre-admission to confirm it works
- [ ] Push to the branch within each 7 days, for as long as the demo is needed
