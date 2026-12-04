/**
 * JSON compatibility and expression-node checks for the profile plan. The
 * shared contract owns the cycle-safe walk; this module keeps the plan
 * adapter and its native issue type.
 * @module @eedsh/plan/json
 */
import { type ContractIssue, jsonIssues } from '@eedsh/patch-contract'

/** One located JSON or expression problem, relative to the walked root. */
export type JsonIssue = ContractIssue

/**
 * Walk a plan and report every non-JSON value, circular reference, and
 * malformed expression node with its location relative to the plan.
 * @param plan - the candidate plan.
 * @returns the located problems, in walk order.
 */
export function planJsonIssues(plan: unknown): JsonIssue[] {
  return jsonIssues(plan)
}
