---
id: SDPUB
---

# Publishing Seedling definitions

Applies to how a Tamanu release publishes its [Seedling definitions](overview.md) to Canopy, and how a definition is run from the repository for development and testing.

## Borrowed terms

- [Canopy](https://github.com/beyondessential/seedling/blob/main/.workhorse/specs/overview.md#canopy): the fleet service that holds each Tamanu release and its artefacts, and that Seedling hosts report to.

## Artefacts

- Every release publishes its definitions to Canopy as artefacts of the release's version, alongside the release's other artefacts: the central definition as `seedling-central` and the facility definition as `seedling-facility`, each for the `linux-any` platform.
- A published definition is its bundle as the Seedling CLI packs it, with the files it includes from elsewhere in the repository assembled into it.
- The release's other artefacts and its definitions are stored in the same place, and the definitions are also attached to the release on GitHub.
- A release whose definitions fail to publish fails, rather than publishing a version with no definition beside it.
- Only a release publishes definitions. Any other build's definitions are run [from the repository](#from-the-repository).

## Published version

- A published definition carries, in its bundle's metadata, the image tag of the release it was published with and the Tamanu version that release carries.
- That tag is what the definition's [version parameter](upgrades.md#version-parameter) defaults to.

## From the repository

- A definition can be run straight from its folder in the Tamanu repository (`seedling/central` or `seedling/facility`), at any branch, tag or commit, through the Seedling CLI's GitHub source.
- A definition run from the repository carries no release.
