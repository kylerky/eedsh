import { type ChildProcess, spawn } from 'node:child_process'
import { existsSync } from 'node:fs'
import { mkdir, mkdtemp, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { makePosixSyncLock, SyncLocked } from '@eedsh/system'
import { afterEach, describe, expect, it } from 'vitest'
import { failureOf } from './support/effect'
import { acquire, release } from './support/lock'

const tempRoot = join(process.cwd(), '.tmp')
const dirs: string[] = []
const children: ChildProcess[] = []

async function tempLockPath(): Promise<string> {
  await mkdir(tempRoot, { recursive: true })
  const dir = await mkdtemp(join(tempRoot, 'lock-crash-'))
  dirs.push(dir)
  return join(dir, 'state.lock')
}

/** Spawn a holder process that acquires the lock and never releases it. */
function spawnHolder(lockPath: string): Promise<ChildProcess> {
  const holder = fileURLToPath(new URL('./support/lock-holder.ts', import.meta.url))
  const child = spawn(process.execPath, ['--import', 'tsx', holder, lockPath], {
    cwd: fileURLToPath(new URL('..', import.meta.url)),
    stdio: ['ignore', 'pipe', 'pipe'],
  })
  children.push(child)
  return new Promise((resolve, reject) => {
    let out = ''
    child.stdout?.on('data', (chunk: Buffer) => {
      out += chunk.toString()
      if (out.includes('held')) resolve(child)
    })
    child.on('error', reject)
    child.on('exit', (code) => {
      reject(new Error(`holder exited early with code ${String(code)}`))
    })
  })
}

afterEach(async () => {
  for (const child of children.splice(0)) {
    if (child.exitCode === null) child.kill('SIGKILL')
  }
  await Promise.all(dirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })))
})

describe.skipIf(process.platform === 'win32')('kernel lock crash release', () => {
  it('rejects a contender while another process holds, then acquires after its crash', async () => {
    const lockPath = await tempLockPath()
    const child = await spawnHolder(lockPath)
    const lock = makePosixSyncLock()

    const error = await failureOf(lock.acquire(lockPath))
    expect(error).toBeInstanceOf(SyncLocked)
    expect(error.lockPath).toBe(lockPath)

    child.kill('SIGKILL')
    await new Promise((resolve) => child.on('exit', resolve))

    // No manual cleanup: the kernel released the lock when the holder died.
    expect(existsSync(lockPath)).toBe(true)
    const handle = await acquire(lock, lockPath)
    await release(handle)
  })
})
