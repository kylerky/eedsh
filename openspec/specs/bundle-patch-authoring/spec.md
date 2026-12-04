# bundle-patch-authoring Specification

## Purpose

Lets a plugin author declare one bundle's Cordis Loader patch in TypeScript at build time and emit the `cordis.patch.yml` the published plugin ships, with every failure reported as data rather than as an exception.

## Requirements

### Requirement: Authoring is synchronous and independent of a DSH installation

The package SHALL expose a synchronous definition API that builds one ordered Loader patch list from `insert`, `override`, `disable`, `enable`, and `raw` operations, with `group` for a group entry and `js` for a `!!js` expression. Defining a patch SHALL NOT require a running DSH, a profile, a DSH installation, network access, or the eedsh capability bridge. The definition SHALL normalize to plain JSON-compatible data.

#### Scenario: Define rows, a group, and an expression without DSH

- **WHEN** a caller defines inserted rows, a group with ordered children, a targeted override, and a `js` expression outside eedsh and without a DSH installation
- **THEN** the definition completes synchronously and exposes the patch list and the expression as plain data

#### Scenario: Profile-only concepts are unavailable

- **WHEN** a caller uses the public package to author a bundle patch
- **THEN** the API does not expose profile selection, the generated-layer marker, package or source declarations, bundle queries, or preset selection

### Requirement: Failures are reported as tagged results

Every public operation that can fail SHALL return a tagged result discriminated by `_tag`, carrying `value` for a success and `failure` for a failure. The failure type SHALL be one closed union exported by the package, so a caller can switch exhaustively. No public function SHALL throw, reject, or require a caller to catch. The package SHALL NOT use `throw` in its own source, and platform exceptions SHALL be adapted at one internal boundary.

#### Scenario: Invalid data yields a tagged failure, not an exception

- **WHEN** a strict artifact operation receives patch data that is invalid
- **THEN** it returns a failure carrying located issues
- **AND** no exception escapes the call

#### Scenario: A file-operation failure carries the platform error

- **WHEN** writing the artifact fails
- **THEN** the operation returns a failure naming the path and the failed operation
- **AND** the platform error is available as the cause

#### Scenario: A success carries the emitted value

- **WHEN** emission succeeds
- **THEN** the result is a success carrying the YAML text

#### Scenario: Callers narrow exhaustively

- **WHEN** a caller inspects a result
- **THEN** the `_tag` discriminant distinguishes exactly the success and failure shapes
- **AND** the failure union is closed to the package's declared variants

### Requirement: Emission produces DSH-native YAML

The emitter SHALL serialize a patch definition as a top-level YAML array of Loader patch entries, preserve authored order, represent `js` expressions as DSH's `!!js` scalars, and emit groups with their `isolate` maps. The output SHALL contain no `$eedsh` expression nodes and SHALL be deterministic: repeated emission yields identical bytes, with no timestamp, absolute path, or generator version.

#### Scenario: Expressions and groups round-trip through the DSH dialect

- **WHEN** a definition contains a group with `isolate` and children whose `disabled` values are `js` expressions
- **THEN** the emitted YAML contains `!!js` scalars and the group and `isolate` structure
- **AND** parsing the emitted YAML with DSH's entry-list schema yields the original patch data

#### Scenario: Repeated emission is byte-identical

- **WHEN** the same definition is emitted twice
- **THEN** both outputs are byte-identical and end with one newline

#### Scenario: No eedsh node reaches the file

- **WHEN** a definition carries a `js` expression
- **THEN** the emitted YAML contains a `!!js` scalar
- **AND** it contains no `$eedsh` marker

### Requirement: Generated artifacts identify their source

A generated artifact SHALL begin with a short header identifying the file as generated and naming the TypeScript definition as the source of truth.

#### Scenario: A generated artifact names its source

- **WHEN** a definition is emitted as a committed artifact
- **THEN** the text starts with a generated-file header pointing at the TypeScript definition

### Requirement: Serialization does not validate structure

The package SHALL expose a serialization operation that converts expression nodes and emits YAML without structural validation, failing only on a malformed expression node or an unrepresentable value.

#### Scenario: The shared serializer changes no profile bytes

- **WHEN** the eedsh CLI serializes a plan layer whose raw entries would fail strict validation
- **THEN** serialization still emits the YAML
- **AND** the generated profile's bytes and the CLI's failure semantics are unchanged

#### Scenario: A malformed expression is located

- **WHEN** a definition carries a `$eedsh` node in a shape the emitter does not recognize
- **THEN** the failure names the node's path
- **AND** no artifact is written

### Requirement: Invalid patch data is rejected before writing

The plugin-facing artifact operations SHALL validate structure before producing bytes and SHALL return a failure carrying located issues. Diagnostics SHALL name the path and the reason. Validation SHALL NOT attempt composition or semantic validation that requires a bundle stack or a running DSH.

#### Scenario: A non-array insert is rejected

- **WHEN** an artifact operation receives an `insert` that is not an array
- **THEN** it returns a failure naming the `insert` path

#### Scenario: An inserted entry without a name or group marker is rejected

- **WHEN** an artifact operation receives an inserted entry with neither a `name` nor `group: true`
- **THEN** it returns a failure naming the entry's path
- **AND** no file is written

#### Scenario: A targeted patch without an id is rejected

- **WHEN** a patch targets an entry but carries no non-empty `id`
- **THEN** it returns a failure naming the patch path

#### Scenario: A non-string name is rejected

- **WHEN** an entry declares a `name` that is not a string
- **THEN** it returns a failure naming the `name` path

#### Scenario: An invalid group or disabled value is rejected

- **WHEN** a `group` or `disabled` value is not boolean, null, or an expression node
- **THEN** it returns a failure naming that field's path

#### Scenario: Non-JSON data is rejected

- **WHEN** patch data contains a non-plain object, a circular reference, a non-finite number, or an unsupported value type
- **THEN** it returns a failure naming the offending path

#### Scenario: Composition is not guessed

- **WHEN** a definition targets an id that no selected bundle provides
- **THEN** authoring and emission still succeed because target resolution belongs to DSH composition

### Requirement: Artifacts are written atomically and checked without modification

The write operation SHALL write exactly the emitted bytes to the target path through a same-directory temporary file renamed over the target, so a failed write leaves the previous content intact and removes the temporary file. The check operation SHALL compare the definition with the existing file without modifying it, succeed only when the file equals the emitted bytes, and report a mismatch naming the file and the first differing line. It SHALL distinguish a missing file from a stale one.

#### Scenario: Write then check succeeds

- **WHEN** a definition is written and then checked
- **THEN** the check succeeds and reports no drift

#### Scenario: A stale file fails the check

- **WHEN** the definition changes but the artifact is not regenerated
- **THEN** the check fails and names the file and the first differing line
- **AND** it does not modify the file

#### Scenario: A missing file is reported as missing

- **WHEN** the artifact does not exist
- **THEN** the check fails with a missing-artifact failure naming the path

#### Scenario: A failed write preserves the previous artifact

- **WHEN** the write fails after the temporary file exists
- **THEN** the previous target content is unchanged
- **AND** no temporary file remains
