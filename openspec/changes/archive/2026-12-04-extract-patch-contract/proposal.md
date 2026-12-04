## Why

`@eedsh/plan` and `@eedsh/plugin-bundle` now implement the same patch and JSON validation twice. The plugin copy exists only because the published package cannot import the private, Effect-bound plan package: the JSON/cycle walker and the patch-shape rules were copied so external plugin builds keep a `js-yaml`-only dependency surface. Two copies of the same contract can drift, and the recent plugin-bundle change made that cost concrete. This change extracts the dependency-free core into one workspace package and has both consumers adopt it, while preserving the public package's dependency isolation and every existing diagnostic.

## What Changes

- Add a private, zero-dependency `@eedsh/patch-contract` package owning the shared validation core: `isPlainObject`, the expression-node predicates, the cycle-safe `jsonIssues` walker, and `patchIssues` with an option for whether `group`/`disabled` accept expression nodes.
- Adopt the contract in `@eedsh/plan`: re-export `isPlainObject`, replace the local walker with the contract's `jsonIssues`, and map `patchIssues` into the native `Schema.FilterIssue` with expression flags disabled. Plan validation behavior and messages stay identical.
- Adopt the contract in `@eedsh/plugin-bundle` as a `workspace:*` development dependency and bundle it into the package with tsdown. `validate.ts` becomes a thin adapter that enables expression flags; `yaml.ts` uses the shared plain-object and expression predicates. Runtime dependencies stay limited to `js-yaml`, and published declarations stay standalone.
- Add the root path mapping, Vitest aliases, lockfile entries, build ordering, and architecture rules for the new package.
- Enforce the boundary in `test/architecture.test.ts`: the contract is private, pure, and dependency-free; plan and plugin-bundle both import it; plugin-bundle may import only this private package and only as a bundled dev dependency; the built entry and declarations contain no contract import or reference.
- Add the contract's own test matrix and keep the plan and plugin suites as behavior pins. No validation message, located path, public type, emitted YAML byte, or valid-patch behavior changes.
- Sequence this change after `add-plugin-bundle-api`, whose package it refactors.

**Out of scope:**

- Adding Effect Schema (or any Effect dependency) to `@eedsh/plugin-bundle`, or changing its dependency-isolation contract.
- Sharing the package's tagged `Result`, atomic writer, authoring DSL, failure union, or YAML emitter with `@eedsh/plan` or the CLI.
- Publishing `@eedsh/patch-contract` or exposing it as a stable public API.
- Changing DSH's own entry-list schema, the plan/plugin validation rules, or any public failure type.
- The remaining verification and archive work of `add-plugin-bundle-api`.

## Capabilities

None. This is an internal refactor with no spec-level behavior change, so `.openspec.yaml` sets `skip_specs: true`. The plan and plugin package contracts, diagnostics, and dependency surfaces remain as they are.

### New Capabilities

None.

### Modified Capabilities

None.

## Impact

- **New package:** `packages/patch-contract` with `package.json`, `tsconfig.json`, `tsdown.config.ts`, `src`, and `test`.
- **`@eedsh/plan`:** `package.json` gains the workspace dependency; `src/plain-object.ts`, `src/json.ts`, and the patch refinement in `src/schema.ts` adopt the contract.
- **`@eedsh/plugin-bundle`:** `package.json` gains the workspace development dependency; `src/validate.ts` and `src/yaml.ts` adopt the contract; `tsdown.config.ts` bundles it. The published dependency surface stays `js-yaml` only.
- **Workspace:** root `tsconfig.json` path, both Vitest aliases, `pnpm-lock.yaml`, build ordering, and `test/architecture.test.ts`.
- **Behavior:** unchanged. Existing invalid-input messages and locations, valid plans, emitted patch bytes, the plugin package's public API, and the plugin tarball's dependency declarations remain identical.
