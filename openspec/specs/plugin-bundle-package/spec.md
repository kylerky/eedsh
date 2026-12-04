# plugin-bundle-package Specification

## Purpose

Makes the build-time bundle-patch API available as a versioned, standalone npm package that plugin repositories can install without depending on the eedsh CLI, runtime, or private workspace packages.

## Requirements

### Requirement: The package is installable and self-contained

The package SHALL be published as `@eedsh/plugin-bundle`, as an ESM package with TypeScript declarations and a root export. It SHALL declare an `engines.node` range of at least `>=22.19`. Its published files SHALL include the built JavaScript, declarations, README, and license. It SHALL NOT be private.

#### Scenario: Packed contents are complete

- **WHEN** the package is packed
- **THEN** the tarball contains the built entry, declarations, README, and license
- **AND** the tarball does not contain tests, sources, or private eedsh packages

#### Scenario: A clean project installs and uses the package

- **WHEN** a project with no DSH or eedsh checkout installs the packed package
- **THEN** importing the package and its declarations typecheck
- **AND** defining and emitting a patch runs without a DSH installation

### Requirement: Public dependencies are isolated

The package's runtime dependencies SHALL be limited to `js-yaml`. It SHALL NOT depend on or import `effect`, any `@deepseek-ai/*` package, or any private `@eedsh/*` package at runtime or in its public declarations.

#### Scenario: The manifest names only allowed dependencies

- **WHEN** the packed package's manifest is inspected
- **THEN** `js-yaml` is the only runtime dependency
- **AND** no DSH, eedsh, or Effect dependency or peer dependency is declared

#### Scenario: Declarations resolve without private types

- **WHEN** a consumer typechecks against the package's declarations
- **THEN** every referenced type is declared by the package itself or by an allowed dependency

### Requirement: The package is not a runtime bundle

The package manifest SHALL NOT declare `dsh.bundle` or otherwise advertise itself as a DSH bundle. Installing it SHALL NOT cause a profile to select a bundle or load a Cordis plugin.

#### Scenario: A profile dependency adds no Loader row

- **WHEN** a profile declares the package as an ordinary dependency
- **THEN** no bundle patch is loaded and no row is added by the package

### Requirement: The package is publish-ready and independent of the eedsh CLI

The package SHALL be prepared for release under its own semantic version, beginning at `0.1.0`, with public publish access and a redistribution-compatible license. The emitted YAML SHALL NOT embed the package version, so upgrading the package SHALL NOT change output unless the definition or emission behavior changes. The repository owner SHALL perform the final npm publication.

#### Scenario: A patch release leaves an unchanged definition byte-identical

- **WHEN** a definition is emitted before and after a package patch release
- **THEN** the two outputs are byte-identical

#### Scenario: The release is handed off publish-ready

- **WHEN** release preparation completes
- **THEN** packing the package produces the declared files and a clean project installs the tarball, typechecks a consumer, and emits a patch
- **AND** the manifest identifies `@eedsh/plugin-bundle` `0.1.0` with public access
- **AND** the repository owner performs the final npm publication

#### Scenario: The declared Node range is exercised

- **WHEN** the repository's checks run on the lowest declared Node major version
- **THEN** the package builds, its tests pass, and the packed tarball imports in a clean project
