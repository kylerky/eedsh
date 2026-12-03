import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { afterAll, describe, expect, it } from 'vitest'
import type { BundlePatch } from '../src/index'
import {
  BUNDLE_PATCH_HEADER,
  checkBundlePatch,
  defineBundlePatch,
  emitBundlePatch,
  isFailure,
  isSuccess,
  writeBundlePatch,
} from '../src/index'

const directory = mkdtempSync(join(tmpdir(), 'eedsh-plugin-bundle-artifacts-'))

afterAll(() => {
  rmSync(directory, { recursive: true, force: true })
})

const patch = defineBundlePatch((builder) => {
  builder.insert({ id: 'plugin', name: 'plugin', config: { enabled: true } })
})

const changed: BundlePatch = defineBundlePatch((builder) => {
  builder.insert({ id: 'different', name: 'different' })
})

function emissionOf(value: BundlePatch): string {
  const result = emitBundlePatch(value)
  if (isFailure(result)) throw new Error(`expected the emission to succeed: ${result.failure._tag}`)
  return result.value
}

describe('bundle patch artifacts', () => {
  it('writes the exact emission and checks it without changing the file', () => {
    const path = join(directory, 'nested', 'cordis.patch.yml')
    const written = writeBundlePatch(patch, path)
    expect(isSuccess(written)).toBe(true)
    const content = readFileSync(path, 'utf8')
    expect(content).toBe(emissionOf(patch))
    expect(content.startsWith(BUNDLE_PATCH_HEADER)).toBe(true)

    const checked = checkBundlePatch(patch, path)
    expect(isSuccess(checked)).toBe(true)
    if (isSuccess(checked)) expect(checked.value.path).toBe(resolve(path))
    expect(readFileSync(path, 'utf8')).toBe(content)
  })

  it('reports a missing artifact and does not create it', () => {
    const path = join(directory, 'missing.yml')
    const result = checkBundlePatch(patch, path)
    expect(isFailure(result)).toBe(true)
    if (isFailure(result) && result.failure._tag === 'ArtifactMismatch') {
      expect(result.failure.reason).toBe('missing')
      expect(result.failure.path).toBe(resolve(path))
    } else {
      throw new Error('expected a missing ArtifactMismatch')
    }
    expect(existsSync(path)).toBe(false)
  })

  it('reports a stale artifact with the file and first differing line, and writes nothing', () => {
    const path = join(directory, 'stale.yml')
    writeBundlePatch(patch, path)
    const before = readFileSync(path, 'utf8')
    const result = checkBundlePatch(changed, path)
    expect(isFailure(result)).toBe(true)
    if (isFailure(result) && result.failure._tag === 'ArtifactMismatch') {
      expect(result.failure.reason).toBe('stale')
      expect(result.failure.path).toBe(resolve(path))
      expect(result.failure.line).toBeGreaterThan(0)
    } else {
      throw new Error('expected a stale ArtifactMismatch')
    }
    expect(readFileSync(path, 'utf8')).toBe(before)
  })

  it('preserves the previous artifact and removes the temporary file when the write fails', () => {
    const target = join(directory, 'blocked.yml')
    mkdirSync(target)
    const result = writeBundlePatch(patch, target)
    expect(isFailure(result)).toBe(true)
    if (isFailure(result)) {
      expect(result.failure._tag).toBe('ArtifactIoFailed')
      if (result.failure._tag === 'ArtifactIoFailed') {
        expect(result.failure.operation).toBe('write')
        expect(result.failure.path).toBe(resolve(target))
        expect(result.failure.cause).toBeInstanceOf(Error)
      }
    }
    expect(statSync(target).isDirectory()).toBe(true)
    const leftovers = readdirSync(directory).filter((name) => name.startsWith('.blocked.yml.'))
    expect(leftovers).toEqual([])
  })

  it('validates the patch before creating a file', () => {
    const target = join(directory, 'invalid.yml')
    const result = writeBundlePatch([{ insert: [{}] }], target)
    expect(isFailure(result)).toBe(true)
    if (isFailure(result)) expect(result.failure._tag).toBe('InvalidBundlePatch')
    expect(existsSync(target)).toBe(false)
  })

  it('reports a read failure with the platform cause', () => {
    const target = join(directory, 'read-failure.yml')
    mkdirSync(target)
    const result = checkBundlePatch(patch, target)
    expect(isFailure(result)).toBe(true)
    if (isFailure(result)) {
      expect(result.failure._tag).toBe('ArtifactIoFailed')
      if (result.failure._tag === 'ArtifactIoFailed') {
        expect(result.failure.operation).toBe('read')
        expect(result.failure.cause).toBeInstanceOf(Error)
      }
    }
  })
})
