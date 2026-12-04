# Plan: chained FHIR search and reference parameters

Builds the [FHIR search](../../../specs/fhir/search.md) spec (FSRCH) in the shared FHIR search route (`packages/shared/src/routes/fhir/search/`).

## Design notes

- **References are stored** as `{ type: 'Encounter', reference: 'Encounter/<id>' }` when resolved, and with an `upstream://…` type and the upstream id when not. Matching compares the `reference` string with `Type/id`, so unresolved references never match.
- **Direct reference search** is a new `REFERENCE` case in `typedMatch`: one candidate `Type/id` uses equality, several (a bare id on a multi-type parameter) use an anchored regex over the alternatives.
- **Chains are resolved at parse time.** `parseRequest` splits a chained name on `.`, walks each link (type modifier, else the parameter's single reference type), finds the target among the searchable resources, checks read permission on it (403), and loads its parameters to validate the last link. The query map keeps the raw name as its key, with the resolved chain on each entry.
- **Chains become nested subqueries**, built inside out: the last parameter's where clause on the last resource, wrapped in that resource's `resolved` filter and permission filter (`applyPermissionsFilterToSearchQuery`), turned into SQL with `prepareQuery`, then matched by the previous link as `reference IN (SELECT 'Type/' || id …)`. A non-array path uses `col ->> 'reference'`, so an expression index can serve it; an array path uses `EXISTS` over `jsonb_path_query`.
- **Building the where clause becomes async**, since `prepareQuery` is. `buildSearchQuery` has one caller.
- **Indexes** on `fhir.service_requests ((encounter ->> 'reference'))` and `fhir.encounters ((service_provider ->> 'reference'))` serve the facility lookup this card exists for.
- **Encounter keeps its `serviceProvider` parameter name**, so the facility chain is `encounter.serviceProvider.identifier=<code>`. A rename to the standard `service-provider` was built and rolled back: existing clients may use the old name, and a move to standard names would be made across all FHIR resources at once.

## Checklist

- [x] Spec direct reference search in FSRCH
- [x] Direct reference matching in `where.js`, with type modifier and value-type validation
- [x] Chain parsing in `search.js`: links, type modifiers, target lookup, permission check, final-parameter validation
- [x] Shared read-permission check exported from `fhirPermissions.js`
- [x] Chain where-clause generation with nested subqueries and the target's permission filter
- [x] Migration adding the two expression indexes
- [x] Integration tests in central-server for direct references, chains, permissions and errors
- [x] Lint and run the FHIR materialised test suites

## Notes from the build

- Tests ran against a throwaway local Postgres 18: the new suite, all of `__tests__/hl7fhir` in central-server and facility-server's `FhirAuth` pass.
- On synthetic volume (200 Organizations, 200k Encounters, 400k ServiceRequests) the facility chain first ignored both indexes and took about 400 ms: the planner could not estimate the Organization identifier match (`'code' = ANY(SELECT jsonb_path_query …)`) and guessed half the table, so every level above it hash-joined over full scans.
- **Fix:** `singleMatch` adds a containment condition (`"identifier" @> '[{"value":"code"}]'`) beside exact token and reference matches on JSONB paths. Containment has a selectivity estimate, so the planner sees one Organization and walks both indexes, about 45 ms. Every token and reference path was audited against its stored shape, since containment does not unwrap arrays the way lax JSON paths do; all match.
