import { describe, expect, it } from 'vitest'
import { jsonIssues, patchIssues } from '../src/index'

const PLAN = { allowExpressionFlags: false } as const
const PLUGIN = { allowExpressionFlags: true, validateInsertedEntryFields: true } as const
const EXPRESSION_EXPECTATION = 'expected exactly { "$eedsh": { "expr": "<source>" } }'

describe('plan patch rules', () => {
  it('accepts targeted patches, groups, and inserted rows', () => {
    expect(
      patchIssues(
        {
          insert: [
            { id: 'row', name: 'row' },
            { id: 'group', group: true },
          ],
        },
        [],
        PLAN,
      ),
    ).toEqual([])
    expect(patchIssues({ id: 'row', name: 'row', group: true, disabled: null }, [], PLAN)).toEqual(
      [],
    )
  })

  it('requires an insert array or a non-empty id', () => {
    expect(patchIssues({ insert: {} }, [], PLAN)).toEqual([
      { path: ['insert'], message: 'insert must be an array of entries' },
    ])
    expect(patchIssues({}, [], PLAN)).toEqual([
      { path: [], message: 'patch needs a non-empty id or an insert list' },
    ])
    expect(patchIssues({ id: '  ' }, [], PLAN)).toEqual([
      { path: [], message: 'patch needs a non-empty id or an insert list' },
    ])
    expect(patchIssues({ id: 1 }, [], PLAN)).toEqual([
      { path: [], message: 'patch needs a non-empty id or an insert list' },
    ])
  })

  it('requires inserted entries to be JSON objects with a name or group marker', () => {
    expect(patchIssues({ insert: [null, 'row', []] }, [], PLAN)).toEqual([
      { path: ['insert', 0], message: 'inserted entry must be a JSON object' },
      { path: ['insert', 1], message: 'inserted entry must be a JSON object' },
      { path: ['insert', 2], message: 'inserted entry must be a JSON object' },
    ])
    expect(patchIssues({ insert: [{}] }, [], PLAN)).toEqual([
      { path: ['insert', 0], message: 'inserted entry needs a name or group: true' },
    ])
    expect(patchIssues({ insert: [{ disabled: true }] }, [], PLAN)).toEqual([
      { path: ['insert', 0], message: 'inserted entry needs a name or group: true' },
    ])
    expect(patchIssues({ insert: [{ group: false }] }, [], PLAN)).toEqual([
      { path: ['insert', 0], message: 'inserted entry needs a name or group: true' },
    ])
  })

  it('keeps inserted entry fields opaque in plan mode and prefixes paths', () => {
    expect(
      patchIssues({ insert: [{ name: 42, group: 'yes', disabled: 1 }] }, ['layers', 0], PLAN),
    ).toEqual([])
    expect(patchIssues({ id: 'row', disabled: 1 }, ['layers', 0], PLAN)).toEqual([
      { path: ['layers', 0, 'disabled'], message: 'disabled must be a boolean or null' },
    ])
  })

  it('rejects non-string names and non-boolean flags with the plan wording', () => {
    expect(patchIssues({ id: 'row', name: 42 }, [], PLAN)).toEqual([
      { path: ['name'], message: 'name must be a string' },
    ])
    expect(patchIssues({ id: 'row', group: 'yes' }, [], PLAN)).toEqual([
      { path: ['group'], message: 'group must be a boolean or null' },
    ])
    expect(patchIssues({ id: 'row', disabled: 1 }, [], PLAN)).toEqual([
      { path: ['disabled'], message: 'disabled must be a boolean or null' },
    ])
    expect(patchIssues({ id: 'row', disabled: { $eedsh: { expr: 'flag' } } }, [], PLAN)).toEqual([
      { path: ['disabled'], message: 'disabled must be a boolean or null' },
    ])
  })

  it('reports issues in patch field order', () => {
    expect(patchIssues({ insert: [{}], name: 42, group: 'yes', disabled: 1 }, [], PLAN)).toEqual([
      { path: ['insert', 0], message: 'inserted entry needs a name or group: true' },
      { path: ['name'], message: 'name must be a string' },
      { path: ['group'], message: 'group must be a boolean or null' },
      { path: ['disabled'], message: 'disabled must be a boolean or null' },
    ])
  })
})

describe('plugin bundle patch rules', () => {
  it('accepts inserted and targeted expression flags', () => {
    const flag = { $eedsh: { expr: 'process.platform !== "win32"' } }
    expect(
      patchIssues(
        {
          insert: [
            { id: 'row', name: 'row', disabled: flag },
            { id: 'group', group: true },
          ],
        },
        [0],
        PLUGIN,
      ),
    ).toEqual([])
    expect(patchIssues({ id: 'row', group: flag, disabled: flag }, [1], PLUGIN)).toEqual([])
  })

  it('requires each entry to be a JSON object', () => {
    expect(patchIssues(null, [2], PLUGIN)).toEqual([
      { path: [2], message: 'patch entry must be a JSON object' },
    ])
    expect(patchIssues([], [2], PLUGIN)).toEqual([
      { path: [2], message: 'patch entry must be a JSON object' },
    ])
  })

  it('validates inserted entry names and flags with the plugin wording', () => {
    expect(patchIssues({ insert: [{ name: 1, group: 'yes', disabled: 1 }] }, [0], PLUGIN)).toEqual([
      { path: [0, 'insert', 0, 'name'], message: 'name must be a string' },
      {
        path: [0, 'insert', 0, 'group'],
        message: 'group must be a boolean, null, or an expression node',
      },
      {
        path: [0, 'insert', 0, 'disabled'],
        message: 'disabled must be a boolean, null, or an expression node',
      },
    ])
  })

  it('leaves malformed expression values to the JSON walk', () => {
    const entry = { name: 'row', disabled: { $eedsh: { expr: 1 } } }
    expect(patchIssues({ insert: [entry] }, [0], PLUGIN)).toEqual([])
    expect(jsonIssues([{ insert: [entry] }])).toEqual([
      { path: [0, 'insert', 0, 'disabled'], message: EXPRESSION_EXPECTATION },
    ])
  })

  it('keeps the top-level field wording and order', () => {
    expect(patchIssues({ id: 'row', name: 42, group: 'yes', disabled: 1 }, [0], PLUGIN)).toEqual([
      { path: [0, 'name'], message: 'name must be a string' },
      {
        path: [0, 'group'],
        message: 'group must be a boolean, null, or an expression node',
      },
      {
        path: [0, 'disabled'],
        message: 'disabled must be a boolean, null, or an expression node',
      },
    ])
  })
})
