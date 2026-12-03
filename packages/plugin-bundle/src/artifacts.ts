/**
 * File operations for a generated bundle patch: atomic write and drift
 * checking. Paths are resolved against the process working directory, so a
 * plugin build script can pass its package-relative `cordis.patch.yml`.
 * @module @eedsh/plugin-bundle/artifacts
 */
import { randomUUID } from 'node:crypto'
import { mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { basename, dirname, join, resolve } from 'node:path'
import { attempt } from './attempt'
import type {
  ArtifactIoFailed,
  ArtifactMismatch,
  InvalidBundlePatch,
  InvalidYaml,
  MalformedExpression,
} from './failure'
import type { BundlePatch } from './patch'
import { fail, isFailure, type Result, succeed } from './result'
import { emitBundlePatch } from './yaml'

/** The successful outcome of writing or checking an artifact. */
export interface BundlePatchCheck {
  /** The resolved file path. */
  readonly path: string
}

type EmissionFailure = InvalidBundlePatch | MalformedExpression | InvalidYaml

type WriteFailure = EmissionFailure | ArtifactIoFailed

type CheckFailure = WriteFailure | ArtifactMismatch

/** Platform rename errors that can clear up when a retry runs. */
const RETRYABLE = new Set(['EBUSY', 'EPERM', 'EACCES'])
const RETRY_LIMIT = 5
const RETRY_WAIT_MS = 50
const WAIT = new Int32Array(new SharedArrayBuffer(4))

function wait(milliseconds: number): void {
  Atomics.wait(WAIT, 0, 0, milliseconds)
}

function errorCode(cause: unknown): string | undefined {
  if (cause === null || typeof cause !== 'object') return undefined
  const code = (cause as { code?: unknown }).code
  return typeof code === 'string' ? code : undefined
}

function ioFailure(path: string, operation: 'read' | 'write', cause: unknown): ArtifactIoFailed {
  return { _tag: 'ArtifactIoFailed', path, operation, cause }
}

function renameWithRetry(from: string, to: string): Result<void, unknown> {
  for (let attemptIndex = 0; ; attemptIndex += 1) {
    const renamed = attempt(() => renameSync(from, to))
    if (!isFailure(renamed)) return succeed(undefined)
    const code = errorCode(renamed.failure)
    if (attemptIndex >= RETRY_LIMIT || code === undefined || !RETRYABLE.has(code)) {
      return fail(renamed.failure)
    }
    wait(RETRY_WAIT_MS)
  }
}

/** Find the first differing line for an actionable drift message. */
function firstDifferenceLine(expected: string, actual: string): number {
  const expectedLines = expected.split('\n')
  const actualLines = actual.split('\n')
  const limit = Math.max(expectedLines.length, actualLines.length)
  for (let index = 0; index < limit; index += 1) {
    if (expectedLines[index] !== actualLines[index]) return index + 1
  }
  return 1
}

/**
 * Write a bundle patch to a file atomically: a same-directory temporary file
 * is renamed over the target, so a failed write keeps the previous file.
 * @param patch - the bundle patch.
 * @param path - the target path, relative to the working directory or absolute.
 * @returns the resolved path, or the emission or platform failure.
 */
export function writeBundlePatch(
  patch: BundlePatch,
  path: string,
): Result<BundlePatchCheck, WriteFailure> {
  const content = emitBundlePatch(patch)
  if (isFailure(content)) return content
  const target = resolve(path)
  const directory = dirname(target)
  const made = attempt(() => mkdirSync(directory, { recursive: true }))
  if (isFailure(made)) return fail(ioFailure(target, 'write', made.failure))
  const temporary = join(directory, `.${basename(target)}.${process.pid}.${randomUUID()}.tmp`)
  const written = attempt(() => writeFileSync(temporary, content.value, 'utf8'))
  if (isFailure(written)) {
    attempt(() => rmSync(temporary, { force: true }))
    return fail(ioFailure(target, 'write', written.failure))
  }
  const renamed = renameWithRetry(temporary, target)
  if (isFailure(renamed)) {
    attempt(() => rmSync(temporary, { force: true }))
    return fail(ioFailure(target, 'write', renamed.failure))
  }
  return succeed({ path: target })
}

/**
 * Compare a bundle patch with an existing file without modifying it.
 * @param patch - the bundle patch.
 * @param path - the target path, relative to the working directory or absolute.
 * @returns the resolved path, or the drift or platform failure.
 */
export function checkBundlePatch(
  patch: BundlePatch,
  path: string,
): Result<BundlePatchCheck, CheckFailure> {
  const content = emitBundlePatch(patch)
  if (isFailure(content)) return content
  const target = resolve(path)
  const read = attempt(() => readFileSync(target, 'utf8'))
  if (isFailure(read)) {
    if (errorCode(read.failure) === 'ENOENT') {
      return fail({ _tag: 'ArtifactMismatch', path: target, reason: 'missing' })
    }
    return fail(ioFailure(target, 'read', read.failure))
  }
  if (read.value === content.value) return succeed({ path: target })
  return fail({
    _tag: 'ArtifactMismatch',
    path: target,
    reason: 'stale',
    line: firstDifferenceLine(content.value, read.value),
  })
}
