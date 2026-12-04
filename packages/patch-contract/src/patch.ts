/**
 * The structural Loader patch rules shared by the plan schema and the plugin
 * bundle validator. Composition and target resolution remain DSH's job.
 * @module @eedsh/patch-contract/patch
 */
import { isExpressionValue } from './expression'
import type { ContractIssue } from './json'
import { isPlainObject } from './plain-object'

/** How strictly a patch shape is checked. */
export interface PatchValidationOptions {
  /** Whether group/disabled accept a reserved expression node. */
  readonly allowExpressionFlags: boolean
  /**
   * Whether inserted entries validate their name and flag fields. Plans keep
   * inserted entries opaque beyond the name/group presence check; plugin
   * bundles validate those fields.
   */
  readonly validateInsertedEntryFields?: boolean
}

function invalidFlag(
  record: Record<string, unknown>,
  key: 'group' | 'disabled',
  path: ReadonlyArray<PropertyKey>,
  options: PatchValidationOptions,
  issues: ContractIssue[],
): void {
  if (!(key in record)) return
  const value = record[key]
  if (value === null || typeof value === 'boolean') return
  if (options.allowExpressionFlags && isExpressionValue(value)) return
  issues.push({
    path: [...path, key],
    message: options.allowExpressionFlags
      ? `${key} must be a boolean, null, or an expression node`
      : `${key} must be a boolean or null`,
  })
}

function looseRecord(value: unknown): Record<string, unknown> | undefined {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : undefined
}

function insertedEntryIssues(
  entry: unknown,
  path: ReadonlyArray<PropertyKey>,
  options: PatchValidationOptions,
  issues: ContractIssue[],
): void {
  let record: Record<string, unknown> | undefined
  if (options.validateInsertedEntryFields) record = looseRecord(entry)
  else if (isPlainObject(entry)) record = entry
  if (record === undefined) {
    issues.push({ path, message: 'inserted entry must be a JSON object' })
    return
  }
  if (!('name' in record) && record.group !== true) {
    issues.push({ path, message: 'inserted entry needs a name or group: true' })
  }
  if (!options.validateInsertedEntryFields) return
  if ('name' in record && typeof record.name !== 'string') {
    issues.push({ path: [...path, 'name'], message: 'name must be a string' })
  }
  invalidFlag(record, 'group', path, options, issues)
  invalidFlag(record, 'disabled', path, options, issues)
}

/**
 * Check a Loader patch entry and report every structural problem.
 * @param patch - the candidate patch entry.
 * @param basePath - the location of the patch in its containing document.
 * @param options - the consumer-specific strictness.
 * @returns the located problems, in rule order.
 */
export function patchIssues(
  patch: unknown,
  basePath: ReadonlyArray<PropertyKey>,
  options: PatchValidationOptions,
): ContractIssue[] {
  const issues: ContractIssue[] = []
  if (!isPlainObject(patch)) {
    issues.push({ path: basePath, message: 'patch entry must be a JSON object' })
    return issues
  }

  if ('insert' in patch) {
    const insert = patch.insert
    if (!Array.isArray(insert)) {
      issues.push({
        path: [...basePath, 'insert'],
        message: 'insert must be an array of entries',
      })
    } else {
      insert.forEach((entry, index) => {
        insertedEntryIssues(entry, [...basePath, 'insert', index], options, issues)
      })
    }
  } else if (typeof patch.id !== 'string' || patch.id.trim() === '') {
    issues.push({ path: basePath, message: 'patch needs a non-empty id or an insert list' })
  }

  if ('name' in patch && typeof patch.name !== 'string') {
    issues.push({ path: [...basePath, 'name'], message: 'name must be a string' })
  }
  invalidFlag(patch, 'group', basePath, options, issues)
  invalidFlag(patch, 'disabled', basePath, options, issues)
  return issues
}
