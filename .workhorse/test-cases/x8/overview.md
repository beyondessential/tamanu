# Null prescription routes break facility sync pulls

Scenarios that show a facility keeps syncing when central holds a record the model would reject,
and that the backfill fills routes in without inventing them.

## Persisting incoming changes

- [x] A facility pulls a prescription it already holds whose route is null: the pull succeeds and
      the record's other changes land (verifies spec: SYNC)
- [x] A facility pushes a prescription whose route is null to central: the push succeeds (verifies
      spec: SYNC)
- [x] A date-time arriving in another form, such as an ISO 8601 string with a zone, is stored in the
      product's own date-time form rather than rejected (verifies spec: SYNC)
- [x] A payload carrying only some of a record's columns leaves the others as they were, rather than
      writing the model's defaults over them (verifies spec: SYNC)
- [x] A record central has deleted that would be invalid as a live record still persists, with its
      delete (verifies spec: SYNC)
- [ ] End to end: a facility holding a prescription with a null route runs a full sync against a
      central that has since edited that row, and the sync completes rather than looping. This is
      the reported outage; the unit coverage above exercises the persist step, not a whole session

## Backfilling the route

- [x] A prescription with no route takes the route configured against its medication
- [x] A configured route stored in another case, such as `Topical`, is read as the product's own
      value
- [x] A configured route the product does not recognise is left alone
- [x] A prescription whose medication has no configured route is left alone
- [x] A prescription whose medication configuration has been removed is left alone
- [x] A prescription that already has a route keeps it
- [x] A soft-deleted prescription is filled in too, so no null route is left behind
- [ ] Central and a facility, each running the migration against the same reference data, derive the
      same route for the same prescription
- [ ] On a deployment carrying thousands of backfilled rows, the FHIR materialisation queue drains
      after the upgrade rather than stalling

## Still owed

- [ ] The prescriptions left with no route after the backfill are counted per deployment and per
      medication, for the clinical side to rule on
