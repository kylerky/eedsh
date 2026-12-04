## Context

See `proposal.md` for motivation. The current state that shapes the approach:

- `@eedsh/plan` builds its validator from Effect Schema plus two hand-written seams: a root JSON/cycle refinement and a `Schema.makeFilter` patch check. `planJsonIssues` and `patchIssues` are therefore plain rule functions wrapped for Effect, not Effect Schema primitives.
- `@eedsh/plugin-bundle` is a published, Effect-free package. Its current capability requires `js-yaml` as the only runtime dependency and forbids private `@eedsh/*` references in public declarations. The architecture test currently rejects every `@eedsh/*` import and dependency, including dev dependencies.
- The plugin copy exists only because it cannot reach `@eedsh/plan`. It reproduces the 97-line JSON walker (48 non-empty lines are identical) and an adapted version of `patchIssues` with one intentional difference: plugin `group`/`disabled` fields accept `$eedsh` expression nodes, while plan fields accept only boolean or null.
- Both packages build with tsdown. pnpm builds workspace packages in dependency order. The root `tsconfig.json` maps `@eedsh/*` packages to sources, and both Vitest configs alias them so tests run before any package build. The test global setup builds every package before the suite.
- This change follows `add-plugin-bundle-api`, whose package it refactors. It cannot be applied before that change lands.

## Goals / Non-Goals

**Goals:**

- Put the JSON/cycle walker, expression-node predicates, plain-object guard, and patch field rules in one dependency-free implementation.
- Preserve byte-for-byte diagnostics (paths and messages) and every valid-input behavior of both consumers.
- Keep `@eedsh/plugin-bundle`'s public surface unchanged: `js-yaml` is the only runtime dependency, no private package appears in its declarations, and its tarball remains installable without the eedsh workspace.
- Make the boundary enforceable: a future local validator or an accidental externalization fails the architecture tests.

**Non-Goals:**

- Sharing the plugin package's tagged `Result`, atomic writer, authoring DSL, failure union, or YAML emitter.
- Adding Effect Schema or any Effect dependency to the public package.
- Publishing `@eedsh/patch-contract` or giving it a stable public API.
- Changing DSH's entry-list schema or adding composition-aware validation.
- Changing any public plan or plugin type, message, or emitted byte.

## Decisions

### 1. A private zero-dependency package, not a public schema package

Add `@eedsh/patch-contract` under `packages/patch-contract`. It is `private: true`, has no dependencies or peer dependencies, imports no Node builtins, Effect, DSH, or other eedsh package, and exports plain TypeScript functions. It builds `lib/index.js` and declarations like the other packages.

The package is an implementation detail: plan consumes it as a normal workspace dependency; plugin-bundle consumes it as a bundled dev dependency, so external plugin repositories never resolve or install it. `@eedsh/plugin-bundle`'s public declarations must not mention it.

*Alternatives considered:* publish the contract as a second public package (new versioning and API surface for an implementation detail); reuse `@eedsh/plan` directly (private and Effect-bound, so unusable in a published package); use Effect Schema (it would still need the custom walker and filters, and would add Effect to every plugin build); code generation from plan (fragile and harder to review than a shared source package); status quo plus conformance tests (less duplication risk, but does not remove the copy).

### 2. The contract owns rules, not failure types or a Result

The contract API is deliberately data-in, issues-out:

```ts
export interface ContractIssue {
  readonly path: ReadonlyArray<PropertyKey>
  readonly message: string
}

export function isPlainObject(value: unknown): value is Record<string, unknown>
export function isExpressionNode(value: unknown): boolean
export function isExpressionValue(value: unknown): boolean
export function jsonIssues(value: unknown): ContractIssue[]

export interface PatchValidationOptions {
  /** Whether group/disabled accept a reserved expression node. */
  readonly allowExpressionFlags: boolean
  /**
   * Whether inserted entries validate their name and flag fields. Plans keep
   * inserted entries opaque beyond the name/group presence check; plugin
   * bundles validate those fields.
   */
  readonly validateInsertedEntryFields?: boolean
}

export function patchIssues(
  patch: unknown,
  basePath: ReadonlyArray<PropertyKey>,
  options?: PatchValidationOptions,
): ContractIssue[]
```

