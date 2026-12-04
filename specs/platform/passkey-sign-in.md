---
id: MFA
---

# Passkey sign-in

Applies to signing in with a passkey to the clinician front end and the admin panel, to the passkeys a user registers and manages, and to the multi-factor requirement a user or their role places on signing in.

## Passkeys

- A passkey is a sign-in credential held by an authenticator, such as a password manager like Bitwarden or the device's own Windows Hello or Touch ID. Tamanu holds only its public key.
- A user can hold several passkeys. Each shows its name, the date it was added and the date it was last used to sign in.
- A new passkey is named after the authenticator that created it, where the authenticator reports one, and the user can rename it.
- Signing in with a passkey requires the authenticator to verify the user, by PIN, biometric or unlocking the password manager, so a passkey sign-in is multi-factor on its own.
- Passkeys are offered only where the browser supports them, which needs the page served over HTTPS.

> [!NOTE]
> A passkey cannot be phished or reused on another site, and a copy of Tamanu's database gives an attacker nothing to crack, which makes it stronger than a password as well as faster to use.

## Passkey domain

- Every passkey belongs to a web domain, and the browser offers it only on addresses within that domain.
- The `auth.passkeys.domain` global setting names the domain passkeys are registered against: a parent domain of the addresses the admin panel and the facility front ends are served on, such as `presentation.demos.tamanu.app` for `facility-1.presentation.demos.tamanu.app`. A passkey registered on any of those addresses then works on all of them.
- When the setting is unset, a passkey belongs to the address it was registered on and works only there.

## Signing in with a passkey

- The sign-in screen offers Sign in with passkey alongside the email and password form.
- Sign in with passkey asks the browser for one of the user's Tamanu passkeys. The user chooses one and verifies with their authenticator, without typing their email.
- The email field also offers the user's passkeys among the browser's autofill suggestions, and choosing one signs in the same way.
- A passkey sign-in continues as a password sign-in does, including facility selection in the clinician front end.
- A passkey Tamanu does not hold, because it was removed or registered against another domain, is refused with a message to sign in another way.
- A deactivated user cannot sign in with a passkey.
- Cancelling the browser's passkey prompt returns the user to the sign-in screen with nothing reported.

### At a facility

- A facility server checks a passkey itself, against the passkeys it holds from sync, so passkey sign-in to the clinician front end works while central is unreachable.
- A passkey added or removed reaches every facility server at its next sync.

> [!NOTE]
> Facilities hold only public keys, which are safe to copy, so syncing them adds no risk. A passkey removed on central stays usable at a facility until that facility next syncs, as a changed password does.

## Requiring multi-factor sign-in

- Multi-factor sign-in is required for a user who has turned on Require a passkey to sign in, and for every user whose role requires it.
- A user who must use multi-factor sign-in cannot sign in with their password alone.
- When such a user enters a correct password and holds a passkey, they are told to sign in with their passkey instead.
- When such a user enters a correct password and holds no passkey, they are taken through adding one before reaching Tamanu, and are signed in once it is added. Cancelling returns them to the sign-in screen.
- When the browser cannot create a passkey, that user is refused and told to contact their system administrator.
- An incorrect password is reported as invalid credentials whatever the user's requirement, so the requirement is revealed only to someone who knows the password.
- Sessions already open when the requirement starts to apply carry on until they end.
- Sign-in to the mobile app is by email and password, as [mobile sign-in](mobile-sign-in.md) describes, whatever the user's requirement.

### Roles that require it

- Each role has a Requires multi-factor sign-in attribute, off by default.
- The attribute is set by the Role sheet of the reference data import, and by a toggle for each role in the admin panel's Permissions view.
- The toggle in the Permissions view needs the same permission as changing the role's permissions there.

## The Passkeys page

- The user menu in the sidebar of the clinician front end and of the admin panel opens the Passkeys page, which lists the signed-in user's own passkeys.
- Add passkey registers a new passkey through the browser, and is offered only when the browser reports it can create one.
- Each passkey can be renamed or removed. Removing one asks for confirmation.
- The last passkey cannot be removed while multi-factor sign-in is required for the user.
- The page holds the Require a passkey to sign in switch.
- Turning the switch on when the user holds no passkey takes them through adding one first, and the switch stays off if they cancel.
- Turning the switch off asks the user to confirm with one of their passkeys.
- When the user's role requires multi-factor sign-in, the switch shows as on and cannot be changed, and says their role requires it.

> [!NOTE]
> Confirming with a passkey to turn the switch off stops anyone at an unattended signed-in session from turning off the requirement.

## Offer to add a passkey

- After a password sign-in, a user who holds no passkey is offered to add one, when the browser reports it can create one.
- The offer has Add passkey, Not now and Don't ask again. Not now offers again at the next password sign-in, and Don't ask again stops the offer in that browser.
- Adding a passkey from the offer leaves the user's multi-factor requirement as it was.

## Recovering from a lost passkey

- An administrator can remove a user's passkeys from their [user profile](../administration/user-profiles.md#passkeys).
- A user who must use multi-factor sign-in and whose passkeys have all been removed signs in with their password and is taken through adding a new passkey, as for any such user holding none.
