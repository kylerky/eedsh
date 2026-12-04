/**
 * The dependency-free JSON and patch validation rules shared by
 * `@eedsh/plan` and `@eedsh/plugin-bundle`. This package is private and
 * owns rules, not failure types or a `Result`.
 * @module @eedsh/patch-contract
 */
export { isExpressionNode, isExpressionValue } from './expression'
export type { ContractIssue } from './json'
export { jsonIssues } from './json'
export type { PatchValidationOptions } from './patch'
export { patchIssues } from './patch'
export { isPlainObject } from './plain-object'
