# Pre-admission encounter designs

Screenshots of the Figma designs for the pre-admission encounter type (Tamanu Desktop 1), filed for reference while building. The [pre-admission encounters spec](../../../../specs/encounters/pre-admission.md) is the agreed behaviour; where a screenshot differs from it, the spec wins.

## In scope

| File | Shows |
|---|---|
| `figma-create-pre-admission-form.png` | The "Create encounter \| Pre-admission" form |
| `figma-pre-admission-encounter-view.png` | A pre-admission in the encounter view, with Admit to hospital and the overflow menu |
| `figma-admit-to-hospital.png` | The admit modal, changing Pre-admission to Hospital admission |
| `figma-cancel-pre-admission.png` | The cancel confirmation |
| `figma-pre-admissions-listing.png` | The Pre-admissions listing and its sidebar item |
| `figma-create-encounter-pre-admission-disabled.png` | The Create encounter modal with the Pre-admission type switched off |

## Out of scope for this card

These show a second encounter open alongside a pre-admission, which this card does not build: a pre-admission is the patient's one active encounter.

| File | Shows |
|---|---|
| `figma-create-encounter-active-pre-admission.png` | The Create encounter modal with an active pre-admission notice and the Pre-admission option disabled |
| `figma-patient-summary-encounter-and-pre-admission.png` | The patient summary with a hospital admission and a pre-admission notice together |
| `figma-encounter-card-overflow-menu.png` | The "Create pre-admission encounter" overflow menu on an active encounter |

They are still the reference for the Pre-admission option's icon, description and pink colour, and for the pre-admission row in the encounter history table.

## Where the screenshots and the spec differ

- Telehealth appears in several screenshots and is not part of this card.
- The listing labels the date "Planned arrival date". It is "Planned admission date" everywhere.
- The admit modal follows the shipped admit modal, with two additions from the design: a required Time of transfer, and no choice between finalising and planning the move.
