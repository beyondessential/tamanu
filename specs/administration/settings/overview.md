---
id: SETTINGS
---

# Settings

Applies to settings: the named runtime-configuration values stored in the database, scoped to where they apply, and edited by administrators in the admin panel.

## Scopes and resolution

- Settings are declared at three scopes: global (applies to every server), central (the central server), and facility (a facility server).
- A value that no administrator has set resolves to a default declared in the settings schema.
- A server resolves a setting through a cascade in descending priority. The central server takes its central value, then the global value, then the schema default. A facility server takes its facility value, then the global value, then the schema default.
- The global value therefore acts as the default for every server, and a central or facility value overrides it for that server.
- A setting subtree may be declared at both the global scope and a more specific scope. Resolution deep-merges the scopes, so a facility can override individual keys while inheriting the rest of the subtree from global, and the central server sees only the global values.

## Editing and when changes take effect

- Administrators edit settings in the admin panel, which validates a value against its schema and rejects an invalid one before it is saved.
- A saved change applies to subsequent reads without a server restart.
- A setting marked as requiring a restart is instead read once when the process starts, and a change to it takes effect only after the server restarts.
- Resetting a setting removes its stored value at that scope; it then resolves to the inherited or default value, and that reversion applies live like any other change.

## Permissions

- Reading and changing settings require the `Setting` permission.
- A high-risk setting can be changed only by an administrator with full (manage-all) permission, and the editor flags it as high-risk.

## Exposure to clients

- A setting is sent to the web application or the patient portal only when its schema marks it as exposed to that client.
- [Secret settings](secret-encryption.md) and settings meant only for the server are never sent to any client.

## Configuration sources

- A server takes all of its configuration from settings and environment variables, and runs without a configuration file.
- An operator tunes runtime behaviour through settings; everything else is an environment variable.
- The values held as environment variables are those needed before settings can be read (the database connection, cryptographic key material, console logging, and whether migrations run at startup), those that are a property of the environment the process runs in (the primary timezone `TZ`, the trusted-proxy list `PROXY_TRUSTED` defaulting to loopback, the free-disk-space path `DISK_PATH` defaulting to `/tmp`, network ports, the facility identity for a deployment that declares it rather than using the [setup wizard](../../platform/facility-setup.md#setup-wizard), and the canonical host name), and those that are a secret held outside the database (the authentication secrets).

- The central server refuses to start unless both of its authentication secrets, the one for access tokens and the one for refresh tokens, are set, each at least 16 characters long and not made up of a few repeated characters.

> [!NOTE]
> None of the values held as environment variables can be a runtime, database-backed setting, which is what divides the two sources.
>
> Every central server process signs and verifies tokens with the same authentication secrets, and no default value can be both shared between processes and unknown outside the deployment, so a missing secret is treated as a deployment error rather than filled in. The repetition check is a guard against placeholder values, not a measure of strength: it cannot tell a guessable phrase from a random one.
