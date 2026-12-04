# Test cases: chained FHIR search and reference parameters

Automated in `packages/central-server/__tests__/hl7fhir/materialised/chainedSearch.test.js` unless noted.

## Reference parameters

- [x] Search ServiceRequests with `encounter=Encounter/<id>` and get only that encounter's requests (verifies spec: FSRCH)
- [x] Search with a bare encounter id and get that encounter's requests (verifies spec: FSRCH)
- [x] Search with `encounter:Encounter=<id>` and get that encounter's requests (verifies spec: FSRCH)
- [x] Search with a full URL ending in `Encounter/<id>` and get that encounter's requests (verifies spec: FSRCH)
- [x] Search with two comma-separated encounters and get both encounters' requests (verifies spec: FSRCH)
- [x] Search with an id no resource has and get an empty bundle (verifies spec: FSRCH)
- [x] Search with `encounter=Patient/<id>` and get a not-supported OperationOutcome (verifies spec: FSRCH)
- [x] Search with `encounter:Patient=<id>` and get a not-supported OperationOutcome (verifies spec: FSRCH)
- [x] Search with `encounter:identifier=<id>` and get a not-supported OperationOutcome (verifies spec: FSRCH)
- [x] Search on a reference parameter that can point at more than one type with a bare id, and match references of each type (`packages/shared/__tests__/routes/fhir/search/where.test.js`, as no materialised resource has such a parameter yet; verifies spec: FSRCH)

## Encounter parameters

- [x] Search Encounters with `service-provider=Organization/<id>` and get that facility's encounters (verifies spec: FSRCH)
- [x] Search Encounters with `serviceProvider=` and get a not-supported OperationOutcome (verifies spec: FSRCH)
- [x] `_include=Organization:service-provider` on Encounter includes the facility's Organization (`Encounter.test.js`, verifies spec: FSRCH)

## Chained parameters

- [x] Search ServiceRequests with `encounter.service-provider.identifier=<facility code>` and get only that facility's requests (verifies spec: FSRCH)
- [x] Chain ending on a reference, `encounter.service-provider=Organization/<id>`, and get that facility's requests (verifies spec: FSRCH)
- [x] Chain with type modifiers on each link and get the same result as without (verifies spec: FSRCH)
- [x] Chain with two comma-separated facility codes and get both facilities' requests (verifies spec: FSRCH)
- [x] Repeat the chained parameter with two different facility codes and get an empty bundle (verifies spec: FSRCH)
- [x] Combine a chained parameter with `_id` of a request at another facility and get an empty bundle (verifies spec: FSRCH)
- [x] Chain into a parameter Encounter does not support and get a not-supported OperationOutcome naming it (verifies spec: FSRCH)
- [x] Chain through `status`, which is not a reference, and get a not-supported OperationOutcome (verifies spec: FSRCH)
- [x] Chain through `encounter:Patient` and get a not-supported OperationOutcome (verifies spec: FSRCH)
- [x] Move a patient's encounter to another facility, rematerialise, and see its requests follow it to the new facility's search (verifies spec: FSRCH)
- [x] A ServiceRequest whose encounter's Organization has not materialised, so its encounter is unresolved, is not matched by the facility chain (verifies spec: FSRCH)

## Permissions on a chain

- [x] With ServiceRequest read only, the facility chain is refused as forbidden naming Encounter (verifies spec: FSRCH)
- [x] With ServiceRequest and Encounter read, the facility chain is refused as forbidden naming Organization (verifies spec: FSRCH)
- [x] With ServiceRequest, Encounter and Organization read, the facility chain returns that facility's requests (verifies spec: FSRCH)
- [ ] A chain that reaches ServiceRequests only matches the categories the client can read (verifies spec: FSRCH; no searchable resource references ServiceRequest yet)

## Performance

- [x] On a deployment-sized database, the facility chain's plan uses the `service_requests_encounter_reference` and `encounters_service_provider_reference` indexes (checked by hand on synthetic data: 200 Organizations, 200k Encounters, 400k ServiceRequests; about 45 ms)
- [ ] Recheck the facility chain's plan on a copy of a real deployment's FHIR tables
