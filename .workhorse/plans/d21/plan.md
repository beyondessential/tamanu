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
- Each push runs CD twice, once on `push` and once on `pull_request`, and only one of the two deploys. A failure in the other is not necessarily a failure to deploy: check which run carries the `Deploy workhorse-d21` job before reading anything into it.
- CI fails here now and then on `BedFee.test.js`, from a clock race on main rather than anything on this branch, and the same commit passes on a re-run. CD is a separate workflow, so it does not hold up the deploy. Filed as an issue wanting a card.

## Seeded on the site

Added through the API on 2 December 2026, with no facility rename, areas, locations, departments or villages.

By then B14's site no longer held what its own plan records: its people had been replaced with five other roles, eight users (two of them real Mercy Hospital staff) and 23 patients whose suburbs are village reference data. So the roles, clinicians and patients B14's plan describes were recreated here rather than copied. Only the Vitals program came from B14's site.

- **Roles**: Doctor (`doctor`) and Nurse (`nurse`), both with the practitioner permission set from `packages/shared/src/roles.js` (246 permissions, one duplicate dropped), imported as Role and Permission sheets.
- **Users**: 10 clinicians, password `test`, at `firstname.lastname@demo.tamanu.io`. Doctors are Hannah Mitchell, Rangi Parata, Priya Raman, James Sutherland and Mele Taufa. Nurses are Sophie McKenzie, Aroha Tipene, Liam O'Connor, Grace Chen and Tom Henderson. Imported as a User sheet with the password set in it.
- **Patients**: 100 new test patients registered at facility-1 by Hannah Mitchell, not B14's own. Names are NZ European, Māori, Pacific and Asian; 11 are children, 54 adults under 65 and 35 over 65. Addresses are a street and suburb in Dunedin, or a street in another Otago town, held as free text so no village data is needed. No phone numbers.
- **Vitals**: the Vitals program and its one survey (28 questions), exported from B14's site. It refers to no reference data.
- The seeding scripts live outside the repository, in `/tmp/d21/`. The patient script is seeded, so a re-run finds the same 100 patients and skips them.

Without locations or departments, encounters can't be started, since both are required, so vitals can't be recorded against a patient until some are added.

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

## Steps

- [x] Open the PR and set the deploy line above by editing the body text (#11879)
- [x] Check the site once up: facility-1 only ("Test Facility 1"), no reference data, no programs. Deployed 1 December 03:30 UTC, from the run on `c6240e1770`
- [x] Recreate the roles, clinicians and patients, and copy the Vitals program from B14's site
- [x] Check on facility-1 after a sync: Tom Henderson signs in and sees all 100 patients, and the Vitals form is there
- [x] Copy the reference data, programs and templates from the presentation site, and check counts on facility-1
- [x] Decide what to do with the seven mixed lab test panels (left out)
- [ ] Push to the branch within each 7 days, for as long as the demo is needed
