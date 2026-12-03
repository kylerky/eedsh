## 1. Package boundary and skeleton

- [x] 1.1 Add `packages/plugin-bundle` with `package.json`, `tsconfig.json`, `tsdown.config.ts`, a README stub, and a copy of the repository MIT license; verify `pnpm --filter @eedsh/plugin-bundle build` emits `lib/index.js` with declarations and `pnpm --filter @eedsh/plugin-bundle pack --dry-run` lists only the declared files.
- [x] 1.2 Add `packages/plugin-bundle/test/manifest.test.ts` asserting the publishability invariants: no `private`, version `0.1.0`, public publish access, an `engines.node` range of at least `>=22.19`, `js-yaml` as the only runtime dependency, no `dsh` field, and the declared files; verify the test fails against the scaffold and names each missing field.
- [x] 1.3 Complete the manifest and build configuration until 1.2 passes; verify the packed tarball's manifest matches the source manifest.
- [ ] 1.4 Immediately use git to commit the package scaffold excluding openspec artifacts.

## 2. Tagged result and failure boundary

- [x] 2.1 Add failing tests in `packages/plugin-bundle/test/result.test.ts`: a success carries `value` with `_tag: 'Success'`, a failure carries `failure` with `_tag: 'Failure'`, narrowing is exhaustive over the closed failure union, and the formatter renders the tag, the located path, and the cause; verify the suite fails for the expected reasons.
- [x] 2.2 Implement `src/result.ts`, `src/failure.ts`, the formatter, and `src/attempt.ts` as the single exception adapter; verify 2.1 passes.
- [x] 2.3 Add a source-boundary test: no `throw` under `packages/plugin-bundle/src`, and `try`/`catch` only in `attempt.ts`; verify it passes and that a probe `throw` in another module fails it.
- [ ] 2.4 Immediately use git to commit the result boundary excluding openspec artifacts.

## 3. Patch authoring API

- [x] 3.1 Add failing tests in `packages/plugin-bundle/test/patch.test.ts` for `defineBundlePatch`, `insert`, `override`, `disable`, `enable`, `raw`, `group`, and `js`: plain JSON normalization, authored order, chaining, ordered group children, and the expression node shape; verify the suite fails because the module does not exist.
- [x] 3.2 Implement `src/patch.ts`; verify 3.1 passes and the definition requires no DSH installation, Effect, bridge, or network.
- [x] 3.3 Add a test that the exported surface contains no profile selection, generated-layer marker, package or source declaration, bundle query, or preset selection; verify it passes against the built surface.
- [ ] 3.4 Immediately use git to commit the authoring API excluding openspec artifacts.

## 4. Structural validation and diagnostics

- [x] 4.1 Add failing tests in `packages/plugin-bundle/test/validate.test.ts` for a non-array `insert`, an inserted entry without `name` or `group: true`, a targeted patch without a non-empty `id`, a non-string `name`, an invalid `group` or `disabled`, a malformed expression node, a circular reference, a non-finite number, and an unsupported value type; verify the suite fails.
- [x] 4.2 Implement `src/validate.ts` returning the tagged failure with located issues; verify 4.1 passes and each rendered issue names its path and reason.
- [x] 4.3 Add a test proving an unmatched override target is accepted because composition belongs to DSH; verify it passes and no file is written on failure.
- [ ] 4.4 Immediately use git to commit validation and diagnostics excluding openspec artifacts.

## 5. YAML emission and artifact checks

- [x] 5.1 Add failing tests in `packages/plugin-bundle/test/yaml.test.ts` for a top-level array, groups with `isolate`, `!!js` expressions, authored order, byte-identical repeated emission, the generated-file header, and no `$eedsh` node in the output; verify the suite fails.
- [x] 5.2 Implement `src/yaml.ts` with the vendored expression schema, the permissive `emitPatchesYaml` and `loadPatchesYaml`, and the strict `emitBundlePatch`; verify 5.1 passes and a round-trip through `loadPatchesYaml` preserves `!!js` expressions.
- [x] 5.3 Add failing tests for `writeBundlePatch` and `checkBundlePatch`: written bytes equal the emission, check performs no write, a match succeeds, drift fails with the file and first differing line, a missing artifact fails as missing, and a failed write preserves the target with no temporary file left behind; verify the suite fails.
- [x] 5.4 Implement `src/artifacts.ts` with a same-directory temporary file, rename with retry on retryable platform reasons, and the drift comparison, all returning tagged failures; verify 5.3 passes and no `throw` was introduced.
- [x] 5.5 Add a test proving the permissive serializer emits plan-shaped data that strict validation rejects, and that a strict operation rejects the same data; verify both pass.
- [ ] 5.6 Immediately use git to commit emission and artifact checks excluding openspec artifacts.

## 6. eedsh CLI integration

