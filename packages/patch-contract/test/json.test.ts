import { describe, expect, it } from 'vitest'
import { isExpressionNode, isExpressionValue, isPlainObject, jsonIssues } from '../src/index'

const EXPRESSION_EXPECTATION = 'expected exactly { "$eedsh": { "expr": "<source>" } }'

describe('plain-object guard', () => {
  it('accepts only objects with Object.prototype or null', () => {
    class Custom {}
    expect(isPlainObject({})).toBe(true)
    expect(isPlainObject(Object.create(null))).toBe(true)
    expect(isPlainObject([])).toBe(false)
    expect(isPlainObject(null)).toBe(false)
    expect(isPlainObject(new Date())).toBe(false)
    expect(isPlainObject(new Custom())).toBe(false)
    expect(isPlainObject(() => 1)).toBe(false)
  })
})

describe('expression predicates', () => {
  it('recognizes exactly the reserved expression node', () => {
    expect(isExpressionNode({ $eedsh: { expr: 'ctx.get("x")' } })).toBe(true)
    expect(isExpressionNode({ $eedsh: { expr: 'x' }, extra: true })).toBe(false)
    expect(isExpressionNode({ $eedsh: { expr: 'x', extra: true } })).toBe(false)
    expect(isExpressionNode({ $eedsh: { expr: 1 } })).toBe(false)
    expect(isExpressionNode({ $eedsh: null })).toBe(false)
    expect(isExpressionNode({ $eedsh: 'x' })).toBe(false)
    expect(isExpressionNode(new Date())).toBe(false)
  })

  it('recognizes any value carrying the reserved key as an expression value', () => {
    expect(isExpressionValue({ $eedsh: 1 })).toBe(true)
    expect(isExpressionValue({ $eedsh: { expr: 'x' } })).toBe(true)
    expect(isExpressionValue({ other: 1 })).toBe(false)
    expect(isExpressionValue(null)).toBe(false)
    expect(isExpressionValue([])).toBe(false)
    expect(isExpressionValue('$eedsh')).toBe(false)
  })
})

describe('JSON walker', () => {
  it('accepts every JSON value and a valid expression node', () => {
    const value = {
      text: 'x',
      count: 1,
      enabled: true,
      missing: null,
      list: [1, 'two', { nested: false }],
      expression: { $eedsh: { expr: 'ctx.get("x")' } },
    }
    expect(jsonIssues(value)).toEqual([])
  })

  it('reports malformed expression nodes at their location', () => {
    expect(jsonIssues({ $eedsh: { expr: 1 } })).toEqual([
      { path: [], message: EXPRESSION_EXPECTATION },
    ])
    expect(jsonIssues({ config: { value: { $eedsh: { expr: 'x' }, extra: true } } })).toEqual([
      { path: ['config', 'value'], message: EXPRESSION_EXPECTATION },
    ])
    expect(jsonIssues([{ $eedsh: 'not-a-node' }])).toEqual([
      { path: [0], message: EXPRESSION_EXPECTATION },
    ])
  })

  it('reports circular references without recursing forever', () => {
    const object: Record<string, unknown> = {}
    object.self = object
    expect(jsonIssues(object)).toEqual([{ path: ['self'], message: 'circular reference' }])

    const list: unknown[] = []
    list.push(list)
    expect(jsonIssues({ list })).toEqual([{ path: ['list', 0], message: 'circular reference' }])

    const child: Record<string, unknown> = {}
    const parent = { child }
    child.parent = parent
    expect(jsonIssues(parent)).toEqual([
      { path: ['child', 'parent'], message: 'circular reference' },
    ])
  })

  it('accepts repeated non-circular references', () => {
    const shared = { value: 1 }
    expect(jsonIssues({ first: shared, second: shared })).toEqual([])
  })

  it('reports non-finite numbers with the rendered value', () => {
    expect(jsonIssues({ value: Number.NaN })).toEqual([
      { path: ['value'], message: 'unsupported number NaN' },
    ])
    expect(jsonIssues({ value: Number.POSITIVE_INFINITY })).toEqual([
      { path: ['value'], message: 'unsupported number Infinity' },
    ])
    expect(jsonIssues({ value: Number.NEGATIVE_INFINITY })).toEqual([
      { path: ['value'], message: 'unsupported number -Infinity' },
    ])
  })

  it('reports unsupported primitive and object values at every path', () => {
    class CustomValue {}
    const symbol = Symbol('value')
    expect(jsonIssues({ value: undefined })).toEqual([
      { path: ['value'], message: 'unsupported undefined value' },
    ])
    expect(jsonIssues({ value: () => 1 })).toEqual([
      { path: ['value'], message: 'unsupported function value' },
    ])
    expect(jsonIssues({ value: symbol })).toEqual([
      { path: ['value'], message: 'unsupported symbol value' },
    ])
    expect(jsonIssues({ value: 1n })).toEqual([
      { path: ['value'], message: 'unsupported bigint value' },
    ])
    expect(jsonIssues({ nested: [{ value: new CustomValue() }] })).toEqual([
      { path: ['nested', 0, 'value'], message: 'unsupported object of type CustomValue' },
    ])
    expect(jsonIssues({ value: new Date() })).toEqual([
      { path: ['value'], message: 'unsupported object of type Date' },
    ])
  })

  it('reports issues in walk order', () => {
    expect(
      jsonIssues({
        first: Number.NaN,
        second: { third: undefined, fourth: () => 1 },
      }),
    ).toEqual([
      { path: ['first'], message: 'unsupported number NaN' },
      { path: ['second', 'third'], message: 'unsupported undefined value' },
      { path: ['second', 'fourth'], message: 'unsupported function value' },
    ])
  })
})
