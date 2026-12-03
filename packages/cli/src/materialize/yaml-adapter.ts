/**
 * Adapt the shared plugin-bundle YAML emitter to the CLI's expected-failure
 * channel: the package reports plain tagged results, while the CLI reports
 * Effect results and its existing MalformedExpression defect.
 * @module @eedsh/cli/materialize/yaml-adapter
 */

import type { PlanPatch } from '@eedsh/plan'
import {
  emitPatchesYaml as emitSharedPatchesYaml,
  formatFailure,
  type InvalidYaml,
  type MalformedExpression as PackageMalformedExpression,
} from '@eedsh/plugin-bundle'
import * as Result from 'effect/Result'

/** A reserved expression failure the CLI reports when emission cannot proceed. */
export interface MalformedExpression {
  readonly _tag: 'MalformedExpression'
  readonly message: string
}

function adapt(failure: PackageMalformedExpression | InvalidYaml): MalformedExpression {
  return { _tag: 'MalformedExpression', message: formatFailure(failure) }
}

/**
 * Emit one layer's patches with the shared serializer.
 * @param patches - the layer's validated patches.
 * @returns the YAML text or the CLI's MalformedExpression failure.
 */
export function emitPatchesYaml(
  patches: readonly PlanPatch[],
): Result.Result<string, MalformedExpression> {
  const emitted = emitSharedPatchesYaml(patches)
  return emitted._tag === 'Success'
    ? Result.succeed(emitted.value)
    : Result.fail(adapt(emitted.failure))
}
