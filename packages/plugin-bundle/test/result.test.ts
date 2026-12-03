import { describe, expect, it } from 'vitest'
import type { BundleFailure } from '../src/index'
import { fail, formatFailure, isFailure, isSuccess, succeed } from '../src/index'

function assertNever(value: never): never {
  throw new Error(`unexpected failure variant: ${JSON.stringify(value)}`)
}

function tagOf(failure: BundleFailure): string {
  switch (failure._tag) {
    case 'InvalidBundlePatch':
      return failure._tag
    case 'MalformedExpression':
      return failure._tag
    case 'InvalidYaml':
      return failure._tag
    case 'ArtifactMismatch':
      return failure._tag
    case 'ArtifactIoFailed':
      return failure._tag
    default:
      return assertNever(failure)
  }
}

describe('tagged results', () => {
  it('carries a value and the Success tag on success', () => {
    const result = succeed('yaml text')
    expect(result._tag).toBe('Success')
    expect(result.value).toBe('yaml text')
    expect(isSuccess(result)).toBe(true)
    expect(isFailure(result)).toBe(false)
  })

  it('carries the failure and the Failure tag on failure', () => {
    const result = fail({ _tag: 'InvalidYaml', message: 'bad yaml' } as const)
    expect(result._tag).toBe('Failure')
    expect(result.failure.message).toBe('bad yaml')
    expect(isFailure(result)).toBe(true)
    expect(isSuccess(result)).toBe(false)
  })

  it('narrows over the closed failure union exactly', () => {
    const failures: BundleFailure[] = [
      { _tag: 'InvalidBundlePatch', issues: [{ path: [0], message: 'bad' }] },
      { _tag: 'MalformedExpression', path: [0, 'config'] },
      { _tag: 'InvalidYaml', message: 'bad yaml' },
      { _tag: 'ArtifactMismatch', path: '/tmp/cordis.patch.yml', reason: 'missing' },
      { _tag: 'ArtifactMismatch', path: '/tmp/cordis.patch.yml', reason: 'stale', line: 3 },
      {
        _tag: 'ArtifactIoFailed',
        path: '/tmp/cordis.patch.yml',
        operation: 'write',
        cause: new Error('disk full'),
      },
    ]
    expect(failures.map(tagOf)).toEqual([
      'InvalidBundlePatch',
      'MalformedExpression',
      'InvalidYaml',
      'ArtifactMismatch',
      'ArtifactMismatch',
      'ArtifactIoFailed',
    ])
  })
})

describe('failure formatter', () => {
  it('renders the tag, every located validation path, and the reason', () => {
    const text = formatFailure({
      _tag: 'InvalidBundlePatch',
      issues: [
        { path: [0, 'insert', 1], message: 'name must be a string' },
        { path: [1, 'insert'], message: 'insert must be an array of entries' },
      ],
    })
    expect(text).toContain('InvalidBundlePatch')
    expect(text).toContain('bundle[0].insert[1]: name must be a string')
    expect(text).toContain('bundle[1].insert: insert must be an array of entries')
  })

  it('renders a malformed expression location', () => {
    const text = formatFailure({ _tag: 'MalformedExpression', path: [0, 'config', 'value'] })
    expect(text).toContain('MalformedExpression')
    expect(text).toContain('bundle[0].config.value')
  })

  it('renders a parse message', () => {
    expect(formatFailure({ _tag: 'InvalidYaml', message: 'cannot parse YAML: bad' })).toContain(
      'cannot parse YAML: bad',
    )
  })

  it('distinguishes a missing artifact from a stale one and names the line', () => {
    expect(
      formatFailure({ _tag: 'ArtifactMismatch', path: '/tmp/x.yml', reason: 'missing' }),
    ).toContain('does not exist')
    const stale = formatFailure({
      _tag: 'ArtifactMismatch',
      path: '/tmp/x.yml',
      reason: 'stale',
      line: 7,
    })
    expect(stale).toContain('is stale')
    expect(stale).toContain('line 7')
  })

  it('renders the platform cause and the failed operation', () => {
    const text = formatFailure({
      _tag: 'ArtifactIoFailed',
      path: '/tmp/x.yml',
      operation: 'write',
      cause: new Error('disk full'),
    })
    expect(text).toContain('ArtifactIoFailed')
    expect(text).toContain('/tmp/x.yml')
    expect(text).toContain('disk full')
  })
})
