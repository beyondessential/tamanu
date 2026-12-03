---
id: MSEC
---

# Mobile security check

Applies to the check the mobile app runs on the device it is installed on, the settings that accept a device failing part of it, and the Security check screen staff see when a device fails.

## When the check runs

- The check runs while a user is signed in and the app is in the foreground: on signing in, on reopening the app with a session still open, and each time the app returns to the foreground.
- The first check after the app starts holds the app on the Security check screen, with a loading message, until it finishes.
- Later checks run without interrupting staff unless they find a problem.

## Storage encryption

- Storage counts as encrypted when Android reports its [storage encryption status](#borrowed-terms) as active (`ENCRYPTION_STATUS_ACTIVE`) or active per user (`ENCRYPTION_STATUS_ACTIVE_PER_USER`).
- Every other status fails the check: unsupported, inactive, activating, and active with a default key (`ENCRYPTION_STATUS_ACTIVE_DEFAULT_KEY`). So does a status the app cannot read.
- A device whose storage fails the check is accepted when the `security.mobile.allowUnencryptedStorage` setting is on. It is off by default.

> [!NOTE]
> A default key is not protected by anything the user knows, so storage encrypted with one is treated the same as unencrypted storage.

## Screen lock

- A device passes when it has a [screen lock](#borrowed-terms) set with a PIN, pattern or password.
- A device fails when it has no such screen lock, or when the app cannot read whether one is set.
- A device without a screen lock is accepted when the `security.mobile.allowUnprotected` setting is on. It is on by default.

## Settings

- Both settings are set for the whole deployment and apply to every mobile device in it.
- A device checks against the values it last received from the central server. The server sends them at each online sign-in, when a facility is selected, and when staff retry the check from the Security check screen.
- Offline sign-in uses the values already on the device.

## The Security check screen

- While a device fails either check, the Security check screen is shown in place of every other screen in the app.
- The screen tells staff the device does not meet the system's security requirements and to contact their administrator.
- The screen lists each check the device fails: "Storage is not encrypted" and "No passcode is set".
- Retry security check is the only action the screen offers. It fetches the device's settings from the central server, then runs both checks again.
- When the settings cannot be fetched, as when the device is offline or not yet linked to a facility, Retry security check runs both checks against the settings the device already holds.
- Once the device passes both checks, the screen closes and the app is available again.

> [!NOTE]
> Staff cannot sign out or reach any other screen from here, so retrying is how a device held back by a setting an administrator has since changed picks up the change.

## Borrowed terms

- [Storage encryption status](https://developer.android.com/reference/android/app/admin/DevicePolicyManager#getStorageEncryptionStatus()): the encryption state of the device's storage as Android's device policy service reports it.
- [Screen lock](https://developer.android.com/reference/android/app/KeyguardManager#isDeviceSecure()): whether Android reports the device as secured with a PIN, pattern or password.
