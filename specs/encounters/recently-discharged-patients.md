---
id: RDISCH
---

# Recently discharged patients

Applies to the listing, under the Facility admin section of the sidebar, of patients discharged from the current facility within the past 24 hours, showing where and by whom each patient was discharged.

## Which discharges are listed

- A discharge is an encounter at the current facility whose end date has been set.
- Encounters are grouped by patient status, matching the Status column of the All patients listing: Inpatient (Hospital admission), Outpatient (Clinic, Imaging), and Emergency (Triage, Active ED care, Emergency short stay).
- Form response and Vaccination record encounters carry no patient status, since they close as soon as they are created.
- [Pre-admission](pre-admission.md) encounters carry no patient status, since the patient has not yet arrived, so a cancelled pre-admission is not listed as a discharge.
- An encounter is listed when its location belongs to the current facility, its end date is no more than 24 hours ago, and its encounter type carries a patient status.
- A discharge dated in the future is listed, so that a mistaken discharge date can be noticed and corrected.
- Discharges made automatically by the system, such as outpatient encounters closed overnight or encounters closed on a patient's death, are listed like any other discharge.
- A patient with more than one discharge in the window appears once, for their most recent discharge that matches the search.
- Deceased patients are listed, with their whole row shown in red.

> [!NOTE]
> The listing is what lets staff find and follow up a recently discharged patient without already knowing who they are.

## Table

- The view is titled "Recently discharged patients".
- The table columns are, in order: Patient ID, First name, Last name, DOB, Sex, Encounter type, Area, Department, Clinician, Discharge date.
- The Patient ID column and search field carry the deployment's short label for the patient's display ID, "NHN" unless translated, as on every other patient list.
- Encounter type shows the discharged encounter's patient status: Inpatient, Outpatient, or Emergency.
- Area shows the area of the location the encounter was in when it was discharged, or is blank when that location has no area.
- Department shows the department the encounter was assigned to when it was discharged.
- Clinician shows the clinician recorded as discharging the encounter, or "N/A" when the system discharged it without recording a clinician.
- Discharge date shows the date of the encounter's end date, and hovering over it shows both the date and time.
- Rows are ordered by discharge date and time, most recent first, until the user picks another sort, which the table [remembers for them](../platform/table-pagination.md#remembered-sort).
- Every column except Patient ID is sortable, with text sorted ignoring case. Sorting by Encounter type groups rows by patient status.
- Clicking a row opens that patient's summary page.
- When no patients match, the table shows "No patients found".
- The table offers the [large page sizes](../platform/table-pagination.md#large-page-sizes) and [remembers each user's choice of size](../platform/table-pagination.md#remembered-page-size).

## Search

- The search bar shows Patient ID, First name, Last name, and Encounter type, in that order, with Area, Department, and Discharging clinician, in that order, under advanced search.
- Patient ID, First name, and Last name match any part of the value, ignoring case.
- Encounter type offers Inpatient, Outpatient, and Emergency, and matches the discharged encounter's patient status.
- Area matches the area of the location the encounter was in when it was discharged.
- Department matches the department the encounter was assigned to when it was discharged.
- Discharging clinician matches the clinician recorded as discharging the encounter.
- Area, Department, and Discharging clinician suggest the values recorded on the discharges in the window, including areas and departments since made inactive and clinicians since deactivated.
- Search applies to every discharge in the window before each patient's most recent one is picked. A patient whose most recent discharge doesn't match is listed for their most recent earlier discharge in the window that does.
- Encounter type, Area, Department, and Discharging clinician are remembered for each user at each facility, so they still apply after the user leaves the view, reloads the app, or logs out and back in.
- Patient ID, First name, and Last name are kept when the user leaves the view and returns to it, and cleared when the app is reloaded or the user logs out, since they look up a single patient.

> [!NOTE]
> The filters match what was recorded at discharge, so a department, area, or clinician retired after a discharge still has to be selectable for that discharge to be found.

## Permissions

- Viewing the listed patients requires permission to list patients. A user without it sees the table's no-permission message, and searching is disabled.

## Configuration

- By default, the view is listed as "Recently discharged" under Facility admin in the sidebar, directly above "System errors".
- The item is part of the facility sidebar layout settings in the admin panel, alongside the other Facility admin items. It is visible by default, and a deployment can hide it or change its sort priority.
