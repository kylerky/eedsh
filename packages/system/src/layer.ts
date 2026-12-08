/**
 * The platform-selecting sync lock layer, copied verbatim from
 * packages/cli/src/internal/effect/layer.ts:123-163 (adopt-kernel-sync-lock).
 * @module @eedsh/system/layer
 */
import { Effect, Layer } from 'effect'
import * as PlatformError from 'effect/PlatformError'
import { posixSyncLock } from './lock-posix'
import { win32SyncLock } from './lock-win32'
import { SyncLock, type SyncLockShape } from './services'

/** Injectable platform implementations for tests and alternate hosts. */
export interface SyncLockPlatforms {
  readonly posix?: SyncLockShape
  readonly win32?: SyncLockShape
}

/**
 * Platform-selected kernel sync lock. Linux and macOS use their native flock,
 * Windows uses its named semaphore, and every other platform fails closed
 * before materialization.
 * @param platform - platform to select for; defaults to the running platform.
 * @param platforms - implementation overrides for tests.
 * @returns the sync lock layer.
 */
export function syncLockLayer(
  platform: NodeJS.Platform = process.platform,
  platforms: SyncLockPlatforms = {},
): Layer.Layer<SyncLockShape> {
  if (platform === 'linux' || platform === 'darwin') {
    return Layer.succeed(SyncLock, platforms.posix ?? posixSyncLock)
  }
  if (platform === 'win32') {
    return Layer.succeed(SyncLock, platforms.win32 ?? win32SyncLock)
  }
  return Layer.succeed(SyncLock, unsupportedSyncLock(platform))
}

function unsupportedSyncLock(platform: NodeJS.Platform): SyncLockShape {
  return {
    acquire: (lockPath) =>
      Effect.fail(
        PlatformError.systemError({
          _tag: 'Unknown',
          module: 'SyncLock',
          method: 'syncLock',
          pathOrDescriptor: lockPath,
          description: `kernel-backed profile locking is not supported on ${platform}`,
        }),
      ),
  }
}