- [x] 6.1 Add the `@eedsh/plugin-bundle` `workspace:*` dependency to `@eedsh/cli`, the `tsconfig.json` path, and the `vitest.config.ts` alias; verify `pnpm typecheck` resolves the package from sources before any package build and `pnpm test packages/plugin-bundle` runs.
- [x] 6.2 Add failing CLI tests for the adapter: a valid plan emits the same bytes, a malformed expression becomes the existing `MalformedExpression` defect, and a plan entry that strict validation rejects still emits; verify the suite fails.
- [x] 6.3 Delete `materialize/yaml.ts` and `materialize/yaml-schema.ts`, add the adapter, and read generated layers through `loadPatchesYaml` in `preflight.ts`; verify 6.2 passes, `packages/cli/test/materialize` passes, and generated-profile bytes are unchanged.
- [x] 6.4 Move the `yaml-schema.test.ts` assertions into the package's YAML suite and delete the CLI test; verify `pnpm test packages/cli` passes and no CLI module imports `js-yaml` for patch layers.
- [x] 6.5 Add architecture-test rules for the package: publishable manifest, no Effect, DSH, or private eedsh import, no `throw`, `try` only in the exception adapter, and Node builtins only in the artifact module; verify the rules pass and fail when violated by a probe.
- [ ] 6.6 Immediately use git to commit the CLI integration excluding openspec artifacts.

## 7. Runtime dogfooding

- [x] 7.1 Add `packages/runtime/src/cordis.ts`, `scripts/bundle.ts` with a check mode, the generated `cordis.patch.yml`, and the `workspace:*` dev dependency; make the runtime build run the drift check after building; verify `pnpm build:packages` succeeds and the committed artifact is byte-identical to the previous semantics.
- [x] 7.2 Add a runtime test that checks the committed artifact against the definition; verify it passes and fails when the artifact is edited.
- [ ] 7.3 Immediately use git to commit the runtime dogfooding excluding openspec artifacts.

## 8. Compatibility fixture and plain-DSH acceptance

- [x] 8.1 Add the fixture plugin under `packages/plugin-bundle/test/fixtures/plugin-bundle` (manifest, TypeScript definition, generated artifact, runtime entry) covering rows, groups with `isolate`, presets, disabled rows, and `!!js`; verify regenerating it reproduces the committed bytes and the package's check succeeds.
- [x] 8.2 Add failing checks that the fixture manifest has no `@eedsh/*` runtime or peer dependency, no eedsh manifest field, and that the generated YAML has no `$eedsh` node or generated bundle name; verify each fails when the corresponding field is added, then passes.
- [x] 8.3 Add the plain-DSH integration test in `packages/cli/test/integration/plugin-bundle.test.ts` that copies the fixture into a temporary profile, loads it with DSH's `loadProfileDirectory`, composes with `composeEntries`, and observes the rows, the isolate map, and the `!!js` values; verify it passes against the pinned DSH versions.
- [x] 8.4 Assert in the CLI suite that the emitted fixture parses with DSH's own entry-list schema, keeping the package itself free of DSH dependencies; verify the assertion fails against a hand-tampered artifact.
- [ ] 8.5 Immediately use git to commit the compatibility fixture and tests excluding openspec artifacts.

## 9. Documentation and migration guide

- [x] 9.1 Write `packages/plugin-bundle/README.md`: install, a definition example, a build script that branches on the tagged result, emit/write/check usage, the commit-and-check rule, the plain-DSH contract, the Node and ESM support range, and the distinction from a runtime DSH bundle; verify every sample is exercised by a test or the clean-install check.
- [x] 9.2 Add a plugin-authoring section to the root `README.md` in its current structure and write `docs/plugin-bundle-authoring.md` with the external `dsh-superagent` migration steps; verify the documented commands match the package scripts and the fixture.
- [ ] 9.3 Immediately use git to commit the documentation excluding openspec artifacts.

## 10. Release and publication

- [x] 10.1 Finalize the package metadata and license copy; verify the packed tarball contains only the built entry, declarations, README, and license, and that its manifest declares `@eedsh/plugin-bundle` `0.1.0` with public access and only `js-yaml` at runtime.
- [x] 10.2 Extend CI: upload the packed tarball from the Ubuntu verify leg and add a Node 22 job that installs it in a temporary project, typechecks a consumer, emits a patch, and parses the result with DSH's schema; verify the job passes and touches no workspace sources.
- [x] 10.3 Run the same clean-install check locally from the packed tarball in a directory with no eedsh checkout; verify import, typecheck, emission, and DSH parse all succeed.
- [ ] 10.4 Record the publication handoff: confirm `@eedsh` scope ownership with the repository owner and verify the manifest and tarball are publish-ready without running `npm publish`.
- [ ] 10.5 Immediately use git to commit the release preparation excluding openspec artifacts.

## 11. Verification and archive

- [ ] 11.1 Run `pnpm verify`, the DSH matrix, and `openspec validate add-plugin-bundle-api --strict`; fix actionable failures and confirm the CLI's generated output is unchanged.
- [ ] 11.2 After the change is merged and the repository owner publishes the package, archive `add-plugin-bundle-api` and verify `openspec status --change add-plugin-bundle-api` reports every artifact complete.

