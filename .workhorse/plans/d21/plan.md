# Columba demo autodeploy site

The site is this card's PR deploy, set up like card B14's Mercy Hospital site but with no reference data imported, and kept up for 7 days rather than indefinitely. The PR is never merged.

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

## Seeded on the site

Added through the API on 2 December 2026. No reference data: no facility rename, areas, locations, departments or villages.

By then B14's site no longer held what its own plan records: its people had been replaced with five other roles, eight users (two of them real Mercy Hospital staff) and 23 patients whose suburbs are village reference data. So the roles, clinicians and patients B14's plan describes were recreated here rather than copied. Only the Vitals program came from B14's site.

- **Roles**: Doctor (`doctor`) and Nurse (`nurse`), both with the practitioner permission set from `packages/shared/src/roles.js` (246 permissions, one duplicate dropped), imported as Role and Permission sheets.
- **Users**: 10 clinicians, password `test`, at `firstname.lastname@demo.tamanu.io`. Doctors are Hannah Mitchell, Rangi Parata, Priya Raman, James Sutherland and Mele Taufa. Nurses are Sophie McKenzie, Aroha Tipene, Liam O'Connor, Grace Chen and Tom Henderson. Imported as a User sheet with the password set in it.
- **Patients**: 100 new test patients registered at facility-1 by Hannah Mitchell, not B14's own. Names are NZ European, Māori, Pacific and Asian; 11 are children, 54 adults under 65 and 35 over 65. Addresses are a street and suburb in Dunedin, or a street in another Otago town, held as free text so no village data is needed. No phone numbers.
- **Vitals**: the Vitals program and its one survey (28 questions), exported from B14's site. It refers to no reference data.
- The seeding scripts live outside the repository, in `/tmp/d21/`. The patient script is seeded, so a re-run finds the same 100 patients and skips them.

Without locations or departments, encounters can't be started, since both are required, so vitals can't be recorded against a patient until some are added.

## Steps

- [x] Open the PR and set the deploy line above by editing the body text (#11879)
- [x] Check the site once up: facility-1 only ("Test Facility 1"), no reference data, no programs. Deployed 1 December 03:30 UTC, from the run on `c6240e1770`
- [x] Recreate the roles, clinicians and patients, and copy the Vitals program from B14's site
- [x] Check on facility-1 after a sync: Tom Henderson signs in and sees all 100 patients, and the Vitals form is there
- [ ] Push to the branch within each 7 days, for as long as the demo is needed
