# Test cases: production Seedling definitions

Most of these run on a Seedling host. The offline ones run with `seedling-ctl definitions check`.

## Offline

- [x] Both bundles evaluate with no parameters set (verifies spec: SDDEF)
- [x] Both bundles evaluate with every parameter set to a valid value (verifies spec: SDDEF)
- [x] A crypto key that is not 64 hex digits is refused (verifies spec: SDDEF)
- [x] A published central definition defaults its version to its release, and refuses a release in another minor (verifies spec: SDUPG)
- [x] `seedling-ctl definitions pack` writes each bundle with its shared scripts assembled into it (verifies spec: SDPUB)
- [ ] The Seedling definitions check runs on a pull request touching `seedling/`, and fails it when a bundle does not evaluate

## Installing

- [ ] A new central server creates its database, migrates it and starts, with nothing but the crypto key and canonical URL set (verifies spec: SDDEF)
- [ ] A new facility server does the same, and its setup wizard connects it to central (verifies spec: SDDEF)
- [ ] The Postgres container takes ownership of the data directory and starts as the `postgres` user under Seedling's container hardening
- [ ] The **psql** shell opens a session on the server's database (verifies spec: SDDEF)
- [ ] No part starts until the readiness check passes, and a wrong crypto key leaves a fault naming the failed check (verifies spec: SDDEF)

## Database

- [ ] Rotating the app's seed sets the new database password on the role, and the parts reconnect with it (verifies spec: SDDEF)
- [ ] A definition update to a newer PostgreSQL version in the same major restarts the database, and the parts reconnect (verifies spec: SDUPG)
- [ ] A volume holding data from a newer PostgreSQL major leaves the database stopped, with a fault naming both majors (verifies spec: SDUPG)
- [ ] Restoring the database volume from a snapshot of another major runs the `postgres` gate again
- [ ] A parallel query does not fail for lack of shared memory

## Upgrading

- [ ] Changing the version to a newer release in the minor pulls its images, migrates the database and starts it, while the frontends keep serving the old release until then (verifies spec: SDUPG)
- [ ] A failed migration leaves the parts stopped with a fault carrying the migration's error (verifies spec: SDUPG)
- [ ] Crossing a minor through a definition update upgrades the server under the new definition (verifies spec: SDUPG)

## Publishing

- [ ] A release tag publishes `seedling-central` and `seedling-facility` to Canopy for `linux-any`, stored with the release's other artefacts and attached to the GitHub release (verifies spec: SDPUB)
- [ ] A published definition carries the release's tag and Tamanu version in its metadata (verifies spec: SDPUB)
- [ ] A definition runs from the repository through the Seedling CLI's GitHub source (verifies spec: SDPUB)
