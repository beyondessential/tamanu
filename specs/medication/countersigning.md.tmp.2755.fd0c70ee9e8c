---
id: CSIGN
---

# Countersigning medication administration

Applies to drugs that need a second user to countersign each dose recorded as given on the medication administration record (MAR), how a drug is set to need it, who may countersign, and where the counter-signer is shown.

## Configuring a drug

- Each drug either requires countersigning or does not, and a drug requires none unless it is set to.
- The setting is per drug and applies at every facility.
- It is set on the Drug reference data, either through the import spreadsheet or on the drug's record in the admin panel's reference data management.
- The Drug tab of the import spreadsheet holds it in the `countersignRequired` column, as `true` or `false`, and a blank cell, including one holding only spaces, means countersigning is not required.
- The importer rejects a Drug row whose `countersignRequired` holds any other value.
- A Drug tab without the `countersignRequired` column leaves each drug's setting as it is, so re-importing a sheet from before the column existed keeps it.
- Exporting drugs includes the `countersignRequired` column.
- A change to the setting applies to doses recorded after it. Doses already recorded keep the counter-signer they were recorded with, or the lack of one.

## When a countersign is needed

- Recording a dose of a drug that requires countersigning as Given needs a countersign, from each of:
  - the Given option on a MAR dose cell
  - changing the status to Given on the Administration record
  - adding an additional dose on the Administration record
- Recording a dose as Not given, marking a record as a medication error, editing a recorded dose and removing an additional dose need no countersign.
- Confirming the form opens the Countersign medication administration dialog, after any dose mismatch warning the form shows, and nothing is saved until the countersign is confirmed.
- Cancel closes the dialog and returns to the form with its entries as they were left.
- Additional doses confirmed together are countersigned once, and each records that counter-signer.

## The countersign dialog

- The dialog explains that the medication requires countersigning and that the counter-signer enters their Tamanu login credentials to record it as given.
- It has a required Counter-signer field, followed by what the chosen counter-signer's sign-in asks for.
- The Counter-signer list offers the users with [facility access](../administration/user-profiles.md#facility-access) to the current facility, leaving out deactivated users, the logged-in user, and the user recorded as Given by on any dose being countersigned.
- A user who may not countersign the drug is shown greyed out and cannot be chosen, and hovering over them shows "User does not have permission to countersign".
- A user may countersign when their role can create medication administrations, and, for a sensitive drug, can also view sensitive medications.

### Verifying the counter-signer

- The counter-signer confirms who they are through the same sign-in their account requires to log in to Tamanu, with the same checks, entering it themselves at the workstation where they witness the dose.
- For a counter-signer who signs in with a password, the dialog shows a required Counter-signer password field.
- A counter-signer whose sign-in asks for something else, such as a passkey, confirms that way instead, and countersigning needs no change of its own when a sign-in method is added.
- A failed verification shows the same message sign-in shows for it above the fields, such as invalid credentials with the attempts left before lockout for a wrong password, keeps the dialog open with the counter-signer still chosen, and can be retried.
- A failed countersign attempt counts as a failed sign-in attempt for the counter-signer, towards the same lockout.
- A counter-signer who is locked out of signing in cannot countersign until the lockout ends, and is shown the message sign-in shows them.
- The browser does not offer to save the counter-signer's password, or fill the field from the logged-in user's saved passwords.
- The password is cleared when the dialog closes, whether by Cancel or by confirming.
- Countersigning does not sign the counter-signer in, and the logged-in user's session carries on unchanged.
- Confirming with a successful verification saves the doses as Given, each recording the counter-signer.
- The counter-signer's verification and permission are checked again when the doses are saved, so a dose is never recorded with a counter-signer who could not countersign it.

> [!NOTE]
> The counter-signer is present to witness the dose, so they verify at the same workstation rather than finding the patient and dose on their own. Verifying through their sign-in means a stronger sign-in, such as a passkey, protects countersigning as soon as it protects login, and that the dialog cannot be used to keep guessing a colleague's password.

## Showing the counter-signer

- On the Administration record, a countersigned dose shows Counter-signed by beneath Given by.
- A dose recorded without a countersign shows no Counter-signed by field.
- A dose's counter-signer cannot be changed, and the form for editing a recorded dose does not show it.
- Editing a countersigned dose needs no new countersign, and refuses a Given by that is the dose's counter-signer.
- The Administration record's change log shows the counter-signer of each countersigned dose.
