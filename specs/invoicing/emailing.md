---
id: INVEML
---

# Emailing invoices

Applies to emailing an invoice to a patient, from the encounter's invoicing tab or the patient's invoices table, and to the email the patient receives.

## Where an invoice is emailed from

- An invoice can be emailed whenever it can be [printed](printing.md), which is at every status: in progress, finalised and cancelled.
- On the encounter's invoicing tab, **Email invoice** is in the invoice's actions menu, directly after **Print invoice** where that is shown.
- The invoice's actions menu is shown at every status, since **Email invoice** is always in it.
- On the patient's invoices table, each invoice row has an actions menu holding **Email invoice**.
- Opening a row's actions menu, or choosing an item from it, does not open the invoice. Clicking elsewhere on the row opens the invoice on its encounter.
- Emailing an invoice is available to anyone who can view it.

## Email invoice modal

- **Email invoice** opens a modal titled Email invoice, with the prompt "Enter the email address you would like the invoice sent to."
- The modal has two fields, **Patient email** and **Confirm patient email**, and both are required.
- **Patient email** is prefilled with the email address on the patient's record and stays editable. When the patient has no email address on record, it starts empty.
- **Confirm patient email** always starts empty.
- An address entered in the modal is used for this email only and is not saved to the patient's record.
- The modal's actions are **Cancel**, which closes it without sending, and **Send**.

### Validation

- Errors appear once **Send** has been clicked, and from then on update as the user types.
- An empty field shows "*Required".
- A **Patient email** that is not a valid email address shows "Must be a valid email address".
- A **Confirm patient email** that differs from **Patient email** shows "Emails must match".
- A field in error is outlined in red, with its message beneath it.
- **Send** does nothing further while any field is in error.

### Sending

- **Send** is disabled while the request is being made, so an invoice cannot be sent twice by clicking it again.
- Once the request is accepted, the modal closes and a success notification reads "Invoice sent to" followed by the address it was sent to.
- The email is queued and delivered shortly afterwards, in the same way as the other emails Tamanu sends to patients.

## The email

- The email goes to the address confirmed in the modal.
- The invoice is attached as a PDF in the [print layout](printing.md#print-layout-setting) of the facility it is emailed from, A4 or receipt, so the attachment matches what that facility prints.
- The attached invoice shows the invoice as it stands when **Send** is clicked.
- The email's subject and body are set in the global settings **Templates → Invoice email** (`templates.invoiceEmail.subject` and `templates.invoiceEmail.body`).
- The subject defaults to "Invoice $invoiceNumber$ from $facilityName$: $admissionDate$".
- The body defaults to "Hi $firstName$ $lastName$," then a blank line, "Your invoice for services provided $encounterPeriod$ is attached.", a blank line, and "Do not respond to this email."

### Template placeholders

- The subject and body fill in these placeholders, each written between dollar signs, wherever they appear:

| Placeholder | Fills in |
| --- | --- |
| `$firstName$` | The patient's first name |
| `$lastName$` | The patient's last name |
| `$invoiceNumber$` | The invoice number, as shown on the printed invoice |
| `$facilityName$` | The name of the facility the invoice is emailed from |
| `$admissionDate$` | The date the invoice's encounter started |
| `$encounterPeriod$` | The encounter's start date to its end date, such as "02/12/2026 to 04/12/2026" |

- When the encounter has not ended, `$encounterPeriod$` runs from its start date to the date the email is sent.
- When the encounter period starts and ends on the same day, `$encounterPeriod$` is that single date.
- Dates are shown as day, month and year, such as 02/12/2026.

> [!NOTE]
> The attachment follows the facility's print layout rather than always being A4, so a patient receives the same invoice by email as they would on paper from that facility.
