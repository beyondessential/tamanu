---
id: RDAVL
---

# Reference data availability by facility

Applies to restricting reference data records to a set of facilities, which reference data types can be restricted, and how a restriction shapes the options offered in the desktop app.

## Restricting a record

- A record of a type that can be restricted carries Available Facilities, a list of facilities set through the `availableFacilities` column of its import sheet or in Manage Reference Data.
- A record with no facilities set is available at every facility.
- A record with facilities set is available only at those facilities.

## Types that can be restricted

- Imaging: imaging types, and the imaging areas of every imaging type.
- Labs: lab test types, lab test panels, lab test categories, priorities, laboratories, methods, sample sites, and specimen types.
- Medication: drugs, medication templates, medication sets and the medications within them, and medication preset labels.
- Procedures and tasks: procedure types, task templates, and task sets and the tasks within them.
- Notes: note types.
- Scheduling: appointment types and booking types.
- Encounters: diets.
- Patients: care plans.
- Insurance plans are restricted the same way, as set out in [insurance plans](../invoicing/overview.md#insurance-plans).

> [!NOTE]
> These are the types where a user picks from a list and the options differ between facilities, such as services one facility offers and another does not. Types describing the patient or the wider world (diagnoses, allergies, demographics, places) and reason lists read the same wherever they are seen, so they are not restricted.

## Where a restriction applies

- Wherever the desktop app offers records of a restricted type to choose from, in a form or a list filter, it offers only those available at the user's current facility.
- The imaging request form offers only the imaging types available at the facility, and for the chosen type only the imaging areas available at the facility.
- An imaging type's restriction applies however its code is capitalised or punctuated on the import sheet, so `X-Ray`, `X Ray` and `xRay` behave the same.
- The filters on the imaging requests, lab requests, notes and scheduling lists offer only options available at the facility.
- A record that already holds a restricted value shows that value wherever it is viewed, including at a facility where the value is not available.
- Notes the system creates on its own are written with their note type whatever that type's availability.

## Types that cannot be restricted

- Every other reference data type has no Available Facilities: Manage Reference Data does not show the field for it, and its export has no `availableFacilities` column.
- An import that gives a value in the `availableFacilities` column of a sheet whose type cannot be restricted is rejected, with an error naming the column and the row. An empty `availableFacilities` column on such a sheet imports without error.

> [!NOTE]
> Accepting a restriction on a type that ignores it would let an import succeed while changing nothing, so the import rejects it and the administrator knows straight away. Empty columns are accepted so that sheets exported from earlier versions, which carry the column on every type, still import.
