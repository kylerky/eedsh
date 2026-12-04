/**
 * The reserved expression-node predicates shared by the plan and the plugin
 * bundle. An expression node is exactly `{ "$eedsh": { "expr": "<source>" } }`;
 * any other object carrying `$eedsh` is malformed.
 * @module @eedsh/patch-contract/expression
 */
import { isPlainObject } from './plain-object'

/** The reserved expression-node shape, as a human-readable expectation. */
export const EXPRESSION_EXPECTATION = 'expected exactly { "$eedsh": { "expr": "<source>" } }'

/**
 * Whether a value is exactly one reserved expression node.
 * @param value - the value to check.
 * @returns whether it is a plain object with only `$eedsh: { expr: string }`.
 */
export function isExpressionNode(value: unknown): boolean {
  if (!isPlainObject(value)) return false
  const node = value.$eedsh
  return (
    Object.keys(value).length === 1 &&
    isPlainObject(node) &&
    Object.keys(node).length === 1 &&
    typeof node.expr === 'string'
  )
}

/**
 * Whether a field value is an object carrying the reserved `$eedsh` key.
 * Flag validation accepts these values; the JSON walker still checks that
 * the node itself is well formed.
 * @param value - the value to check.
 * @returns whether it is a non-array object with a `$eedsh` property.
 */
export function isExpressionValue(value: unknown): boolean {
  return value !== null && typeof value === 'object' && !Array.isArray(value) && '$eedsh' in value
}
