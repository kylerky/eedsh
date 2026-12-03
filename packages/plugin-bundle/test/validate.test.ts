import { existsSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, describe, expect, it } from 'vitest'
import type { BundlePatch, BundlePatchIssue } from '../src/index'
import {
  defineBundlePatch,
  emitBundlePatch,
  formatFailure,
  formatPath,
  group,
  isFailure,
  js,
  writeBundlePatch,
} from '../src/index'

const directory = mkdtempSync(join(tmpdir(), 'eedsh-plugin-bundle-validate-'))

afterAll(() => {
  rmSync(directory, { recursive: true, force: true })
})

function issuesOf(patch: unknown): BundlePatchIssue[] {
  const result = emitBundlePatch(patch as BundlePatch)
  if (!isFailure(result)) throw new Error('expected the patch to be rejected')
  if (result.failure._tag !== 'InvalidBundlePatch') {
    throw new Error(`expected InvalidBundlePatch, received ${result.failure._tag}`)
  }
  return [...result.failure.issues]
}

function pathsOf(patch: unknown): string[] {
  return issuesOf(patch).map((issue) => formatPath(issue.path))
}

describe('bundle patch validation', () => {
  it('accepts inserted rows, groups, expressions, and unmatched targets', () => {
    const patch = [
      { insert: [{ id: 'row', name: 'row' }] },
      {
        insert: [
          group('group', { name: 'cordis:group', isolate: { g: true } }, [
            { id: 'child', name: 'child' },
          ]),
        ],
      },
      { id: 'missing-target', disabled: true },
      { id: 'expression', config: { value: js('flag') } },
    ]
    expect(emitBundlePatch(patch)._tag).toBe('Success')
  })

  it('rejects a non-array patch list', () => {
    const issues = issuesOf({ insert: [] })
    expect(issues).toContainEqual({
      path: [],
      message: 'bundle patch must be a top-level array',
    })
  })

  it('rejects a patch entry that is not an object', () => {
    expect(pathsOf([null])).toEqual(['bundle[0]'])
  })

  it('rejects a non-array insert', () => {
    const issues = issuesOf([{ insert: {} }])
    expect(issues).toContainEqual({
      path: [0, 'insert'],
      message: 'insert must be an array of entries',
    })
  })

  it('rejects an inserted entry without a name or group flag', () => {
    expect(pathsOf([{ insert: [{}] }])).toEqual(['bundle[0].insert[0]'])
    expect(pathsOf([{ insert: [{ disabled: true }] }])).toEqual(['bundle[0].insert[0]'])
  })

  it('rejects a targeted patch without an id', () => {
    expect(pathsOf([{ disabled: true }])).toEqual(['bundle[0]'])
    expect(pathsOf([{ id: '  ', disabled: true }])).toEqual(['bundle[0]'])
  })

  it('rejects invalid names, group flags, and disabled values', () => {
    expect(pathsOf([{ insert: [{ name: 1 }] }])).toEqual(['bundle[0].insert[0].name'])
    expect(pathsOf([{ insert: [{ name: 'x', group: 'yes' }] }])).toEqual([
      'bundle[0].insert[0].group',
    ])
    expect(pathsOf([{ id: 'x', disabled: 1 }])).toEqual(['bundle[0].disabled'])
  })

  it('rejects non-JSON values and malformed expression nodes', () => {
    class CustomValue {}
    expect(issuesOf([{ id: 'x', config: { fn: () => 1 } }])[0]?.message).toBe(
      'unsupported function value',
    )
    expect(issuesOf([{ id: 'x', config: { value: undefined } }])[0]?.message).toBe(
      'unsupported undefined value',
    )
    expect(issuesOf([{ id: 'x', config: { value: new CustomValue() } }])[0]?.message).toBe(
      'unsupported object of type CustomValue',
    )
    expect(
      issuesOf([{ id: 'x', config: { value: { $eedsh: { expr: 1 } } } }])[0]?.message,
    ).toContain('$eedsh')
    expect(
      issuesOf([{ id: 'x', config: { value: { $eedsh: { expr: 'x' }, extra: 1 } } }])[0]?.path,
    ).toEqual([0, 'config', 'value'])
  })

  it('rejects circular references', () => {
    const config: Record<string, unknown> = {}
    config.self = config
    const issues = issuesOf([{ id: 'x', config }])
    expect(issues).toContainEqual({ path: [0, 'config', 'self'], message: 'circular reference' })
  })

  it('rejects non-finite numbers', () => {
    expect(issuesOf([{ id: 'x', config: { value: Number.POSITIVE_INFINITY } }])[0]?.message).toBe(
      'unsupported number Infinity',
    )
  })

  it('renders each issue with its located path and reason', () => {
    const result = emitBundlePatch([{ insert: [{}] }] as BundlePatch)
    if (!isFailure(result)) throw new Error('expected the patch to be rejected')
    const text = formatFailure(result.failure)
    expect(text).toContain('InvalidBundlePatch')
    expect(text).toContain('bundle[0].insert[0]')
    expect(text).toContain('inserted entry needs a name or group: true')
  })

  it('accepts an unmatched override target because composition belongs to DSH', () => {
    const patch = defineBundlePatch((builder) => {
      builder.override('no-selected-bundle-provides-this-row', { enabled: true })
    })
    const result = emitBundlePatch(patch)
    expect(result._tag).toBe('Success')
    if (result._tag === 'Success')
      expect(result.value).toContain('no-selected-bundle-provides-this-row')
  })

  it('writes no file when validation fails', () => {
    const target = join(directory, 'invalid', 'cordis.patch.yml')
    const result = writeBundlePatch([{ insert: [{}] }], target)
    expect(isFailure(result)).toBe(true)
    if (isFailure(result)) expect(result.failure._tag).toBe('InvalidBundlePatch')
    expect(existsSync(target)).toBe(false)
  })
})
