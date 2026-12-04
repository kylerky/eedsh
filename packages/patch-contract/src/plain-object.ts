/**
 * The prototype-strict object guard used at the plan, plugin-bundle, and
 * JSON boundaries. It rejects class instances and arrays before structural
 * validation, so a schema cannot silently accept a non-JSON object.
 * @module @eedsh/patch-contract/plain-object
 */

/**
 * Whether a value is a plain JSON-style object.
 * @param value - the value to check.
 * @returns whether it is non-null, non-array, and has Object.prototype or null.
 */
export function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return false
  const prototype = Object.getPrototypeOf(value)
  return prototype === Object.prototype || prototype === null
}
