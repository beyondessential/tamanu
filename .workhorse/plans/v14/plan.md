# Production Seedling definitions

## Dependencies

- **Supervisor (Smoother Upgrades support project):** the definitions run Tamanu's current layout, with no supervisor, because the supervisor's routing (#A18) won't ship before Seedling does. The card that moves deployments onto the supervisor changes these definitions in the same release. Once #B18's process description ships, the definitions read it from the bundle rather than restating the parts.
- **T16:** a facility server stops when its primary timezone differs from central's. That check is what lets both definitions keep the timezone as an ordinary parameter defaulting to UTC, and it carries the sync and facility setup spec changes.
- **Seedling gates (seedling/H6, landed):** the readiness check and the upgrade are built on gates. Gates replaced change handlers and the install action, so neither definition declares an `on_change` handler or an install action. Seedling/J6 was cancelled because gate holds already give it what it was for.

## Gates

Each definition declares its gates in this order, which is also the order Seedling runs them when several are due at once.

- **`postgres`:** keyed on the PostgreSQL major, with the `postgres` deployment and every part that connects to the database as its exclusive selection. Its body probes the volume for the highest major it holds data for (`<major>/docker/PG_VERSION`), passing when that is none or the definition's own, and throwing with both majors named when it is newer. Its check, `postgres-check`, runs the same probe, so a volume restored from another major's snapshot runs the gate again. The image's own layout keeps each major's data apart, so a new major never reads, or initialises over, an older one's.
- **`database-password`:** keyed on the password derived from the seed, ordered after the `postgres` deployment. Its body sets the `tamanu` role's password over the container's local socket, since the image sets it only when it creates the database, so a seed rotation reaches the database.
- **`readiness`:** keyed on the crypto key, ordered after `database-password`. No body, and a check Job that connects to the database and decrypts the stored secrets with the crypto key. Every part that connects to the database is ordered after it, so a changed key makes them stale but they keep running on the old value until the check passes. The check declares an `interval`, around five minutes. A failed interval check invalidates the gate: running parts stay up, since Seedling never stops a running dependant because a target isn't ready, but a part that restarts waits.
- **`upgrade`:** keyed on the version, ordered after `readiness`, with the parts that connect to the database as its exclusive selection. Its body runs the new release's `upgrade` subcommand in a Job from the new server image. Its check runs `just-migrate list --pending --check`, which exits non-zero when migrations are pending.
- **`certificates`:** keyed on the hostnames of the `https` URLs (canonical, and the portal's when set). Its body calls `rt.warm_certs(app).ready()`. Nothing is ordered after it, so a certificate that can't be issued raises `gate_failed` without holding the server back. Seedling reports the app as installing, not set up, until every gate is satisfied, including this one.
- The frontends (the web app, and on central the patient portal) are ordered after `upgrade` only, outside its exclusive selection, so they go on serving the previous release until the upgrade succeeds, then roll to the new one.
- The frontend version isn't in any gate's key. With one set, an upgrade leaves the frontends' image alone, but they still roll once the gate succeeds, because a workload ordered after a gate carries its key in its spec hash. The check that the frontend version isn't behind the version lives in the frontend version's validator, which Seedling runs on every change while that parameter is set, so it also catches a version change.

While the parts are down, API and sync requests fail at Seedling's proxy, with no `Retry-After`, so facility syncs show as failed until the upgrade finishes. The supervisor, with an actuator, would answer for them later.

The Retry upgrade action is gone: Seedling retries a failed gate on its own, and an operator runs a gate at once through `/apps/gates/run`.

## First draft

`seedling/central/` and `seedling/facility/` are a first draft, written to read rather than run. Each bundle's `seedling.toml` lists its script files in order, and Seedling joins them into one script.

`helpers.rhai`, `params.rhai`, `gates.rhai` and the database's `postgres.rhai` are shared by both bundles. They live in `seedling/shared`, which each bundle's `seedling.toml` includes, and the Seedling CLI assembles the include whether it reads the folder or a GitHub URL.

## Database

- A `postgres` deployment runs PostgreSQL with its data on the app volume `postgres`, mounted at `/var/lib/postgresql`, beneath which the image keeps each major's data as `<major>/docker`. The image is pinned in `shared/postgres.rhai` to an exact version, the major written separately as the `postgres` gate's key.
- It is reached through a `database` service the parts mount, at `localmount:5432`, so `DATABASE_URL` is built by the definition. The password is `std::random_bytes("database-password", 32)` in hex. `POSTGRES_PASSWORD` only applies when the database is created, so the `database-password` gate sets it on the role whenever it changes, as it does on a seed rotation. The database name and role are `tamanu`.
- A **psql** shell attaches a Job running `psql` with the same URL.
- The container starts as root with `CHOWN`, `FOWNER`, `DAC_OVERRIDE`, `SETUID` and `SETGID`, so the image's entrypoint can own the data directory and drop to the `postgres` user. Its health check is `pg_isready`, monitoring rather than replacing, since crash recovery can outlast any grace window.
- PostgreSQL 18 is the first major a Tamanu definition runs, matching CI's, so no definition yet upgrades from an older one, and the `postgres` gate refuses older data. The definition that first names 19 adds the in-place upgrade to the gate's body: snapshot the volume, then `pg_upgrade --link` in a Job from an image carrying the old and new majors' binaries, which Tamanu builds from the PostgreSQL Debian packages. Each later major adds one, and dropping one is a release decision.

To verify on a Seedling host: that the volume's directory lets the entrypoint take ownership with those capabilities, and that `/dev/shm` is large enough for parallel queries (PostgreSQL's dynamic shared memory).

## Publishing

On a release tag, a job in `cd.yml`, shaped like `cd-package-frontend.yml`:

1. Writes the release's image tag and Tamanu version into each bundle's `[metadata]`.
2. Packs each bundle with `seedling-ctl definitions pack`, which assembles the include.
3. Uploads both to `bes-tamanu-release-servers/{version}/` and attaches them to the GitHub release.
4. Posts each to Canopy through `.github/actions/meta-api`, at `/artifacts/{version}/seedling-central/linux-any` and `/artifacts/{version}/seedling-facility/linux-any`, with the `servers.ops.tamanu.io` URL.

Unlike the frontends' post, a failure here fails the job.

`.github/actions/install-seedling-ctl` installs `seedling-ctl` from a pinned Seedling release's standalone build on `tools.ops.tamanu.io`, after verifying its build attestation. The APT package is not used: it installs and starts the daemon, and depends on podman.

`check-seedling-definitions.yml` runs `seedling-ctl definitions check` on both bundles, with no parameters set and with sample values for every parameter, on every PR that touches `seedling/` or the install action. The canonical URLs take Seedling's `url-origin` kind.

Both bundles declare `seedling = ">=0.13"`: they use gates, `std` helpers and the metadata table, which v0.13.0 is the first release to carry. The install action's version is at least that requirement.

The version parameter stays untyped, and its validator parses the tag itself. The frontend version takes the `version-semver` kind on a published definition, since only a release is accepted there.

Publishing writes the release into the `[metadata]` table of each bundle's `seedling.toml`, as `tag` (the image tag) and `version` (the Tamanu version from `package.json`), and the version parameter's default and the minor checks read it through `app.metadata()`.

### What the draft assumes that doesn't exist yet

Tamanu:
- **A `CRYPTO_KEY` environment variable** holding the key as 64 hex digits, read in place of `CRYPTO_KEY_FILE`. Today the key is read from a file holding 32 raw bytes (`readKeyFile` in `packages/shared/src/utils/crypto.js`), and Seedling's declared writes take a string or a bundle file, not the Blob `std::decode_hex` returns. The Seedling `random` kind generates a 64-hex-digit value, which is the reason for the hex form.
- **A `checkReadiness` subcommand** on both servers. It connects with `DATABASE_URL`, decrypts every stored secret with the key, exits non-zero naming which check failed, and never prints the password.
- **A `SYNC_API_URL` environment variable** on the facility, so the API reaches the sync part. Today the address is in config only (`sync.syncApiConnection`).
- **A `PATIENT_PORTAL_URL` environment variable** on central. Today it is in config only (`patientPortal.portalUrl`).

Seedling:
- **A runtime handle method that snapshots an app volume**, which the `postgres` gate calls before upgrading. Today a snapshot is only an Operator Interface request (`/volumes/site/snapshot`).
- **Installing a definition from Canopy**, by its artefact or through a catalogue of what a host can run. Today Seedling fetches a definition only by OCI reference, or takes one pushed to it.

Authentication secrets: optional, and derived from the app seed with `std::random_bytes` when unset. Losing one only logs everyone out, so a new host or a seed rotation costs no more than a logout, and rotating the seed becomes the way to rotate them.

Trusted proxies: the parts trust `fc00::/7`. Seedling's pods are IPv6 only, within the host's unique local `/48`, and its proxy connects to the parts from its own address in that prefix.

## Explicitly rejected

- **An operator-provided database, named by a database URL parameter.** The definition runs its own PostgreSQL, pinned per release, so Tamanu supports one PostgreSQL version per minor and a new install needs nothing set up beside it.
- **Publishing the definitions in the server images' index.** They are release artefacts in Canopy instead, beside the images rather than within them.
- **Backup and restore actions in the definition.** Seedling's own backups cover the database volume.
- **A volume per PostgreSQL major, upgraded by copying.** Seedling's snapshots give the rollback that keeping the old data would, so the upgrade links in place.

- **Deriving the crypto key from the app seed.** A derived value is withheld from operators and changes when the app is registered afresh, such as on a new host, so a derived crypto key could never be carried to another host and would no longer decrypt the stored secrets. It stays a required `random`-kind parameter, which an operator generates or enters.
