/**
 * The tagged result every public operation returns. The shape is plain data,
 * so a build script can inspect it without a framework.
 * @module @eedsh/plugin-bundle/result
 */

/** A successful result carrying the operation's value. */
export interface Success<A> {
  readonly _tag: 'Success'
  readonly value: A
}

/** A failed result carrying the closed failure union. */
export interface Failure<E> {
  readonly _tag: 'Failure'
  readonly failure: E
}

/** A tagged result discriminated by `_tag`. */
export type Result<A, E> = Success<A> | Failure<E>

/** Wrap a value in a success. */
export function succeed<A>(value: A): Success<A> {
  return { _tag: 'Success', value }
}

/** Wrap a failure in a failed result. */
export function fail<E>(failure: E): Failure<E> {
  return { _tag: 'Failure', failure }
}

/** Whether a result is a success. */
export function isSuccess<A, E>(result: Result<A, E>): result is Success<A> {
  return result._tag === 'Success'
}

/** Whether a result is a failure. */
export function isFailure<A, E>(result: Result<A, E>): result is Failure<E> {
  return result._tag === 'Failure'
}
