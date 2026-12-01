---
id: SDDEF
---

# Seedling definitions

Applies to the Seedling definitions that run a Tamanu central server and a Tamanu facility server on a Seedling host: what they run, the parameters they take, and how a server is brought up under them.

## Borrowed terms

- [Definition bundle](https://github.com/beyondessential/seedling/blob/main/.workhorse/specs/overview.md#definition-bundle): the set of files that defines a Seedling app, and that Seedling installs and runs.
- [Parameter](https://github.com/beyondessential/seedling/blob/main/.workhorse/specs/language/parameter.md): a named value an operator sets on an installed app, which its definition reads.
- [Action](https://github.com/beyondessential/seedling/blob/main/.workhorse/specs/overview.md#action): a named operation a definition offers, which an operator invokes.
- [Shell](https://github.com/beyondessential/seedling/blob/main/.workhorse/specs/interface/shells.md): an interactive session a definition offers, which an operator opens on an installed app.
- [Gate](https://github.com/beyondessential/seedling/blob/main/.workhorse/specs/language/gate.md): a named step a definition declares, which Seedling runs whenever the value it is keyed on changes, retries until it succeeds, and holds back the parts ordered after it until then.
- [Ingress](https://github.com/beyondessential/seedling/blob/main/.workhorse/specs/language/ingress.md): the entry point by which Seedling carries traffic for a hostname to an app, terminating TLS where it is declared to.
- [Volume](https://github.com/beyondessential/seedling/blob/main/.workhorse/specs/overview.md#volume): storage an app declares for itself, which Seedling keeps across restarts and upgrades of the app.
- [Site volume](https://github.com/beyondessential/seedling/blob/main/.workhorse/specs/overview.md#site-volume): storage on the Seedling host that an operator manages and names to an app.

## Definitions

- Tamanu has two Seedling definitions, one for a central server and one for a facility server, each its own definition bundle.
- Both definitions live in the Tamanu repository, in the folders `seedling/central` and `seedling/facility`, and change in the same commit as the Tamanu code they describe.
- Each release [publishes its definitions](publishing.md) to Canopy, and [changing a definition's version upgrades the server](upgrades.md).
- The definitions run on Seedling's Linux platform.

## What a definition runs

- A central definition runs the database, the API, the background tasks, the FHIR workers and the web app, and the patient portal when its URL is set.
- A facility definition runs the database, the API, sync, the background tasks, the FHIR worker and the web app.
- Each of the server's parts runs from the image of the version the definition is set to, except the web app and patient portal when a [frontend version](upgrades.md#frontend-version) is set.
- The definition sets the parts' trusted proxies to Seedling's proxy.
- The definition sets every environment variable that is a property of how it runs the server, so the operator never sets them: the database connection, ports, the disk-space path, the trusted-proxy lists, console logging, which is on, and migrations at startup, which are off.

## Database

- A definition runs its server's PostgreSQL database itself, with the database's data on a volume the definition declares.
- Each definition names the PostgreSQL version its database runs, and every definition in a Tamanu minor version names the same PostgreSQL major. Moving to another PostgreSQL version is [part of an upgrade](upgrades.md#postgresql).
- Only the server's own parts connect to the database, with a password derived from the app's seed, which no operator sets.
- A definition offers a **psql** shell, connected to the database as the server connects to it.
- The server depends on nothing outside its definition.

> [!NOTE]
> Holding the database on one of the app's own volumes puts it within Seedling's own backups and snapshots, so the definition offers no backups of its own.

## Parameters

- Both definitions take the server's crypto key and its authentication secrets as secret parameters.
- An operator installing a new server can generate the crypto key, or enter an existing deployment's.
- The authentication secrets are optional. An operator can enter an existing deployment's, and the definition generates any left unset.
- A generated authentication secret stays the same until the server is installed afresh, such as on another host, or its app's [seed is rotated](https://github.com/beyondessential/seedling/blob/main/.workhorse/specs/runtime/secrets.md#app-seed-rotation).
- Both definitions take the server's canonical URL, which is required, and the server's primary timezone, which defaults to UTC.
- The definition sets the server's canonical host name from its canonical URL.
- Central also takes an optional patient portal URL. Setting it runs the patient portal, served at that URL.

### Canonical URLs

- The canonical URL and the patient portal URL each name an origin: an `http` or `https` scheme, a hostname, and optionally a port.
- A URL with any other scheme, or with credentials, a path, a query or a fragment, is refused, with a reason saying which.
- A URL whose host is an IP address is refused, since an ingress is declared on a hostname.

### Changing a parameter

- Changing the crypto key, authentication secrets, canonical URL or primary timezone of an installed server restarts the parts that use it, with the new value.
- Setting the patient portal URL on an installed central server starts the patient portal and its ingress. Unsetting it stops them.
- Changing the primary timezone leaves the datetimes already stored as they are, read in the new timezone.
- A facility server's primary timezone matches its central server's.

## Ingress

- A definition declares an ingress for its canonical URL, and on central for its patient portal URL when set.
- An ingress listens on the port its URL names, or on the scheme's default port when it names none.
- An `https` URL gets an ingress that terminates TLS for its hostname, and plain HTTP to that hostname on port 80 is redirected to it.
- An `http` URL gets a plain ingress, with no TLS.
- The canonical URL's ingress carries the API's paths (`/api` and `/v1`) to the API, and every other path to the web app.
- The patient portal's ingress carries its API paths to the API, and every other path to the patient portal.
- A definition's **certificates** gate obtains the certificate of each `https` ingress when the server is installed and whenever one of its URLs changes, ahead of the first request.
- The server starts without waiting for its certificates. A certificate that cannot be obtained leaves the server with a fault naming its hostname, and is retried.

## Configuration

- A server under a Seedling definition takes its configuration from settings and environment variables only, as [configuration sources](../../administration/settings/overview.md#configuration-sources) describe, and runs without a configuration file.

## Readiness check

- A definition's **readiness** [gate](#borrowed-terms) checks that the database accepts the server's connection and that the crypto key decrypts any secrets the database already holds.
- No part of the server starts until the readiness check passes.
- A failed check leaves the server with a fault naming which check failed, and is retried until it passes.
- Changing the crypto key runs the readiness check again. The parts go on running with the previous key until it passes, then restart with the new one.
- The readiness check also runs periodically while the server runs. A failed check leaves the parts already running as they are, with the same fault, and a part that is not running waits for the check to pass before it starts.

> [!NOTE]
> A part restarting while the database is down, such as while the host is starting up, waits for the database rather than failing against it, and the fault says why the server is down.

## First run

- Installing a server creates its database, runs its readiness check, migrates the database to the definition's version, and starts the server.
- A central definition offers a **Provision** action, which provisions a newly installed central server from a provisioning file, and the files it refers to, on a site volume the operator names.
- Provision refuses a server that already holds the provisioning file's administrator users, and leaves it unchanged.
- A newly installed facility server is connected to its central server through its [setup wizard](../facility-setup.md#setup-wizard), which also sets the facilities it serves.
- The setup wizard is reachable only from the private networks it allows, because the trusted proxies pass the client's own address through to the server.
