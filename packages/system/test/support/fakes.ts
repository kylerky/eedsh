import { SyncLocked, type SyncLockShape } from '@eedsh/system'
import { Effect } from 'effect'

/** Sync lock that records acquisition and release, with simulated holders. */
export function fakeSyncLock(options: { held?: boolean; contendedPaths?: readonly string[] } = {}) {
  const heldPaths = new Set<string>()
  const acquires: string[] = []
  const releases: string[] = []
  const contended = options.held ?? false
  const external = new Set(options.contendedPaths ?? [])
  const shape: SyncLockShape = {
    acquire: (lockPath) =>
      Effect.suspend(() => {
        acquires.push(lockPath)
        if (contended || external.has(lockPath) || heldPaths.has(lockPath)) {
          return Effect.fail(new SyncLocked({ lockPath }))
        }
        heldPaths.add(lockPath)
        let released = false
        return Effect.succeed({
          release: Effect.sync(() => {
            if (released) return
            released = true
            heldPaths.delete(lockPath)
            releases.push(lockPath)
          }),
        })
      }),
  }
  return {
    shape,
    acquires,
    releases,
    isHeld: (lockPath?: string) =>
      lockPath === undefined ? heldPaths.size > 0 : heldPaths.has(lockPath),
  }
}
