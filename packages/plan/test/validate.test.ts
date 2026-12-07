import { PLAN_FORMAT, PLAN_VERSION, type ProfilePlan, validatePlan } from '@eedsh/plan'
import * as Result from 'effect/Result'
import * as Schema from 'effect/Schema'
import * as SchemaIssue from 'effect/SchemaIssue'
import { describe, expect, it } from 'vitest'
import { layer, plan } from './support/plan'

const formatIssues = SchemaIssue.makeFormatterStandardSchemaV1()

function failureOf(value: unknown): Schema.SchemaError {
  const result = validatePlan(value)
  if (Result.isSuccess(result)) throw new Error('expected validation to fail')
  return result.failure
}

function successOf(value: unknown): ProfilePlan {
  const result = validatePlan(value)
  if (Result.isFailure(result)) throw new Error(result.failure.message)
  return result.success
}

function issuesOf(value: unknown) {
  return formatIssues(failureOf(value).issue).issues
}

describe('validatePlan', () => {
  it('returns a success value for a valid plan', () => {
    const result = validatePlan(plan())
    expect(Result.isSuccess(result)).toBe(true)
    const value = successOf(plan())
    expect(value.format).toBe(PLAN_FORMAT)
    expect(value.version).toBe(PLAN_VERSION)
    expect(value.profile.name).toBe('work')
  })

  it('fails with the native schema error', () => {
    const error = failureOf(plan({ version: 1 }))
    expect(Schema.isSchemaError(error)).toBe(true)
    expect(error).toBeInstanceOf(Error)
    expect(error._tag).toBe('SchemaError')
    expect(error.message.length).toBeGreaterThan(0)
    expect(SchemaIssue.isIssue(error.issue)).toBe(true)
  })

  it('reports located issues with the native message annotations', () => {
    const issues = issuesOf(plan({ layers: [layer('base', [{ insert: [{ id: 'row' }] }])] }))
    expect(issues.length).toBeGreaterThan(0)
    expect(issues.map((issue) => issue.path)).toContainEqual([
      'layers',
      0,
      'patches',
      0,
      'insert',
      0,
    ])
    for (const issue of issues) {
      expect(typeof issue.message).toBe('string')
      expect(issue.message.length).toBeGreaterThan(0)
    }
    expect(failureOf(plan({ version: 1 })).message).toContain('at [')
  })

  it('reports several violations together', () => {
    const error = failureOf(
      plan({
        version: 1,
        layers: [layer('Base')],
        packages: { '@eedsh/generated': 'link:./generated' },
      }),
    )
    const issues = formatIssues(error.issue).issues
    expect(issues.length).toBeGreaterThan(1)
    expect(error.message.split('\n').length).toBeGreaterThan(2)
  })

  it('rejects an undeclared field and identifies it', () => {
    const error = failureOf(plan({ unexpected: true }))
    expect(formatIssues(error.issue).issues.map((issue) => issue.path)).toContainEqual([
      'unexpected',
    ])
    expect(error.message).toContain('unexpected')
  })

  it('serializes through the native representation', () => {
    const error = failureOf(plan({ version: 1 }))
    expect(JSON.parse(JSON.stringify(error))).toEqual({
      _tag: 'SchemaError',
      message: error.message,
    })
  })

  it('returns a detached plan', () => {
    const config = { nested: { enabled: true } }
    const input = plan({ layers: [layer('base', [{ id: 'row', config }])] })
    const value = successOf(input)
    expect(value).not.toBe(input)
    expect(value.layers[0]?.patches[0]?.config).not.toBe(config)
    config.nested.enabled = false
    const detached = value.layers[0]?.patches[0]?.config as {
      nested: { enabled: boolean }
    }
    expect(detached.nested.enabled).toBe(true)
  })

  it('accepts version 2 and rejects version 1 and a dsh field', () => {
    expect(Result.isSuccess(validatePlan(plan()))).toBe(true)
    expect(Result.isFailure(validatePlan(plan({ version: 1 })))).toBe(true)
    expect(Result.isFailure(validatePlan(plan({ dsh: '0.2.3-alpha.4' })))).toBe(true)
  })

  it('accepts anonymous layers and duplicate legacy layer ids', () => {
    expect(Result.isSuccess(validatePlan(plan({ layers: [{ patches: [] }] })))).toBe(true)
    expect(Result.isSuccess(validatePlan(plan({ layers: [layer('base'), layer('base')] })))).toBe(
      true,
    )
    const issues = issuesOf(plan({ layers: [{ id: 42, patches: [] }] }))
    expect(issues.map((issue) => issue.path)).toContainEqual(['layers', 0, 'id'])
  })

  it('accepts a plan carrying sources and rejects an empty location', () => {
    const carrying = plan({
      sources: {
        '@scope/plugin': { from: 'file:///home/me/src/acme-bundle', prepare: [] },
      },
    })
    expect(Result.isSuccess(validatePlan(carrying))).toBe(true)
    expect(Result.isSuccess(validatePlan(plan()))).toBe(true)
    const issues = issuesOf(plan({ sources: { '@scope/plugin': { from: '', prepare: [] } } }))
    expect(issues.map((issue) => issue.path)).toContainEqual(['sources', '@scope/plugin', 'from'])
    const reserved = issuesOf(plan({ sources: { '@eedsh/generated': { from: 'x', prepare: [] } } }))
    expect(reserved.map((issue) => issue.path)).toContainEqual(['sources', '@eedsh/generated'])
    expect(reserved.some((issue) => /owned by the materializer/.test(issue.message ?? ''))).toBe(
      true,
    )
  })

  it('uses an empty path array for a root failure', () => {
    const issues = issuesOf('not-a-plan')
    expect(issues.length).toBeGreaterThan(0)
    expect(issues.map((issue) => issue.path)).toContainEqual([])
  })
})
