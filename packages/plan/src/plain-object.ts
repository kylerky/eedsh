/**
 * The prototype-strict object guard used at the plan and JSON boundaries.
 * The shared contract owns the rule; this module keeps the public plan
 * re-export that existing imports use.
 * @module @eedsh/plan/plain-object
 */

/**
 * Whether a value is a plain JSON-style object.
 * @param value - the value to check.
 * @returns whether it is non-null, non-array, and has Object.prototype or null.
 */
export { isPlainObject } from '@eedsh/patch-contract'
