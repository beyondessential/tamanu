---
id: FSRCH
---

# FHIR search

Applies to searching materialised FHIR resources through the FHIR API by the resources they reference, directly or with chained search parameters, and the parameters a chain can pass through.

## Borrowed terms

- [Reference parameters](https://hl7.org/fhir/R4B/search.html#reference): FHIR search parameters that match resources by the resource a reference element points at.
- [Chained parameters](https://hl7.org/fhir/R4B/search.html#chaining): a FHIR search that filters resources by the properties of a resource they reference, written as a reference parameter followed by `.` and a search parameter of the referenced resource, as in `encounter.status=finished`.

## Reference parameters

- A reference search parameter matches resources whose reference points at the resource named in the search value.
- The value is written as `Type/id`, as a bare id, or as a URL ending in `Type/id`, which is matched by the type and id it ends with.
- A bare id matches a reference of any type the parameter can point at with that id. A type modifier narrows it to one type, as in `subject:Patient=<id>`.
- A value or type modifier naming a type the parameter cannot point at is refused as an unsupported parameter, as is any other modifier on a reference parameter.
- A reference that does not resolve to a materialised resource matches no search value.
- Comma-separated values match any of them, and repeating the parameter requires every repetition to match.

## Chained search

- Every reference search parameter can be chained into the search parameters of the resource type it references.
- A chain can pass through any number of references, as in `encounter.serviceProvider.identifier=<code>`.
- A resource matches when the resource its reference points to matches the rest of the chain.
- A resource whose reference does not resolve to a materialised resource does not match a chained parameter on that reference.
- Where a reference parameter can point at more than one resource type, the chain names the type with a type modifier, as in `subject:Patient.family=Smith`. A type modifier is accepted on a reference parameter with a single type too.
- The last parameter in a chain takes the same values and modifiers it takes when searched directly.
- Comma-separated values on a chained parameter match any of them, and repeating a chained parameter requires every repetition to match, as for unchained parameters.
- A chain naming a parameter the resource type at that link does not support, a type the reference cannot point at, or a type the FHIR API does not serve, is refused as an unsupported parameter.

## Permissions on a chain

- A chained search requires read access to every resource type the chain passes through, as well as to the resource type being searched.
- A chained search through a resource type the client cannot read is refused as forbidden, naming that resource type.
- A referenced resource matches a chain only where the client could read it when searching that resource type directly, so a ServiceRequest reached through a chain is limited to the categories the client can read.

> [!NOTE]
> Filtering on a referenced resource's fields reveals whether a matching resource exists, so a client is held to the same read access it would need to search that resource directly.

## Encounter search parameters

- An Encounter's organisation is searched and included with the `serviceProvider` parameter, which matches the Organization for the facility of the encounter's current location.

> [!NOTE]
> The FHIR standard names this parameter `service-provider`. Integrations already search and include on `serviceProvider`, so a move to the standard names would be made across every FHIR resource at once rather than for one parameter.

## Finding a facility's ServiceRequests

- An integration serving one facility finds that facility's ServiceRequests with `encounter.serviceProvider.identifier=<facility code>`.
- A ServiceRequest belongs to the facility of its encounter's current location, so a request follows its encounter when the patient moves to another facility.

> [!NOTE]
> The encounter's facility was chosen over the facility a request was ordered at so that no change to the ServiceRequest resource or rematerialisation is needed. A request ordered at one facility appears under another once its encounter moves there.
