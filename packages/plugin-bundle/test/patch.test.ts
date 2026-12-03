import { describe, expect, it } from 'vitest'
import * as api from '../src/index'

describe('bundle patch authoring', () => {
  it('builds an ordered patch list from every authoring method', () => {
    const patch = api.defineBundlePatch((builder) => {
      builder
        .insert({ id: 'a', name: 'a' })
        .insert([{ id: 'b', name: 'b' }])
        .override('c', { marker: true })
        .disable('d')
        .enable('e')
        .raw({ id: 'f', disabled: null })
    })

    expect(patch).toEqual([
      { insert: [{ id: 'a', name: 'a' }] },
      { insert: [{ id: 'b', name: 'b' }] },
      { id: 'c', config: { marker: true } },
      { id: 'd', disabled: true },
      { id: 'e', disabled: false },
      { id: 'f', disabled: null },
    ])
  })

  it('chains and preserves authored order', () => {
    const builder = new api.BundlePatchBuilder()
    const returned = builder
      .insert({ id: 'first', name: 'first' })
      .insert({ id: 'second', name: 'second' })
      .disable('second')
      .enable('second')

    expect(returned).toBe(builder)
    expect(builder.toJSON().map((entry) => entry.id ?? entry.insert)).toEqual([
      [{ id: 'first', name: 'first' }],
      [{ id: 'second', name: 'second' }],
      'second',
      'second',
    ])
  })

  it('builds plain JSON-compatible data', () => {
    const patch = api.defineBundlePatch((builder) => {
      builder.insert({ id: 'row', name: 'row', config: { nested: [1, true, null, 'x'] } })
    })
    expect(JSON.parse(JSON.stringify(patch))).toEqual(patch)
    expect(Array.isArray(patch)).toBe(true)
  })

  it('builds group entries with isolate and ordered children', () => {
    const child = { id: 'child-a', name: 'a' }
    const entry = api.group('group-row', { name: 'cordis:group', isolate: { label: true } }, [
      child,
      { id: 'child-b', name: 'b' },
    ])
    child.name = 'mutated'
    expect(entry).toEqual({
      id: 'group-row',
      name: 'cordis:group',
      group: true,
      isolate: { label: true },
      config: [
        { id: 'child-a', name: 'a' },
        { id: 'child-b', name: 'b' },
      ],
    })
  })

  it('builds a reserved expression node', () => {
    expect(api.js("ctx.get('profileContext')")).toEqual({
      $eedsh: { expr: "ctx.get('profileContext')" },
    })
  })

  it('does not expose profile or bundle lifecycle concepts', () => {
    for (const symbol of [
      'defineConfig',
      'bundle',
      'definePreset',
      'selectPreset',
      'generated',
      'package',
      'source',
      'row',
      'rows',
      'preset',
      'presets',
      'dshVersion',
      'LayerBuilder',
    ]) {
      expect(symbol in api, `the public surface must not export ${symbol}`).toBe(false)
    }
  })
})
