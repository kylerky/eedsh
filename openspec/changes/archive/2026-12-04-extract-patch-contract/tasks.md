_Apply this change after `add-plugin-bundle-api` has landed; the paths and modules below assume that package exists._

## 1. Shared contract package

- [x] 1.1 Add `packages/patch-contract` with `package.json` (private, zero dependencies, ESM, `lib` exports, build script), `tsconfig.json`, `tsdown.config.ts`, and a stub `src/index.ts`, plus `test/json.test.ts` and `test/patch.test.ts` covering the existing plan and plugin matrix: valid rows, groups and expressions; malformed expression nodes; circular references; non-finite numbers; unsupported values and class instances; both expression-flag modes with their exact messages; and every located path. Verify `pnpm vitest run packages/patch-contract` fails because the contract exports are absent.
- [x] 1.2 Implement `src/plain-object.ts`, `src/expression.ts`, `src/json.ts`, `src/patch.ts`, and `src/index.ts` with the API in `design.md`, preserving the current messages, paths, and issue order. Verify `pnpm vitest run packages/patch-contract` passes and `pnpm --filter @eedsh/patch-contract build` emits `lib/index.js` with declarations.
- [x] 1.3 Wire the package into the workspace: root `tsconfig.json` path, `vitest.config.ts` and `vitest.slow.config.ts` aliases, and the `pnpm install` lockfile entry. Verify `pnpm typecheck` resolves `@eedsh/patch-contract` from sources before any package build.
- [x] 1.4 Immediately use git to commit the contract package excluding openspec artifacts.

## 2. Plan adoption

- [x] 2.1 Add `@eedsh/patch-contract` as a `workspace:*` dependency of `@eedsh/plan` and refresh the lockfile; verify `pnpm typecheck` and `pnpm --filter @eedsh/plan build` resolve the contract.
- [x] 2.2 Replace the local `isPlainObject` implementation with a re-export, make `planJsonIssues` a thin adapter over `jsonIssues`, and delegate the schema patch filter to `patchIssues` with `allowExpressionFlags: false`; verify `pnpm vitest run packages/plan packages/config packages/cli` keeps every message, path, and plan result unchanged.
- [x] 2.3 Immediately use git to commit the plan adoption excluding openspec artifacts.

## 3. Plugin-bundle adoption

- [x] 3.1 Add `@eedsh/patch-contract` as a `workspace:*` devDependency of `@eedsh/plugin-bundle` and add it to tsdown's `alwaysBundle` while keeping the `neverBundle` rule for other `@eedsh/*` packages; verify `pnpm install` and `pnpm --filter @eedsh/plugin-bundle build` succeed with the contract built first.
- [x] 3.2 Rewrite `validate.ts` as a thin adapter over `patchIssues` with `allowExpressionFlags: true` and `jsonIssues`, and use the shared `isPlainObject` and `isExpressionNode` in `yaml.ts`; verify `pnpm vitest run packages/plugin-bundle` passes with unchanged messages, paths, and emitted fixture bytes.
- [x] 3.3 Verify the published artifact boundary: from a clean build, assert `lib/index.js` and `lib/index.d.ts` contain no `@eedsh/patch-contract` reference; pack to a temporary destination and confirm `dependencies` is only `js-yaml` and the contract appears only in `devDependencies`; then run `pnpm test:plugin-bundle-clean-install <pack-directory>`.
- [x] 3.4 Immediately use git to commit the plugin-bundle adoption excluding openspec artifacts.

## 4. Boundary and documentation

- [x] 4.1 Update `test/architecture.test.ts`: add `patch-contract` to the package inventory with private, dependency-free, pure checks; allow only `@eedsh/patch-contract` as a plugin-bundle private import and dev dependency; require both plan and plugin-bundle to import it; and assert the built plugin JS and declarations contain no contract reference. Verify `pnpm vitest run test/architecture.test.ts` passes, and confirm the rules fail when a probe private import or dependency is added.
- [x] 4.2 Update the root README workspace note, and any package README that names the internal package set, to include `@eedsh/patch-contract`; verify `pnpm check` and that the documented paths and links are correct.
- [x] 4.3 Immediately use git to commit the boundary and documentation excluding openspec artifacts.

## 5. Verification

- [x] 5.1 Run `pnpm verify`, a clean-lib `pnpm build:packages`, the packed clean-install check, and `openspec validate extract-patch-contract --strict`; confirm no existing plan or plugin test expectation changed and that the committed fixture and runtime patch bytes are unchanged; fix only in-scope failures.
- [x] 5.2 Immediately use git to commit any verification fixes excluding openspec artifacts; if none remain, record the green runs without an extra commit.
