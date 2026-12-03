---
id: PREADM
---

# Pre-admission encounters

Applies to the Pre-admission encounter type in the desktop app: opening one ahead of a planned hospital admission, recording against it before the patient arrives, admitting or cancelling it, and the listing that tracks active pre-admissions.

## What a pre-admission is

- A pre-admission is an encounter opened ahead of a planned hospital admission.
- A pre-admission is active from the time it is created until it is admitted or cancelled.
- An active pre-admission is the patient's active encounter. A patient has one active encounter at a time, so no other encounter is started for them until the pre-admission is admitted or cancelled.
- An active pre-admission offers everything recorded against any other active encounter: notes, forms, vitals, requests, and the rest of the encounter view's tabs.
- A pre-admission has a planned admission date, a date without a time, which is usually in the future.
- Records are made against a pre-admission at the time they are taken, ahead of its planned admission date, such as a form the patient fills in or vitals they report from home.
- A pre-admission belongs to the facility it was created at.
- A pre-admission has no area or location for staff to choose or see. The patient's area and location are first chosen when the pre-admission is admitted.
- Pre-admission is colour-coded pink wherever encounter types are colour-coded, including the Create encounter modal, the patient summary, the encounter history table, the encounter view, the sidebar, and recently viewed patients.
- A pre-admission carries no patient status, so a patient with an active pre-admission is not an inpatient, an outpatient, or an emergency patient.

> [!NOTE]
> Staff start work on an admission before the patient arrives: sending the patient forms, taking a clinical history, and noting calls from the surgeon or anaesthetist. The pre-admission gives that work an encounter to sit on, which then becomes the admission itself.

## Creating a pre-admission

- Pre-admission is one of the encounter types offered in the Create encounter modal, described as "Record details of an admission ahead of time".
- Choosing it opens the pre-admission form, titled "Create encounter | Pre-admission", with Cancel and Create encounter actions.
- The form shows the encounter type, which cannot be changed.
- Planned admission date, Department, and Supervising clinician are required.
- Patient type, Referral source, Diet, and Reason for encounter are optional.

## On the patient summary

- An active pre-admission shows as the patient's current encounter, in the card every encounter type uses, with its planned admission date where other encounters show when they started, no location, and a View encounter action.
- In the encounter history table, an active pre-admission's Date column shows its planned admission date alone, and its Area is blank.

## Viewing a pre-admission

- View encounter on its card, or its row in the encounter history table, opens the pre-admission in the encounter view.
- The encounter view shows the pre-admission's encounter type, planned admission date, department, supervising clinician, patient type, referral source, diet, and reason for encounter.
- Admit to hospital is the only action button on an active pre-admission.
- Its overflow menu offers Edit encounter details and Cancel pre-admission.
- Edit encounter details opens the pre-admission's details with the same required and optional fields as creating it.

## Admitting

- Admit to hospital changes the pre-admission into a hospital admission.
- The admit modal states the change of encounter type from Pre-admission to Hospital admission, each type underlined in its colour.
- It asks for the time of transfer, supervising clinician, department, area, location, admission date and time, estimated discharge date, patient type, and diet.
- Time of transfer, Supervising clinician, Department, Area, Location, and Admission date & time are required.
- Time of transfer is when the change of encounter type happened, and Admission date & time is when the admission starts. Both start at the current date and time.
- Details already on the pre-admission are filled in. Area and Location start empty.
- The location chosen is where the patient is from the moment of admission, with no option to plan the move.
- Admitting adds a system-generated note recording the change of encounter type, as every other change of encounter type does.
- Once admitted, the encounter is a hospital admission like any other, starting at its admission date and time, and everything recorded during the pre-admission stays on it.

## Cancelling

- Cancel pre-admission asks the user to confirm, warning that cancelling cannot be undone, and takes an optional reason for cancellation.
- The confirmation's actions are Go back and Cancel pre-admission.
- A cancelled pre-admission is closed. Nothing further is recorded against it, and the patient can be given a new encounter of any type.
- Cancelling adds a system-generated note to the pre-admission recording that it was cancelled, with the reason when one was given.
- A cancelled pre-admission stays in the patient's encounter history, marked as cancelled, with everything recorded against it still viewable.

## Location bookings

- A location booking can be linked to a patient's pre-admission, which is listed with their other encounters when choosing the encounter to link.

## Pre-admission listing

- The listing shows the patients with an active pre-admission at the current facility.
- The view is titled "Pre-admissions", and is listed under the same name under Patients in the sidebar, after Outpatients.
- Recently viewed patients with an active pre-admission are shown above the search, as on the other encounter listings.
- The table columns are, in order: Patient ID, First name, Last name, DOB, Sex, Planned admission date, Department, Clinician.
- The search bar shows Patient ID, First name, Last name, and Planned admission date, with further fields under advanced search.
- Rows are ordered by planned admission date, soonest first, until the user picks another sort.
- Clicking a row opens that patient's summary page.
- Search fields are kept when the user leaves the listing and returns to it, as they are on the Inpatients and Outpatients listings.
- The table [remembers each user's choice of page size](../platform/table-pagination.md#remembered-page-size).

## Configuration

- A deployment switches the Pre-admission encounter type on with a feature setting, which is off by default.
- Switching it on gives each facility a location named "Pre-admission", which holds that facility's pre-admissions until they are admitted. It is not offered wherever a location is chosen, and is not listed in bed management.
- With it off, the Create encounter modal does not offer Pre-admission, and the Pre-admissions listing is absent from the sidebar.
- A pre-admission created before the type was switched off stays the patient's active encounter, and can still be viewed, admitted, or cancelled.
- The Pre-admissions item is part of the facility sidebar layout settings in the admin panel, alongside the other Patients items.
