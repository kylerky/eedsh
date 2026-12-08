/**
 * The SyncLocked failure, copied verbatim from
 * packages/cli/src/internal/effect/errors.ts:23-29 (adopt-kernel-sync-lock).
 * @module @eedsh/system/errors
 */
import { Data } from 'effect'

/**
 * Another sync run holds the profile lock. Kernel locks expose no portable
 * holder identity, so the diagnostic carries only the lock path.
 */
export class SyncLocked extends Data.TaggedError('SyncLocked')<{
  readonly lockPath: string
}> {}
