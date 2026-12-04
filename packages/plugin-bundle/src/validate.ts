/**
 * Structural validation for a bundle patch. It mirrors the DSH Loader patch
 * shape and JSON compatibility; composition and target resolution remain
 * DSH's job. The rule bodies live in the shared private contract and are
 * bundled into this package.
 * @module @eedsh/plugin-bundle/validate
 */
import { jsonIssues, patchIssues } from '@eedsh/patch-contract'
import type { BundlePatchIssue, InvalidBundlePatch } from './failure'
import type { BundlePatch } from './patch'
import { fail, type Result, succeed } from './result'

/**
 * Validate a bundle patch's structure and JSON compatibility.
 * @param value - the candidate patch.
 * @returns the patch, or every located issue.
 */
export function validateBundlePatch(value: unknown): Result<BundlePatch, InvalidBundlePatch> {
  if (!Array.isArray(value)) {
    return fail({
      _tag: 'InvalidBundlePatch',
      issues: [{ path: [], message: 'bundle patch must be a top-level array' }],
    })
  }
  const issues: BundlePatchIssue[] = []
  value.forEach((patch, index) => {
    issues.push(
      ...patchIssues(patch, [index], {
        allowExpressionFlags: true,
        validateInsertedEntryFields: true,
      }),
    )
  })
  issues.push(...jsonIssues(value))
  if (issues.length > 0) return fail({ _tag: 'InvalidBundlePatch', issues })
  return succeed(value as BundlePatch)
}
