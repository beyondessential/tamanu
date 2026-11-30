# Investigate and improve how price lists are chosen

Investigation notes and options. Nothing is decided or built yet.

Code was read on `origin/epic-palau-invoicing` at `77ce5597c9`. This card's branch is cut from main, which does not carry the epic's invoicing work, so the build has to sit on the epic.

## What the investigation found

Beyond the problems listed on the card:

- **Overlapping lists are the normal case.** The fee schedule card (X13) describes the lists in use as per-facility lists by age band and residency (for example 0-12, Non-Resident, Resident, Senior). A resident aged 70 matches both Resident and Senior. Evaluation order is what decides, so the "multiple price lists match" warning (`InvoicePriceList.ts:124`) fires in ordinary use. This was inferred from X13's description, not from the deployment's reference data.
- **The facility exclusion predates evaluation order.** The exclusion was added in December 2025 (SAV-1023), when it was the only way for a facility's own lists to beat a general one. Evaluation order arrived in June 2026 (TAM-6825) and now does the same job. The one thing the exclusion still does on its own: a facility named by any list is opted out of the general list entirely, so a patient there who matches none of the facility's lists gets no list at all.
- **X13 is building on the same code.** Its spec states the exclusion as product behaviour, its grid has an "All other facilities" group that depends on it, and its plan changes `facilityId` to accept an array. #A21 adds `insurancePlanId` and resolves per section. Three cards touch the resolver and the rules shape before go-live.
- **A blank price already means something.** X13's fee schedule spec says a blank cell means the product is still added and the cashier enters the price. In the code, a manually added item with no list price shows a price input (`InvoiceItem.jsx:177`), and an automatically added one shows $0 until someone edits it. Any fallback that triggers on a blank changes what a blank means.
- **The Manage tab looks worse than a silent typo.** Create and update pass the form's text straight to the JSONB column (`referenceDataManage.js:64`, `:110`). The importer's loader carries a comment describing what that does: the rules are stored as a string, the matcher reads no rules from it, and the list matches every encounter (`invoicePriceListLoader.js:1`). Read from the code, not run.
- **Smaller defects in the matcher** (`invoicePriceListMatching.ts`):
  - An exact age of 0 is treated as no age rule (`:23`).
  - Age is the patient's age today, not at the encounter (`:36`).
  - An encounter with no facility matches every facility rule (`:62`).
  - Ties fall to creation date and then code (`InvoicePriceList.ts:99`).
- **No list matched** means the whole invoice is unpriced and the add-item price lookup returns a 404 (`invoices.js:43`).

## The decisions

Three decisions, largely independent of each other.

### 1. How a list states what it matches

| Option | What it is | For | Against |
| --- | --- | --- | --- |
| 1a. Keep the JSON, define it | One shared definition of the rules (keys, types, how each matches), used by the importer, the Manage tab and the admin interface. Referenced records are checked. | No migration. Smallest change under A21 and X13, which both extend the JSON. | Rules are still hand-typed JSON in a spreadsheet cell, which is likely a large part of the configuration back and forth. |
| 1b. Typed fields on the list | Facilities, patient type, insurance plan, minimum and maximum age become columns. | Plain spreadsheet columns. The database enforces the references. The Manage tab builds its form from model columns, so pickers come nearly free. Insurance plans already restrict by facility this way (`availableFacilities`). | Migration of existing rules, dbt models, importer and exporter changes, and the live deployment's spreadsheet changes shape. Lands underneath A21 and X13. |
| 1c. Separate ordered rules table | Rules become rows that point at a list. | One list can be reached by several rules. Order is the row order. | New model, sync, import tab and Manage type. X13's grid assumes one rule per list. No known configuration needs it. |

### 2. Which list wins when several match

| Option | What it is | For | Against |
| --- | --- | --- | --- |
| 2a. Evaluation order only | Order is required and unique among current lists. First match wins. No facility exclusion; the general list is simply last. The warning goes. | One rule to explain. A list's behaviour no longer depends on what other lists say. | Removes behaviour X13 has specified. Changes the result for a patient at a facility with its own lists who matches none of them (no list today, the general list after). Needs a check of the live deployment's orders before it ships. |
| 2b. Most specific wins | What the configuration guide claims today. | Matches the guide. | With four inputs it is not obvious whether a plan beats an age band, so an order is still needed. |
| 2c. Overlap is an error | Import rejects lists that can both match. | Unambiguous. | Overlap is normal, so every list would have to spell out its exclusions. |
| 2d. Leave it and document it | Spec the current behaviour, exclusion included. | Cheapest. No change for X13. | The cross-list dependence stays. |

### 3. A product the winning list does not price

| Option | What it is | For | Against |
| --- | --- | --- | --- |
| 3a. Fall through the matching lists | The next matching list in evaluation order prices it. | No new configuration. An NHI patient's uncovered products come from the list they would be on without NHI (senior, non-resident, standard). | Cannot express "always fall back to standard". Changes what a blank means on every list that is not last. |
| 3b. A named base list | Each list can name one list to take missing prices from. | Explicit, and easy to show in the fee schedule grid. | One fixed base, so an NHI senior falls to standard prices unless there is an NHI list per patient group, each repeating the NHI prices. New column, importer check for cycles. |
| 3c. Copy prices down at import | The importer fills the blanks. | No runtime change. | Copies go stale when a base price is edited on the fee schedule page. |
| 3d. No fallback | Report unpriced products at import instead. | No behaviour change. | Every list still prices every product. |

Under 3a or 3b:

- A blank means "not priced here, keep looking". The cashier is asked for a price only when nothing in line prices the product.
- "Not charged" (`hidden`) stops the search, so the product is not charged.
- The charging type comes from the row that supplied the price.
- Finalisation is unchanged: the price is already saved onto the item.
- The items query, both hidden checks, the add-item price lookup and the product search all read one list id today and would each need the same "first priced row" rule. A21 changes the same five places.

## Needed whichever options are chosen

- A spec for price list selection, and the configuration guide corrected to match.
- One rules definition that the importer uses and the admin interface can reuse, with the referenced facility, patient type and plan checked.
- The matcher defects above.

The Manage tab storing rules as text sits with the admin interface ticket, not this card. It is worth passing on before that work is designed.

## Assessment

- **Decision 2 is clear: 2a.** Subject to agreeing the exclusion's removal with Megan and checking the live deployment's evaluation orders.
- **Decision 1 is a judgement call between 1a and 1b.** 1b fixes the hand-typed JSON, which 1a does not, and it is cheapest before a second deployment goes live. 1a is the lower-risk change under two in-flight cards and a February deadline. What decides it is whether the admin interface edits rules through the generic Manage tab or a purpose-built editor.
- **Decision 3 depends on a business rule.** For an NHI patient, do products NHI does not price come from the standard list, or from the list the patient would otherwise be on? The second points to 3a, the first to 3b.
- 1c, 2b, 2c and 3c are not worth pursuing.

## Open questions

Put to Tom on 1 December 2026. None is decided; each waits on someone else.

- **For Megan:** will the admin interface edit rules through the generic Manage tab or a purpose-built editor? This decides 1a or 1b.
- **For Megan:** can the facility exclusion go, given X13's "All other facilities" group and its spec line build on it? This decides 2a or 2d.
- **For Palau:** for an NHI patient, do products NHI does not price come from the standard list, or from the list the patient would otherwise be on? This decides 3a or 3b.
- The live deployment's actual lists, rules and evaluation orders, to confirm that 2a and a fallback do not change its prices.
- Sequencing against A21 and X13.
