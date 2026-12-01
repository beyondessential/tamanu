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
- Separately, a daily sweep tears the site down with its data once the PR has had no activity for 7 days. Both limits land at about the same time, so a push or comment within the week keeps it going.
- The deploy name is `workhorse-d21`, so the site is at `https://central.workhorse-d21.cd.tamanu.app` and `https://facility-1.workhorse-d21.cd.tamanu.app`.
- Checked against `parseDeployConfig` in `packages/scripts/src/ghaCdHelpers.mjs`: the line parses to `config: demo`, `facilities: 1`, `ttlhours: 168`, `fakedata: 0`, no snapshot seed.
- Tick the box by editing the body text, changing `[ ]` to `[x]` and adding the options in the same save. Clicking the rendered checkbox saves at once and deploys with the default options, which provisions the standard reference data, two facility servers and a 4 hour TTL.
- Changing the options on a running deploy redeploys onto the same database, and provisioning only adds. To start clean, untick, wait for the site to stop responding, then tick again.
- Each push runs CD twice, once on `push` and once on `pull_request`, and only one of the two deploys. A failure in the other is not necessarily a failure to deploy: check which run carries the `Deploy workhorse-d21` job before reading anything into it.

## What gets copied from B14

Copied from B14's site (`workhorse-b14`) through the API once this site is up and checked clean. No reference data comes across: no facility rename, areas, locations or departments.

- **Roles**: Doctor (`doctor`) and Nurse (`nurse`), with the practitioner permission set.
- **Users**: the same 10 clinicians, at `firstname.lastname@demo.tamanu.io`, password `test`.
- **Patients**: the same 100 Dunedin and Otago test patients, registered at facility-1.
- **Vitals**: the Vitals program and its one survey, which refers to no reference data.

Without locations or departments, encounters can't be started, since both are required, so vitals can't be recorded against a patient until some are added.

## Steps

- [x] Open the PR and set the deploy line above by editing the body text (#11879)
- [x] Check the site once up: facility-1 only ("Test Facility 1"), no reference data, no programs. Deployed 1 December 03:30 UTC, from the run on `c6240e1770`
- [ ] Copy the roles, clinicians, patients and Vitals program from B14's site
- [ ] Check on facility-1 after a sync: a clinician can sign in and see the patients, and the Vitals form is there
