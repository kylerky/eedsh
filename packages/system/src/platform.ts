/**
 * Platform-error classification and directory preparation, generalized from
 * packages/cli/src/internal/lock-posix.ts (platformError, operation,
 * isLockContention, isMissingLockFile, nodePosixLockIo.ensureDir).
 * @module @eedsh/system/platform
 */
import { mkdir } from 'node:fs/promises'
import { Effect } from 'effect'
import * as PlatformError from 'effect/PlatformError'

/** The errno code a failure carries when its cause is a Node platform error. */
export function errorCode(cause: unknown): string | undefined {
  return (cause as NodeJS.ErrnoException | undefined)?.code
}

/** Whether a flock failure means another descriptor currently holds the lock. */
export function isLockContention(cause: unknown): boolean {
  const code = errorCode(cause)
  return code === 'EAGAIN' || code === 'EWOULDBLOCK'
}

/** Whether a failure cause names a missing path. */
export function isMissingPath(cause: unknown): boolean {
  return errorCode(cause) === 'ENOENT'
}

/** Build a typed platform error naming the module, operation, and path. */
export function systemError(options: {
  readonly module: string
  readonly method: string
  readonly path: string
  readonly description?: string
  readonly cause?: unknown
}): PlatformError.PlatformError {
  return PlatformError.systemError({
    _tag: 'Unknown',
    module: options.module,
    method: options.method,
    pathOrDescriptor: options.path,
    ...(options.description === undefined ? {} : { description: options.description }),
    ...(options.cause === undefined ? {} : { cause: options.cause }),
  })
}

/** Run a promise-returning platform operation, typing its failure. */
export function platformOperation<A>(
  module: string,
  method: string,
  path: string,
  run: () => Promise<A>,
): Effect.Effect<A, PlatformError.PlatformError> {
  return Effect.tryPromise({
    try: run,
    catch: (cause) => systemError({ module, method, path, cause }),
  })
}

/** Ensure a directory exists, recursively, typing any platform failure. */
export function ensureDir(
  module: string,
  path: string,
): Effect.Effect<void, PlatformError.PlatformError> {
  return platformOperation(module, 'ensureDir', path, async () => {
    await mkdir(path, { recursive: true })
  })
}
