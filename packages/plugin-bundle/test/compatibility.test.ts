import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { checkBundlePatch, emitBundlePatch, loadPatchesYaml, type PatchEntry } from '../src/index'
import definition from './fixtures/plugin-bundle/cordis'

const fixture = join(import.meta.dirname, 'fixtures', 'plugin-bundle')
const artifactPath = join(fixture, 'cordis.patch.yml')

function fixtureManifest(): Record<string, any> {
  return JSON.parse(readFileSync(join(fixture, 'package.json'), 'utf8')) as Record<string, any>
}

function fixtureYaml(): string {
  return readFileSync(artifactPath, 'utf8')
}

function runtimeEedshDependencies(manifest: Record<string, any>): string[] {
  const groups = ['dependencies', 'peerDependencies']
  return groups
    .flatMap((group) => Object.keys(manifest[group] ?? {}))
    .filter((name) => name.startsWith('@eedsh/'))
}

function eedshManifestFields(manifest: Record<string, any>): string[] {
  const fields: string[] = []
  if ('eedsh' in manifest) fields.push('eedsh')
  if (manifest.dsh?.eedsh !== undefined) fields.push('dsh.eedsh')
  return fields
}

function couplingFindings(text: string): string[] {
  const findings: string[] = []
  if (text.includes('$eedsh')) findings.push('$eedsh node')
  if (text.includes('@eedsh/generated')) findings.push('generated bundle name')
  return findings
}

function insertedEntries(patches: readonly PatchEntry[]): PatchEntry[] {
  const entries: PatchEntry[] = []
  const visit = (entry: PatchEntry): void => {
    entries.push(entry)
    if (entry.group === true && Array.isArray(entry.config)) {
      for (const child of entry.config as PatchEntry[]) visit(child)
    }
  }
  for (const patch of patches) {
    if (Array.isArray(patch.insert)) for (const entry of patch.insert as PatchEntry[]) visit(entry)
  }
  return entries
}

describe('generated plugin compatibility', () => {
  it('regenerates the committed artifact byte for byte', () => {
    const emitted = emitBundlePatch(definition)
    if (emitted._tag === 'Failure') throw new Error(emitted.failure._tag)
    expect(fixtureYaml()).toBe(emitted.value)
    expect(checkBundlePatch(definition, artifactPath)._tag).toBe('Success')
  })

  it('keeps a standard DSH bundle manifest with no eedsh runtime dependency', () => {
    const manifest = fixtureManifest()
    expect(manifest.dsh?.bundle?.patch).toBe('./cordis.patch.yml')
    expect(manifest.files).toContain('cordis.patch.yml')
    expect(runtimeEedshDependencies(manifest)).toEqual([])
    expect(eedshManifestFields(manifest)).toEqual([])

    expect(runtimeEedshDependencies({ dependencies: { '@eedsh/plugin-bundle': '1.0.0' } })).toEqual(
      ['@eedsh/plugin-bundle'],
    )
    expect(runtimeEedshDependencies({ peerDependencies: { '@eedsh/bundle': '1.0.0' } })).toEqual([
      '@eedsh/bundle',
    ])
    expect(eedshManifestFields({ ...manifest, eedsh: {} })).toEqual(['eedsh'])
    expect(eedshManifestFields({ ...manifest, dsh: { ...manifest.dsh, eedsh: {} } })).toEqual([
      'dsh.eedsh',
    ])
  })

  it('emits only DSH patch data without eedsh coupling', () => {
    const text = fixtureYaml()
    expect(couplingFindings(text)).toEqual([])
    expect(
      couplingFindings(`${text}- id: extra\n  config:\n    $eedsh:\n      expr: extra\n`),
    ).toEqual(['$eedsh node'])
    expect(couplingFindings(`${text}- id: '@eedsh/generated'\n`)).toEqual(['generated bundle name'])
  })

  it('preserves rows, groups, presets, and expressions after parsing', () => {
    const parsed = loadPatchesYaml(fixtureYaml())
    if (parsed._tag === 'Failure') throw new Error(parsed.failure.message)
    const entries = insertedEntries(parsed.value)
    expect(entries.map((entry) => entry.id)).toEqual([
      'fixture-plugin',
      'fixture-tool',
      'fixture-group',
      'fixture-child',
      'fixture-preset',
    ])
    const tool = entries.find((entry) => entry.id === 'fixture-tool')
    expect(tool?.disabled).toEqual({ __jsExpr: "process.platform === 'win32'" })
    const group = entries.find((entry) => entry.id === 'fixture-group')
    expect(group).toMatchObject({ group: true, isolate: { fixture: true } })
    const preset = entries.find((entry) => entry.id === 'fixture-preset')
    expect(preset?.config).toMatchObject({ id: 'fixture-preset' })
    const override = parsed.value.at(-1)
    expect(override).toMatchObject({ id: 'fixture-plugin', config: { marker: 'fixture' } })
  })
})
