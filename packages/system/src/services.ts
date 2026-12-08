/**
 * The SyncLock service slice, copied verbatim from
 * packages/cli/src/internal/effect/services.ts:227-238 (adopt-kernel-sync-lock).
 * @module @eedsh/system/services
 */
import { Context, type Effect } from 'effect'
import type * as PlatformError from 'effect/PlatformError'
import type { SyncLocked } from './errors'

/** A held profile sync lock; releasing it returns the lock to the kernel. */
export interface SyncLockHandle {
  release: Effect.Effect<void>
}

/** Kernel-backed serialization of materialization for one profile. */
export interface SyncLockShape {
  acquire(lockPath: string): Effect.Effect<SyncLockHandle, SyncLocked | PlatformError.PlatformError>
}

/** Sync lock service tag. */
export const SyncLock = Context.Service<SyncLockShape>('eedsh/SyncLock')
