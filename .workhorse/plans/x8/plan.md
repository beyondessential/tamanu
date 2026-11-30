# Null prescription routes break facility sync pulls

## Diagnosis

A facility pull of an existing record throws `SequelizeValidationError` and retries forever when the
record's data fails Sequelize model validation. The sync persist path validates on one half of the
write and not the other:

- `saveCreates` uses `bulkCreate`, which does not validate, so a bad row lands silently the first
  time it reaches a facility.
- `saveUpdates` uses `Model.update`, whose `validate` option defaults to `true` in Sequelize 6, so
  every pull of that row after the first throws.

The facility cannot edit central's copy, so the pull can never succeed. `saveIncomingChanges.ts`
carries `// validateRecord(data, null); TODO add in validation`, so the persist path was never meant
to validate: the validation in `saveUpdates` is Sequelize's default rather than a decision.

`prescriptions.route` is the column that bit, but the trap is general. Nine columns on synced models
declare `allowNull: false` over a nullable database column (`prescriptions.route`,
`appointments.start_time`, `imaging_requests.imaging_type` and `.status`,
`lab_requests.requested_date`, `lab_request_attachments.title`,
`report_definition_versions.query` and `.query_options`, `translated_strings.text`), and model-level
validators such as `Discharge.mustHaveEncounter` run on sync updates too, ignoring Sequelize's
per-attribute `skip`.

## Decisions

- **The fix is in the sync persist path, on both servers.** The same deadlock exists on the push
  side: a facility holding a row central's model rejects can never push it either. `saveCreates`
  does not validate on either server, so validating updates buys nothing.
- **The setters are applied explicitly rather than just flipping `validate: false`.** Measured:
  Sequelize applies a model's attribute setters as a side effect of validating (`model.js:1928`), so
  turning validation off alone would send a date-time in any other form to its `character(19)`
  column unconverted and fail with `value too long`. `applySetters` does the `build()` that
  `bulkCreate` already gets for free, and picks only the keys the payload carries, so a model
  default cannot be written over a column the payload leaves alone.
- **`route` stays `allowNull: false` on the model.** It is the statement of intent, and the API
  enforces it for real (`medicationValidationSchema.js`, a zod enum). The database column is what
  should move, once the data is clean.
- **The backfill reads `reference_drugs.route`, not the medication's other prescriptions.** The
  migration runs on central and on every facility, and each facility holds only a subset of the
  prescriptions, so inferring from sibling rows would have central and facilities derive different
  routes for the same prescription. Reference data is synced to every server, so reading the drug's
  configured route — the value the prescription form prefills — gives every server the same answer.
- **No `NOT NULL` constraint yet.** Rows whose medication has no configured route are left alone,
  so the column cannot be tightened until the clinical side has ruled on what is left.

## Steps

- [x] Reproduce the reported failure against a migrated database
- [x] Audit every Sequelize attribute against the live schema for `allowNull` mismatches
- [x] Spec the persistence behaviour in the sync overview
- [x] Stop `saveUpdates` validating, keeping setter normalisation
- [x] Regression tests: a record the model rejects persists, pulling and pushing
- [x] Guard tests: date-time normalisation survives, model defaults do not leak
- [x] Backfill migration reading the medication's configured route
- [x] Migration tests
- [ ] Clinical review of the prescriptions left with no route, then `NOT NULL` (follow-up card)
