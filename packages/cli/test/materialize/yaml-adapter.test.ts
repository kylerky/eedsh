import type { PlanPatch } from '@eedsh/plan'
import { emitPatchesYaml as emitSharedPatchesYaml } from '@eedsh/plugin-bundle'
import * as Result from 'effect/Result'
import { describe, expect, it } from 'vitest'
import { emitPatchesYaml } from '../../src/materialize/yaml-adapter'

const planPatches: PlanPatch[] = [
  {
    insert: [
      {
        id: 'plugin',
        name: 'plugin',
        config: { value: { $eedsh: { expr: "ctx.get('x')" } } },
      },
    ],
  },
]

describe('shared YAML adapter', () => {
  it('emits the same bytes as the shared serializer', () => {
    const shared = emitSharedPatchesYaml(planPatches)
    expect(shared._tag).toBe('Success')
    if (shared._tag === 'Failure') throw new Error(shared.failure._tag)
    const adapted = emitPatchesYaml(planPatches)
    expect(Result.isSuccess(adapted)).toBe(true)
    if (Result.isFailure(adapted)) throw new Error(adapted.failure.message)
    expect(adapted.success).toBe(shared.value)
  })

  it('maps a malformed expression to the existing MalformedExpression defect', () => {
    const malformed: PlanPatch[] = [
      {
        insert: [
          {
            id: 'plugin',
            name: 'plugin',
            config: { value: { $eedsh: { expr: 1 } } },
          },
        ],
      },
    ]
    const adapted = emitPatchesYaml(malformed)
    expect(Result.isFailure(adapted)).toBe(true)
    if (Result.isFailure(adapted)) {
      expect(adapted.failure._tag).toBe('MalformedExpression')
      expect(adapted.failure.message).toContain('MalformedExpression')
      expect(adapted.failure.message).toContain('bundle[0].insert[0].config.value')
    }
  })

  it('keeps emitting a plan entry that strict validation would reject', () => {
    const adapted = emitPatchesYaml([{ insert: [{}] }])
    expect(Result.isSuccess(adapted)).toBe(true)
    if (Result.isSuccess(adapted)) expect(adapted.success).toContain('insert:')
  })
})