Two real semantic differences exist. With `allowExpressionFlags: false` (plan), the flag message is `group must be a boolean or null`; with `true` (plugin bundle), it is `group must be a boolean, null, or an expression node`. With `validateInsertedEntryFields` enabled (plugin bundle), inserted entries also have their `name` and flag fields validated and use the plugin's object check; plan leaves those fields opaque beyond the name/group presence check. `basePath` lets the plugin prefix a patch index without a second path-rewriting layer; plan passes `[]`.

Consumers keep their own failure types. Plan maps `ContractIssue` to Effect's `Schema.FilterIssue`; plugin-bundle keeps `BundlePatchIssue` and `InvalidBundlePatch` in its own `failure.ts`. The contract never imports a consumer's types, never returns a `Result`, and never carries the plugin's `_tag` union.

*Alternatives considered:* put the union and `Result` in the contract (makes plan depend on plugin-shaped failures and turns an internal helper into a public-looking API); return Effect `Schema.FilterIssue` (forces Effect into the contract); keep separate issue types (recreates the duplication one layer down).

### 3. Plan adopts the contract through two thin seams

- `packages/plan/src/plain-object.ts` becomes a re-export of the contract's `isPlainObject`. `@eedsh/plan` publicly exports it today, so the export remains; `envelope.ts` and `schema.ts` keep their imports unchanged.
- `packages/plan/src/json.ts` becomes a thin `planJsonIssues` adapter over `jsonIssues`, keeping the `JsonIssue` type alias for the schema. `schema.ts` keeps importing `planJsonIssues`.
- The `patchIssues` filter in `schema.ts` delegates to the contract with `allowExpressionFlags: false` and maps `{ path, message }` to `{ path, issue }`.
- `packages/plan/package.json` adds `@eedsh/patch-contract` as a `workspace:*` dependency. Plan's tsdown configuration keeps externalizing `@eedsh/*`, so the contract is resolved from the workspace at runtime. Plan is private, so this does not create a published dependency.

*Alternatives considered:* delete `json.ts` and call the contract directly from `schema.ts` (fewer files but a wider diff in the schema module); bundle the contract into plan as well (unnecessary for a private package and it would hide a real workspace dependency).

### 4. Plugin-bundle bundles the contract and keeps the published surface unchanged

- `packages/plugin-bundle/package.json` adds `@eedsh/patch-contract` to `devDependencies` only. It is not a runtime dependency.
- `tsdown.config.ts` adds `alwaysBundle: ['@eedsh/patch-contract']` and expresses the blanket private-package rule as a function: `neverBundle: (id) => id.startsWith('@eedsh/') && !id.startsWith('@eedsh/patch-contract')`. A regex here would also become Rolldown's `external` filter, which runs before tsdown's `alwaysBundle` override; the function keeps the contract inlined into `lib/index.js` and every other `@eedsh/*` package external. npm never installs a dependency's dev dependencies, so external plugin builds never resolve the private package.
- `src/validate.ts` becomes a thin adapter: it keeps the plugin-specific top-level-array failure, calls `patchIssues(patch, [index], { allowExpressionFlags: true, validateInsertedEntryFields: true })` for each entry followed by `jsonIssues(value)`, and returns the existing tagged `InvalidBundlePatch` failure. The top-level message and issue order stay identical.
- `src/yaml.ts` imports `isPlainObject` and `isExpressionNode` from the contract instead of keeping local copies.
- Public declarations stay standalone: `validate.ts` and `yaml.ts` are internal, and the package's exported types remain declared in `failure.ts` and `patch.ts`.

*Alternatives considered:* make the contract a runtime dependency (violates the `js-yaml`-only capability and puts a private package in the public install graph); publish the contract (same problem plus a new public package); keep the local copy (the status quo).

### 5. Enforce the boundary at source, package, and build-output levels

Architecture tests gain three checks:

