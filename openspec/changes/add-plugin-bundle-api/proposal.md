## Why

eedsh compiles TypeScript into a normal DSH profile, but a plugin's own bundle layer is still a hand-written `cordis.patch.yml`: row ids, group and `isolate` trees, preset definitions, and `!!js` expressions are opaque JSON, duplicated against the plugin's TypeScript constants, and validated only when DSH boots. The authoring semantics and the `!!js` emitter already exist, but they live in private packages that an external plugin repository cannot install, and a published plugin must remain a standard DSH bundle that plain DSH can load without eedsh. A prior attempt at this work was authored against a base that main has since replaced with the Effect-native command layer and the typed manifest reader; this change re-establishes it on the current architecture, with a public failure surface of tagged results instead of exceptions.

## What Changes

- Add a new publishable package `@eedsh/plugin-bundle`: a synchronous build-time API for one bundle's Loader patch layer - `defineBundlePatch`, `insert`, `override`, `disable`, `enable`, `raw`, `group`, `js`, and `emitBundlePatch`/`writeBundlePatch`/`checkBundlePatch`.
- Report every public failure as a tagged result from a closed failure union: `Result<A, E>` discriminated by `_tag: 'Success' | 'Failure'`, carrying `value` or `failure`. No public function throws; one internal module adapts platform exceptions, and no package source uses `throw`.
- Emit DSH-native YAML through the vendored `!!js` schema: a top-level patch array, group and `isolate` entries, authored order, deterministic bytes, a generated-file header, and no `$eedsh` nodes or generator versions.
- Keep structural validation on the plugin-facing artifact operations. The shared serializer converts expression nodes and dumps YAML without structural validation, so the eedsh CLI's generated profile bytes and its defect semantics do not change.
- Reuse the package's emitter and parser from the eedsh CLI instead of maintaining a second YAML dialect.
- Make the package publish-ready: ESM plus TypeScript declarations, `js-yaml` as the only runtime dependency, no DSH, private `@eedsh/*`, or Effect dependency in the manifest or declarations, an exercised Node >=22.19 support range, MIT, version `0.1.0`, and public access. The repository owner performs the final npm publication.
- Dogfood the package in `@eedsh/runtime`: `cordis.patch.yml` becomes a generated, committed artifact checked by a test.
- Define and prove the compatibility contract: a representative fixture covers rows, groups with `isolate`, presets, disabled rows, and `!!js`, and a plain-DSH profile loads that fixture without eedsh in the dependency graph.
- Document plugin bundle authoring and the external `dsh-superagent` migration (documented, not performed here).

Out of scope:

- Generating plugin Cordis `Config` schemas or typed plugin-config types.
- Evaluating plugin definitions inside `eedsh sync`, or exposing profile-context queries at build time.
- Changing DSH, the profile plan format, or the generated profile layout.
- Migrating the external repository or publishing on its behalf.
- Any UI, profile behavior, or CLI command surface beyond the emitter reuse.
- Running `npm publish`; the implementation stops at a publish-ready handoff.

## Capabilities

### New Capabilities

- `bundle-patch-authoring`: typed build-time authoring of one plugin bundle's Loader patch, the tagged-result failure contract, validation placement, DSH-compatible YAML emission, and the atomic write and drift check.
- `plugin-bundle-package`: the standalone published package - exports, declarations, dependency isolation, Node range, versioning, and release preparation.
- `plugin-bundle-compatibility`: the generated plugin stays a standard DSH bundle with no eedsh runtime dependency, and its committed artifact is checked.

### Modified Capabilities

None. `atomic-file-replacement` describes profile-file replacement and requires a failed replacement to surface the platform's file-system error rather than a project-defined type; a second writer for plugin artifacts that reports tagged results would contradict it, so the package owns plugin-artifact writes in its own capability and keeps the platform error as the failure cause. `error-handling` scopes its no-throw rule to `@eedsh/plan`, `@eedsh/config`, and `@eedsh/cli`; the new package gets a stricter rule - no `throw` at all, one exception adapter - inside `bundle-patch-authoring`.

## Impact

- New package `packages/plugin-bundle`: `src`, `test`, fixtures, README, MIT license copy, `tsdown.config.ts`, and package metadata.
- `@eedsh/cli`: delete `materialize/yaml.ts` and `materialize/yaml-schema.ts`; add a thin adapter that maps the package's tagged failure to the CLI's existing `MalformedExpression` defect; `preflight.ts` reads generated layers through `loadPatchesYaml`; add the `tsconfig.json` path and `vitest.config.ts` alias so a clean checkout typechecks before any build; `js-yaml` stays for the manifest and doctor readers.
- `@eedsh/runtime`: generated `cordis.patch.yml`, `src/cordis.ts`, `scripts/bundle.ts`, and a `workspace:*` dev dependency on the package.
- Workspace and CI: root `tsconfig.json` paths, `vitest.config.ts` aliases, architecture-test rules for the new package, `pnpm-lock.yaml`, one Node 22 CI leg for the package plus a pack and clean-install check, and the DSH matrix.
- Users: plugin authors get a small installable build-time package; eedsh's generated profile output stays byte-identical; no DSH, profile plan, or generated-layout change.
- Publication: `@eedsh/plugin-bundle` `0.1.0` is prepared and verified but not published; the repository owner confirms `@eedsh` scope ownership and runs `npm publish`.
