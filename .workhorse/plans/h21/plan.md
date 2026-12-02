# Email an invoice to a patient

## Decisions

- Email invoice is offered wherever the invoice can be printed, which is every status: in the encounter invoice's overflow menu, and in a new per-row overflow menu on the patient invoices table. For finalised and cancelled invoices the overflow menu currently shows only when other actions are available. Email invoice makes it always show.
- The modal follows the International Patient Summary email modal (`IPSQRCodeModal` and `IPSQRCodeForm`): Patient email is prefilled from the patient record, Confirm patient email starts empty, and both are required and must match. There is no date of birth block.
- With no email on file, both fields start empty. A typed address is not saved back to the patient record.
- On the patient invoices table, clicking the row's overflow button opens its menu and does not trigger the row's navigation to the encounter.
- The modal validates like the IPS form: errors appear once Send is clicked, then update as the user types. A mismatched confirmation shows "Emails must match" and an empty field shows "*Required", reusing the existing validation strings.
- A successful send closes the modal and shows a success toast, "Invoice sent to {email}", through the standard success notification.
