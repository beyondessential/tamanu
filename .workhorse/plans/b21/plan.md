# Plan: NHI long-stay bed fees as a Palau server customisation

## Code touchpoints

Mapped on `epic-palau-invoicing`. The branch has moved since, so re-check line numbers before relying on them.

- **The job.** `BedFeeCharger` runs hourly (`packages/facility-server/app/tasks/BedFeeCharger.js`) and calls `Invoice.recalculateBedFee` (`packages/database/src/models/Invoice/Invoice.ts:644`), which is also called when an encounter is created or updated. `reconcileBedFeeLines` (`Invoice.ts:757`) picks the product by category `BedFee` and location (`Invoice.ts:775`). This is the place the wrapper would go.
- **Night numbers.** `computeBedFeeChargeInstants` and `countBedFeeNightsByLocation` (`packages/utils/src/invoice/bedFee.ts:32`, `:77`) return a total per location. Nothing tracks which night of the stay each one is, and the split needs that.
- **One line per bed.** `invoice_items` is unique on invoice, source record type and source record id, and bed fee lines are looked up by that key, so a bed can carry only one line per invoice today. A long-stay line for the same bed needs either a change to that constraint or a different source record for the line.
- **The category.** A new entry in `INVOICE_ITEMS_CATEGORIES` (`packages/constants/src/invoices.ts:24`) with its model mapping, label and import validation. This part is ordinary product code; only the picking is Palau-specific.
- **Zero-quantity lines.** Bed fee lines at quantity 0 are hidden on the form and printout and removed at finalisation, keyed on the Location source type (`packages/web/app/utils/invoice.jsx:8`, `invoices.js:497`). Long-stay lines need the same treatment.
- **Start of the stay.** Bed fees only accrue while the encounter is an admission, and nights count from the encounter's start date. For a patient admitted from ED, confirm this is the admission time rather than the ED arrival. Acceptance testing on the epic deployment suggested a backdated admission from ED can bill nights to the ED bed; that hasn't been verified, and the night count depends on it.
- **Specs.** "Inpatient bed fee" in `specs/invoicing/encounter-fees.md` and the bed fee section of `specs/invoicing/configuration-guide.md`.
