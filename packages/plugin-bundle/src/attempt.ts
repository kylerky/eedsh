/**
 * The single exception adapter. Platform code and the YAML library raise
 * exceptions; this module turns one of them into a tagged result and is the
 * only module in the package that catches.
 * @module @eedsh/plugin-bundle/attempt
 */
import { fail, type Result, succeed } from './result'

/**
 * Run one operation that may raise a platform exception.
 * @param run - the operation to run.
 * @returns its value, or the raised cause as a failure.
 */
export function attempt<A>(run: () => A): Result<A, unknown> {
  try {
    return succeed(run())
  } catch (cause) {
    return fail(cause)
  }
}
