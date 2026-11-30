# Select a price list by insurance plan, per invoice section

## What changes in the code

All references are on `epic-palau-invoicing`. The branch has moved since they were mapped, so re-check the line numbers before building.

- The resolver. `InvoicePriceList.getIdForPatientEncounter(encounterId)` is the only resolver and is keyed on the encounter (`packages/database/src/models/Invoice/InvoicePriceList.ts:71`). It needs the plans attached to the section as an input, and `invoicePriceListMatching.ts` needs the new rule.
- The items query. Every caller resolves one list per invoice, and `InvoiceItem.getListReferenceAssociations` joins price list items on that single id (`InvoiceItem.ts:153`, `:215`). Each item needs to join to its own section's list. Callers: `Invoice.resolvePricingAssociations` (`Invoice.ts:203`), `InvoiceItem.getPricingAssociations` (`InvoiceItem.ts:147`), and the facility routes for the encounter invoice read (`encounter.js:832`), invoice items (`invoiceItems.js:18`), invoice update (`invoices.js:404`), finalise (`invoices.js:489`), patient payments (`patientPayment.js:39`) and the patient invoice list (`patientInvoice.js:12`).
- Automatically added items. `addItemToInvoice` and `addEncounterFee` check for hidden products against the encounter's list (`Invoice.ts:323`, `:518`). They would check the list for the section the item lands in.
- The add-item form. The price lookup `GET invoices/price-list-item` takes an encounter and a product, with no section (`invoices.js:28`), and the product search takes one `priceListId` for the whole form (`suggestions.js:828`, `InvoiceForm.jsx:312`). Both need the section.
- The price list name. `GET encounter/:id/invoice` returns a single `priceList`, shown on the invoicing pane (`EncounterInvoicingPane.jsx:332`) and the printout (`InvoiceDetails.jsx:82`).
- The importer. The rules schema allows only `facilityId`, `patientType` and `patientAge` (`packages/central-server/app/admin/importSchemas/baseSchemas.js:473`).
- Finalisation. The saved `priceFinal` and `isFixedPriceFinal` keep their shape, but each item's price comes from its own section's list.
- No migration is expected, and mobile isn't affected (it doesn't sync price lists or plans).
- Specs to update: `specs/invoicing/encounter-type-sections.md`, the pricing section of `specs/invoicing/configuration-guide.md`, and `specs/invoicing/overview.md`.
