---
id: PROGRAMS
---

# Programs

Applies to programs, surveys, and form submissions.

## Selecting a form

- Select form, opened from a patient's programs, has a program field and a form field listing the forms in the chosen program. Changing or clearing the program clears the forms selected.
- While the patient portal is enabled for the deployment, any number of the program's forms can be selected. Otherwise the form field takes one form.
- Where several forms can be selected, the form field shows the form's name when one is selected and how many are selected when there are more, and clearing it removes every selection.
- A form held back by an earlier requirement in its workflow is listed but can't be selected, and hovering it says why.
- Begin survey opens the selected form for the user to fill in. It is available only when exactly one form is selected; with more, hovering it says only one form can be completed at a time.

> [!NOTE]
> Several forms are selected only to send them to the patient portal together. A user fills in one form at a time, so Begin survey takes a single form.

### Sending forms to the patient portal

- Send to patient portal is available once at least one form is selected, while the patient portal is enabled, to users permitted to send portal forms, for a patient who is not deceased.
- Sending asks for confirmation first, listing the forms being sent.
- One send asks the patient to fill in every selected form, and the patient gets one email for it however many forms it carries.
- A form the patient already has pending is not asked for again; the send reminds the patient of it instead. The confirmation says which selected forms are already pending, and when every one is, it offers to send a reminder.
- For a patient not registered for the portal, sending first confirms the email to register them with, then registers them and sends the forms to that email.
- Once sent, the form field clears and a message confirms the forms were sent.

## Calculated questions

- A calculated question or result works out its value from a calculation written in math.js expression syntax, reading other answers in the survey by their question code.
- A calculation is built from numbers, text and true/false values, question codes, the constants `pi` and `e`, brackets, and conditional expressions (`condition ? a : b`).
- The operators a calculation can use are `+`, `-`, `*`, `/`, `%` (or `mod`), `^`, `==`, `!=`, `<`, `<=`, `>`, `>=`, `and`, `or`, `xor` and `not`.
- The functions a calculation can call are `abs`, `sign`, `round`, `ceil`, `floor`, `fix`, `sqrt`, `cbrt`, `nthRoot`, `square`, `cube`, `exp`, `log`, `log10`, `log2`, `min`, `max`, `sum`, `prod`, `mean`, `median`, `hypot`, `gcd`, `lcm`, `compare`, `isNaN`, `isZero`, `isPositive`, `isNegative`, `isInteger` and `number`, and the function form of each operator above (`add`, `subtract`, `larger`, `and` and so on).
- A calculation that does not parse, uses anything outside this vocabulary, or reads a code that is not a question in the survey, has no value.
- Importing a survey rejects a calculation that does not parse or uses anything outside this vocabulary, naming the part it does not support.

## AI form builder previews

- Each form preview the AI form builder produces is checked against everything saving it into the selected program would check, without saving anything.
- Problems the check finds go back to the builder to correct, a limited number of times, and the builder's reply describes each correction it made.
- A preview that still has problems after that names them in the reply, so saving it never fails unannounced.
- A preview the check could not run on says so in the reply, keeping any corrections already made.

> [!NOTE]
> A problem such as a patient data question reading a field that does not exist would otherwise surface only as a save error, after the user has approved the preview. Correcting it first keeps the conversation the place where the form gets fixed.
