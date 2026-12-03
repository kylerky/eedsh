/**
 * `@eedsh/plugin-bundle`: build-time TypeScript authoring and DSH-compatible
 * YAML emission for one plugin bundle's Cordis Loader patch. The generated
 * `cordis.patch.yml` is a normal DSH bundle artifact; the package is a
 * development dependency and is never loaded by a profile.
 * @module @eedsh/plugin-bundle
 */

export type { BundlePatchCheck } from './artifacts'
export { checkBundlePatch, writeBundlePatch } from './artifacts'
export type {
  ArtifactIoFailed,
  ArtifactMismatch,
  BundleFailure,
  BundlePatchIssue,
  InvalidBundlePatch,
  InvalidYaml,
  MalformedExpression,
} from './failure'
export { formatFailure, formatPath } from './failure'
export type {
  BundlePatch,
  ExpressionNode,
  JsonPrimitive,
  JsonValue,
  PatchEntry,
  PatchTarget,
} from './patch'
export { BundlePatchBuilder, defineBundlePatch, group, js } from './patch'
export type { Failure, Result, Success } from './result'
export { fail, isFailure, isSuccess, succeed } from './result'
export { BUNDLE_PATCH_HEADER, emitBundlePatch, emitPatchesYaml, loadPatchesYaml } from './yaml'