1. **Contract purity:** `@eedsh/patch-contract` is private, declares no dependencies, imports no Effect, DSH, Node builtin, or other eedsh package, and contains no exception control flow.
2. **Consumer adoption:** both plan and plugin-bundle source import `@eedsh/patch-contract`; plan declares it as a workspace dependency and plugin-bundle as a workspace dev dependency; plugin-bundle declares no other `@eedsh/*` dependency and only this `@eedsh/*` import.
3. **Build output:** plugin-bundle's built `lib/index.js` and `lib/index.d.ts` contain no `@eedsh/patch-contract` reference: the contract is inlined and no declaration leaks its types. The architecture test runs in the normal suite after the global build, so this catches a tsdown configuration regression.

The packed tarball is checked separately during verification: its runtime manifest still has only `js-yaml`, and the clean-install check installs it in a temporary project without the eedsh workspace.

*Alternatives considered:* source-import checks alone (a tsdown change could silently externalize the contract); tarball-only checks (slow and too late for unit feedback).

### 6. Build and test wiring

- Root `tsconfig.json` maps `@eedsh/patch-contract` to `packages/patch-contract/src/index.ts`.
- Both `vitest.config.ts` and `vitest.slow.config.ts` gain the alias, so plan/plugin sources resolve before any package build.
- The contract package has its own `tsconfig.json` and `tsdown.config.ts` following the plan package pattern.
- pnpm's workspace graph builds the contract before plan and plugin-bundle. Verification includes a clean-lib `pnpm build:packages` to prove the order.
- `pnpm-lock.yaml` records the new importer and both dependency edges.

### 7. Sequencing and rollback

This change is applied after `add-plugin-bundle-api` exists; the tasks assume that package and its YAML/validation modules are present. The contract package can land first without touching consumers, then plan and plugin-bundle adopt it in separate commits.

Rollback restores the duplicated functions in `packages/plan` and `packages/plugin-bundle`, removes the contract package and the dependency edges, and reverts the tsdown bundling line. No data format, public API, or emitted artifact changes, so rollback has no migration cost.

## Risks / Trade-offs

- **[tsdown externalizes the contract or leaks its types into declarations]** -> `neverBundle` excludes the contract from Rolldown's external filter, `alwaysBundle` marks it non-external, and the architecture test reads the built JS and declarations; the packaged tarball is checked separately. If declaration bundling still emits a reference, add the contract to the declaration bundling option rather than weakening the check.
- **[A dependency on a private package appears in the published manifest]** -> It is a `devDependencies` entry only. npm does not install a dependency's dev dependencies, the runtime `dependencies` set stays `js-yaml`, and the clean-install check proves an install without the workspace.
- **[Moving the rules changes a message, path, or issue order]** -> The contract tests pin the matrix verbatim; plan and plugin suites remain unchanged behavior pins; no consumer test expectation is edited except architecture rules.
- **[Plan's built library now references a private workspace package]** -> Plan is private and built after the contract by the workspace graph; its consumers already resolve workspace packages. This is the same pattern as the other private packages.
- **[The contract becomes a de facto public API]** -> It stays private, is not exported from plugin-bundle, has no public documentation, and the architecture tests restrict its dependency and import surface.
- **[The contract accretes responsibilities]** -> Scope is limited to the JSON walker, expression predicates, plain-object guard, and patch field rules. Result, failure unions, the atomic writer, authoring DSL, and YAML stay out.
- **[Build order or local package builds regress]** -> Verify with a clean-lib `pnpm build:packages`, not only with cached `lib` directories.

## Migration Plan

1. Add `@eedsh/patch-contract` with its tests and workspace wiring; no consumer changes. Verify its build and tests.
2. Adopt the contract in `@eedsh/plan`; verify plan, config, and CLI suites with unchanged diagnostics.
3. Adopt and bundle the contract in `@eedsh/plugin-bundle`; verify its tests, built output, packed manifest, and clean-install check.
4. Tighten the architecture rules and update the workspace documentation.
5. Run `pnpm verify`, a clean-lib `pnpm build:packages`, and `openspec validate extract-patch-contract --strict`.

Rollback: restore the duplicated functions and dependency edges, remove the package, and revert the tsdown config; no runtime or on-disk migration is required.

## Open Questions

None. The contract is private, the rule set is pinned by the existing diagnostics, and the bundling behavior is a verification concern rather than an open design choice.
