/**
 * JSON compatibility and expression-node checks for plan and plugin patch
 * data. The walk is cycle-safe, reports native issue paths, and runs on the
 * walked root.
 * @module @eedsh/patch-contract/json
 */
import { EXPRESSION_EXPECTATION, isExpressionNode } from './expression'
import { isPlainObject } from './plain-object'

/** One located JSON or expression problem, relative to the walked root. */
export interface ContractIssue {
  readonly path: ReadonlyArray<PropertyKey>
  readonly message: string
}

function objectType(value: object): string {
  return (value as { constructor?: { name?: string } }).constructor?.name ?? 'unknown'
}

function walk(
  value: unknown,
  path: ReadonlyArray<PropertyKey>,
  ancestors: Set<object>,
  issues: ContractIssue[],
): void {
  if (value === null) return
  switch (typeof value) {
    case 'string':
    case 'boolean':
      return
    case 'number':
      if (!Number.isFinite(value)) {
        issues.push({ path, message: `unsupported number ${String(value)}` })
      }
      return
    case 'undefined':
    case 'function':
    case 'symbol':
    case 'bigint':
      issues.push({ path, message: `unsupported ${typeof value} value` })
      return
    case 'object':
      break
    default:
      issues.push({ path, message: 'unsupported value' })
      return
  }

  if (Array.isArray(value)) {
    if (ancestors.has(value)) {
      issues.push({ path, message: 'circular reference' })
      return
    }
    ancestors.add(value)
    value.forEach((item, index) => {
      walk(item, [...path, index], ancestors, issues)
    })
    ancestors.delete(value)
    return
  }

  if (!isPlainObject(value)) {
    issues.push({ path, message: `unsupported object of type ${objectType(value)}` })
    return
  }

  if ('$eedsh' in value) {
    if (!isExpressionNode(value)) {
      issues.push({ path, message: EXPRESSION_EXPECTATION })
    }
    return
  }

  if (ancestors.has(value)) {
    issues.push({ path, message: 'circular reference' })
    return
  }
  ancestors.add(value)
  for (const key of Object.keys(value)) {
    walk(value[key], [...path, key], ancestors, issues)
  }
  ancestors.delete(value)
}

/**
 * Walk a value and report every non-JSON value, circular reference, and
 * malformed expression node with its location.
 * @param value - the candidate value.
 * @returns the located problems, in walk order.
 */
export function jsonIssues(value: unknown): ContractIssue[] {
  const issues: ContractIssue[] = []
  walk(value, [], new Set(), issues)
  return issues
}
