---
id: PREADM
---

# Pre-admission encounters

Applies to the Pre-admission encounter type in the desktop app: opening one ahead of a planned hospital admission, recording against it before the patient arrives, admitting or cancelling it, how it sits alongside a patient's other active encounter, and the listing that tracks active pre-admissions.

## What a pre-admission is

- A pre-admission is an encounter opened ahead of a planned hospital admission.
- A pre-admission is active from the time it is created until it is admitted or cancelled.
- An active pre-admission offers everything recorded against any other active encounter: notes, forms, vitals, requests, and the rest of the encounter view's tabs.
- A pre-admission has a planned arrival date, a date without a time, where other encounters have the date and time they started.
- A pre-admission belongs to the facility it was created at, whether or not it has a location.
- Pre-admission has its own colour, used wherever encounter types are colour-coded.
- A pre-admission carries no patient status, so a patient whose only active encounter is a pre-admission is not an inpatient, an outpatient, or an emergency patient.

> [!NOTE]
> Staff start work on an admission before the patient arrives: sending the patient forms, taking a clinical history, and noting calls from the surgeon or anaesthetist. The pre-admission gives that work an encounter to sit on, which then becomes the admission itself.

## Creating a pre-admission

- Pre-admission is one of the encounter types offered in the Create encounter modal, and choosing it opens the pre-admission form.
- Planned arrival date, Department, and Supervising clinician are required.
- Area, Location, Patient type, Referral source, Diet, and Reason for encounter are optional.
- A location on a pre-admission is where the patient is expected to be admitted. The location stays available to other patients until the pre-admission is admitted.
- A patient has at most one active pre-admission. The Create encounter modal offers Pre-admission only while the patient has none.

## Alongside another encounter

- A pre-admission is held apart from the patient's active encounter. A patient with an active pre-admission can have one other active encounter of any type, and either can be opened first.
- A user can open either encounter and record against it, and what is recorded stays on the encounter it was recorded from.
- Anything recorded from outside an encounter that attaches to the patient's active encounter attaches to the other encounter, and is handled as it is for a patient with no active encounter when the pre-admission is the only one.
- A patient's death closes their pre-admission along with their other active encounter.

> [!NOTE]
> A patient booked for surgery may still turn up at a clinic or the emergency department before their admission, and that visit cannot wait for the pre-admission to be closed.

### Starting another encounter

- Starting a new encounter for a patient with an active pre-admission opens the Create encounter modal with a notice of the pre-admission, giving its planned arrival date and a View encounter action that opens it.
- The same modal opens when the new encounter is started from the outpatient appointments calendar or the location bookings calendar.

### Starting a pre-admission from an active encounter

- On the patient summary, an overflow menu beside View encounter on the patient's other active encounter offers Create pre-admission encounter, which opens the pre-admission form directly.
- The menu is offered for an active encounter of any type, while the patient has no active pre-admission.

## On the patient summary

- An active pre-admission has its own card on the patient summary, showing its type and facility, planned arrival date, supervising clinician, location, referral source, and reason for encounter, with a View encounter action.
- A patient with both a pre-admission and another active encounter shows a card for each, the other encounter's first.
- A patient whose only active encounter is a pre-admission shows its card along with the action to admit or check in.
- In the encounter history table, an active pre-admission's Date column shows its planned arrival date alone.

## Viewing a pre-admission

- View encounter on its card, or its row in the encounter history table, opens the pre-admission in the encounter view.
- The encounter view shows the planned arrival date where other encounters show when they started, and shows no location when none has been chosen.
- Admit to hospital is the only action button on an active pre-admission.
- Its overflow menu offers Edit encounter details and Cancel pre-admission.
- Edit encounter details opens the pre-admission's details with the same required and optional fields as creating it.

## Admitting

- Admit to hospital changes the pre-admission into a hospital admission.
- The admit modal states the change of encounter type from Pre-admission to Hospital admission, and asks for the details asked for when admitting from any other encounter type: admission date and time, estimated discharge date, patient type, diet, supervising clinician, department, area, and location.
- Details already on the pre-admission are filled in, and the admission date and time starts at the current date and time.
- Area and Location are required.
- The location chosen is where the patient is from the moment of admission, with no option to plan the move.
- Admitting adds a system-generated note recording the change of encounter type, as every other change of encounter type does.
- Once admitted, the encounter is a hospital admission like any other, starting at its admission date and time, and everything recorded during the pre-admission stays on it.
- A pre-admission can be admitted once the patient has no other active encounter. While they have one, Admit to hospital tells the user that the other encounter has to be discharged first.

> [!NOTE]
> A patient has one active encounter besides a pre-admission, so admitting while another is active would leave them with two.

## Cancelling

- Cancel pre-admission asks the user to confirm, and takes an optional reason for cancellation.
- A cancelled pre-admission is closed. Nothing further is recorded against it, and the patient can be given a new pre-admission.
- A cancelled pre-admission stays in the patient's encounter history, marked as cancelled, with its reason and everything recorded against it still viewable.

## Location bookings

- A location booking can be linked to a patient's pre-admission, which is listed with their other encounters when choosing the encounter to link.

## Pre-admission listing

- The listing shows the patients with an active pre-admission at the current facility, one row for each.
- The view is titled "Pre-admission listing", and is listed as "Pre-admissions" under Patients in the sidebar, after Outpatients.
- The table columns are, in order: Patient ID, First name, Last name, DOB, Sex, Planned arrival date, Area, Location, Department, Clinician.
- Area and Location are blank for a pre-admission without a location.
- Rows are ordered by planned arrival date, soonest first, until the user picks another sort.
- Clicking a row opens that patient's summary page.
- Search fields are kept when the user leaves the listing and returns to it, as they are on the Inpatients and Outpatients listings.
- The table [remembers each user's choice of page size](../platform/table-pagination.md#remembered-page-size).

## Configuration

- A deployment switches the Pre-admission encounter type on or off with a feature setting, which is on by default.
- With it off, the Create encounter modal does not offer Pre-admission, the overflow menu beside View encounter is hidden, and the Pre-admissions listing is absent from the sidebar.
- A pre-admission created before the type was switched off stays on the patient's summary, and can still be viewed, admitted, or cancelled.
- The Pre-admissions item is part of the facility sidebar layout settings in the admin panel, alongside the other Patients items.
