# Plan: reference data availability by facility

Consolidates TAM-7060 (imaging areas ignore Available Facilities) and TAM-7133 (specimen type ignores it) into one fix, widened to every reference data type, per the reference data availability spec (RDAVL).

## Decisions

- Honour Available Facilities on every type where a user picks from a list and options differ by facility; remove it from every other type (see the spec for the list).
- Newly honoured: all `IMAGING_AREA_TYPES`, `specimenType`, `noteType`, `appointmentType`, `bookingType`, `diet`, `carePlan`.
- Not honoured (field removed): encounter lists (triage reason, arrival mode, referral source, discharge disposition), billing lists (patient billing type, payment method), vaccine lists (circumstance, manufacturer), all reason lists, and the patient and place types.
- List filters are in scope. Server-side enforcement on submit, mobile, and import validation of imaging type codes are out of scope.
- Forms and charts (surveys), raised in TAM-7060's comments, are not reference data and are out of scope.

## Steps

- [ ] One constant listing the `reference_data` types that honour Available Facilities (e.g. `FACILITY_RESTRICTABLE_REFERENCE_TYPES` in `@tamanu/constants`), replacing the inline `facilityFilterTypes` list in `packages/shared/src/services/suggestions/suggestions.js`
- [ ] Add the newly honoured types to it; confirm each one's web dropdown goes through the suggester with `facilityId` (`useSuggester` sends it by default)
- [ ] Imaging areas: `GET imagingRequest/areas` (`packages/facility-server/app/routes/apiv1/imaging.js`) applies `buildAvailableFacilitiesFilter`; `useImagingRequestAreas.js` sends `facilityId`
- [ ] Imaging types: `ImagingRequestForm.jsx` compares codes normalised on both sides (`camelCase`) so multi-word types (`xRay`, `ctScan`, ...) no longer fail open
- [ ] Imaging requests search bar (`ImagingRequestsSearchBar.jsx`) drops imaging types not available at the facility, the same way the request form does
- [ ] Confirm the other list filters (lab requests: category, priority, laboratory; notes: note type; location bookings: booking type; outpatient appointments: appointment type) pass `facilityId` through their suggesters
- [ ] Note types: check that system-created notes (treatment plan, discharge, system) never look a note type up through the facility-filtered suggester
- [ ] Manage Reference Data: `getColumnsForModel` omits `availableFacilities` for types not in the constant (form and search bar)
- [ ] Export: omit the `availableFacilities` column for those types
- [ ] Import: `referenceDataLoaderFactory` / `baseSchemas.js` reject a non-empty `availableFacilities` on a sheet whose type is not in the constant, with an error naming the column and row; an empty column passes
- [ ] Existing stored values on unrestrictable types are left as they are: they're no longer read or shown, and a bulk `UPDATE` to clear them would resync every touched row
- [ ] Tests: suggester filtering per newly honoured type, imaging areas endpoint, imaging type code normalisation, importer rejection and empty pass-through, Manage Reference Data columns
