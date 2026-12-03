import { describe, expect, it } from 'vitest'
import type { BundlePatch, PatchEntry } from '../src/index'
import {
  BUNDLE_PATCH_HEADER,
  emitBundlePatch,
  emitPatchesYaml,
  formatFailure,
  isFailure,
  js,
  loadPatchesYaml,
} from '../src/index'

const patch: BundlePatch = [
  {
    insert: [
      { id: 'plugin', name: 'plugin' },
      {
        id: 'group',
        name: 'cordis:group',
        group: true,
        isolate: { label: true },
        config: [{ id: 'child', name: 'child', disabled: js('flag') }],
      },
    ],
  },
  { id: 'target', config: { value: js("ctx.get('x')") } },
]

function unwrap<T, E>(result: { _tag: 'Success'; value: T } | { _tag: 'Failure'; failure: E }): T {
  if (result._tag === 'Failure') {
    throw new Error(`expected a success, received ${JSON.stringify(result.failure)}`)
  }
  return result.value
}

describe('bundle patch YAML', () => {
  it('emits a top-level array with groups, isolate, and !!js scalars', () => {
    const text = unwrap(emitPatchesYaml(patch))
    expect(text.startsWith('- ')).toBe(true)
    expect(text).toContain('!!js')
    expect(text).not.toContain('$eedsh')
    expect(text).toContain('isolate:')
    expect(unwrap(loadPatchesYaml(text))).toEqual([
      {
        insert: [
          { id: 'plugin', name: 'plugin' },
          {
            id: 'group',
            name: 'cordis:group',
            group: true,
            isolate: { label: true },
            config: [{ id: 'child', name: 'child', disabled: { __jsExpr: 'flag' } }],
          },
        ],
      },
      { id: 'target', config: { value: { __jsExpr: "ctx.get('x')" } } },
    ])
  })

  it('preserves authored order', () => {
    const parsed = unwrap(loadPatchesYaml(unwrap(emitPatchesYaml(patch))))
    const first = parsed[0]?.insert as PatchEntry[]
    expect(first.map((entry) => entry.id)).toEqual(['plugin', 'group'])
    const group = first[1]
    if (group === undefined) throw new Error('expected the group entry')
    expect((group.config as PatchEntry[]).map((entry) => entry.id)).toEqual(['child'])
  })

  it('is deterministic and ends with exactly one newline', () => {
    const first = unwrap(emitBundlePatch(patch))
    const second = unwrap(emitBundlePatch(patch))
    expect(first).toBe(second)
    expect(first.endsWith('\n')).toBe(true)
    expect(first.endsWith('\n\n')).toBe(false)
  })

  it('starts a generated artifact with a header naming the TypeScript source', () => {
    const text = unwrap(emitBundlePatch(patch))
    expect(text.startsWith(BUNDLE_PATCH_HEADER)).toBe(true)
    expect(BUNDLE_PATCH_HEADER).toContain('Generated')
    expect(BUNDLE_PATCH_HEADER).toContain('TypeScript')
  })

  it('parses a raw !!js scalar into the Loader expression shape', () => {
    const parsed = unwrap(
      loadPatchesYaml("- id: row\n  disabled: !!js process.platform === 'win32'\n"),
    )
    expect(parsed).toEqual([{ id: 'row', disabled: { __jsExpr: "process.platform === 'win32'" } }])
  })

  it('recognizes only values carrying the serialized expression key', () => {
    const parsed = unwrap(loadPatchesYaml('- a: { __jsExpr: x }\n- b: { expr: x }\n'))
    expect(parsed).toEqual([{ a: { __jsExpr: 'x' } }, { b: { expr: 'x' } }])
  })

  it('keeps the JSON schema for every other value', () => {
    const parsed = unwrap(loadPatchesYaml("- a: 1\n  b: [true, null]\n  c: 'text'\n"))
    expect(parsed).toEqual([{ a: 1, b: [true, null], c: 'text' }])
  })

  it('locates a malformed expression node and writes no artifact', () => {
    const result = emitPatchesYaml([{ id: 'x', config: { value: { $eedsh: { expr: 1 } } } }])
    expect(isFailure(result)).toBe(true)
    if (isFailure(result)) {
      expect(result.failure._tag).toBe('MalformedExpression')
      expect(formatFailure(result.failure)).toContain('bundle[0].config.value')
    }
  })

  it('rejects a non-array YAML document', () => {
    const result = loadPatchesYaml('id: plugin\n')
    expect(isFailure(result)).toBe(true)
    if (isFailure(result)) expect(result.failure.message).toContain('top-level YAML array')
  })

  it('reports unreadable YAML syntax', () => {
    const result = loadPatchesYaml('- a: [1\n')
    expect(isFailure(result)).toBe(true)
    if (isFailure(result)) expect(result.failure.message).toContain('cannot parse YAML')
  })

  it('lets the permissive serializer emit data that strict validation rejects', () => {
    const planShaped = [{ insert: [{}] }]
    expect(emitPatchesYaml(planShaped)._tag).toBe('Success')
    const strict = emitBundlePatch(planShaped)
    expect(strict._tag).toBe('Failure')
    if (isFailure(strict)) expect(strict.failure._tag).toBe('InvalidBundlePatch')
  })
})
