import { join } from 'node:path'
import { Effect, Option } from 'effect'
import * as FileSystem from 'effect/FileSystem'
import { describe, expect, it } from 'vitest'
import {
  type DoctorFinding,
  type DoctorResult,
  doctor,
  doctorExitCode,
  formatDoctorReport,
} from '../src/doctor'
import { SUPPORTED_DSH_RANGE } from '../src/dsh'
import type { DiscoveredDshInstallation } from '../src/dsh-discovery'
import { sha256 } from '../src/internal/sha256'
import { readProfileManifest } from '../src/materialize/profile-manifest'
import {
  sourceCheckoutDir,
  sourceKey,
  sourceLinkSpec,
  sourceStatePath,
} from '../src/provision/source'
import {
  BUNDLE,
  failureOf,
  harness,
  MANIFEST_PATH,
  PROFILE_DIR,
  RECORD_PATH,
} from './support/materialize'
import { planOf } from './support/plan'
import { bundle, generated, insert, layer } from './support/plan-parts'

const LOCKFILE_PATH = join(PROFILE_DIR, 'pnpm-lock.yaml')

/** Lockfile text with the managed entries, optionally overridden. */
function lockfileText(options: { pluginSpecifier?: string; pluginVersion?: string } = {}): string {
  const specifier = options.pluginSpecifier ?? '1.0.0'
  const version = options.pluginVersion ?? '1.0.0'
  return `lockfileVersion: '9.0'
importers:
  .:
    dependencies:
      '@scope/plugin':
        specifier: ${specifier}
        version: ${version}
      '@eedsh/runtime':
        specifier: link:/repo/packages/runtime
        version: link:../../../repo/packages/runtime
      '@eedsh/generated':
        specifier: link:./.eedsh/generated
        version: link:.eedsh/generated
`
}

/** A plan whose managed package uses a semantic-version range. */
function rangePlan() {
  return planOf({
    name: 'work',
    bundles: [bundle(BUNDLE), generated()],
    layers: [layer('cli', [insert({ id: 'timer', name: '@deepseek-ai/cordis-plugin-timer' })])],
    packages: { '@scope/plugin': '^1.0.0' },
  })
}

/** A plan whose managed package uses a non-semver local-file specification. */
function filePlan() {
  return planOf({
    name: 'work',
    bundles: [bundle(BUNDLE), generated()],
    layers: [layer('cli', [insert({ id: 'timer', name: '@deepseek-ai/cordis-plugin-timer' })])],
    packages: { '@scope/plugin': 'file:../plugin' },
  })
}

function addInstalled(
  h: Awaited<ReturnType<typeof published>>,
  name: string,
  version: string,
): void {
  h.fs.files.set(
    join(PROFILE_DIR, 'node_modules', ...name.split('/'), 'package.json'),
    `${JSON.stringify({ name, version })}\n`,
  )
}

interface RuntimeStateOptions {
  pluginSpecifier?: string
  pluginVersion?: string
  pluginInstalledVersion?: string
  lockfile?: string
}

/** Write a lockfile and the installed packages a clean doctor run expects. */
function addRuntimeState(
  h: Awaited<ReturnType<typeof published>>,
  options: RuntimeStateOptions = {},
): void {
  h.fs.files.set(LOCKFILE_PATH, options.lockfile ?? lockfileText(options))
  addInstalled(
    h,
    '@scope/plugin',
    options.pluginInstalledVersion ?? options.pluginVersion ?? '1.0.0',
  )
  addInstalled(h, '@eedsh/runtime', '0.0.0')
  addInstalled(h, '@eedsh/generated', '0.0.0')
}

async function published(options: { range?: boolean; file?: boolean } = {}) {
  const h =
    options.file === true
      ? harness({ plan: filePlan() })
      : options.range === true
        ? harness({ plan: rangePlan() })
        : harness()
  await h.run()
  addRuntimeState(h)
  return h
}

function diagnose(
  fs: FileSystem.FileSystem,
  options: { dsh?: DiscoveredDshInstallation; dshHome?: string } = {},
): Promise<DoctorResult> {
  return Effect.runPromise(
    doctor({
      profileDir: PROFILE_DIR,
      dshHome: options.dshHome ?? '/dsh-home',
      ...(options.dsh === undefined ? {} : { dsh: options.dsh }),
    }).pipe(Effect.provideService(FileSystem.FileSystem, fs)),
  )
}

function installation(version: string): DiscoveredDshInstallation {
  return {
    version,
    installAnchor: '/opt/dsh/package.json',
    packageDir: '/opt/dsh',
    binPath: '/opt/dsh/lib/bin.js',
    launcher: '/opt/dsh/lib/bin.js',
    source: 'explicit',
  }
}

function finding(result: DoctorResult, check: string): DoctorFinding | undefined {
  return result.findings.find((item) => item.check === check)
}

function recordOf(h: Awaited<ReturnType<typeof published>>): {
  eedsh: {
    generationId: string
    planHash: string
    bundles: string[]
    packages: Record<string, string>
  }
} {
  return JSON.parse(h.fs.files.get(RECORD_PATH) ?? '{}')
}

function editRecord(
  h: Awaited<ReturnType<typeof published>>,
  edit: (record: ReturnType<typeof recordOf>) => void,
): void {
  const record = recordOf(h)
  edit(record)
  h.fs.files.set(RECORD_PATH, `${JSON.stringify(record, null, 2)}\n`)
}

function planPath(h: Awaited<ReturnType<typeof published>>): string {
  return join(PROFILE_DIR, '.eedsh', 'generated', 'plans', `${recordOf(h).eedsh.generationId}.json`)
}

describe('doctor provenance sidecar', () => {
  const PROVENANCE_PATH = join(PROFILE_DIR, '.eedsh', 'provenance.json')

  function sidecarFor(h: Awaited<ReturnType<typeof published>>, generationId?: string): string {
    return `${JSON.stringify(
      {
        format: 'eedsh/provenance',
        version: 1,
        generationId: generationId ?? recordOf(h).eedsh.generationId,
        groups: [],
      },
      null,
      2,
    )}\n`
  }

  it('reports no finding for a missing sidecar and keeps exit 0 under --strict', async () => {
    const h = await published()
    h.fs.files.delete(PROVENANCE_PATH)
    const result = await diagnose(h.fs.fs)
    expect(result.findings.some((item) => item.check === 'provenance')).toBe(false)
    expect(doctorExitCode(result, true)).toBe(0)
  })

  it('reports no finding for a malformed sidecar and keeps exit 0 under --strict', async () => {
    const h = await published()
    h.fs.files.set(PROVENANCE_PATH, '{ not a sidecar')
    const result = await diagnose(h.fs.fs)
    expect(result.findings.some((item) => item.check === 'provenance')).toBe(false)
    expect(doctorExitCode(result, true)).toBe(0)
  })

  it('reports no finding for a generation-mismatched sidecar', async () => {
    const h = await published()
    h.fs.files.set(PROVENANCE_PATH, sidecarFor(h, 'b'.repeat(64)))
    const result = await diagnose(h.fs.fs)
    expect(result.findings.some((item) => item.check === 'provenance')).toBe(false)
    expect(doctorExitCode(result, true)).toBe(0)
  })

  it('leaves a healthy profile with a sidecar unchanged', async () => {
    const h = await published()
    const before = await diagnose(h.fs.fs)
    h.fs.files.set(PROVENANCE_PATH, sidecarFor(h))
    const after = await diagnose(h.fs.fs)
    expect(after).toEqual(before)
    expect(after.errors).toBe(0)
    expect(doctorExitCode(after, true)).toBe(0)
  })
})

describe('doctor record checks', () => {
  it('reports a missing generation record as an error', async () => {
    const h = await published()
    h.fs.files.delete(RECORD_PATH)
    const result = await diagnose(h.fs.fs)
    expect(finding(result, 'record')).toMatchObject({
      severity: 'error',
      check: 'record',
      path: Option.some(RECORD_PATH),
    })
    expect(result.errors).toBe(1)
    expect(doctorExitCode(result, false)).toBe(1)
  })

  it('reports an unparseable generation record as an error', async () => {
    const h = await published()
    h.fs.files.set(RECORD_PATH, '{ not json')
    const result = await diagnose(h.fs.fs)
    expect(finding(result, 'record')).toMatchObject({ severity: 'error', check: 'record' })
    expect(finding(result, 'record')?.message).toContain('not valid JSON')
  })

  it('reports no record finding for a valid record', async () => {
    const h = await published()
    const result = await diagnose(h.fs.fs)
    expect(finding(result, 'record')).toBeUndefined()
  })
})

describe('doctor authoritative plan checks', () => {
  it('warns when the authoritative plan is missing', async () => {
    const h = await published()
    h.fs.files.delete(planPath(h))
    const result = await diagnose(h.fs.fs)
    const plan = finding(result, 'plan')
    expect(plan).toMatchObject({ severity: 'warning', check: 'plan' })
    expect(plan?.message).toContain('eedsh sync')
    expect(result.errors).toBe(0)
    expect(doctorExitCode(result, false)).toBe(0)
    expect(doctorExitCode(result, true)).toBe(1)
  })

  it('errors when the authoritative plan does not hash to the record', async () => {
    const h = await published()
    h.fs.files.set(planPath(h), '{"tampered":true}')
    const result = await diagnose(h.fs.fs)
    expect(finding(result, 'plan')).toMatchObject({ severity: 'error', check: 'plan' })
    expect(result.errors).toBeGreaterThan(0)
  })

  it('errors when the authoritative plan is not a valid plan', async () => {
    const h = await published()
    const content = '{"not":"a plan"}'
    h.fs.files.set(planPath(h), content)
    editRecord(h, (record) => {
      record.eedsh.planHash = sha256(content)
    })
    const result = await diagnose(h.fs.fs)
    const plan = finding(result, 'plan')
    expect(plan).toMatchObject({ severity: 'error', check: 'plan' })
    expect(plan?.message).toContain('not a valid profile plan')
  })
})

describe('doctor consistency checks', () => {
  it('errors when the record bundle order differs from the plan', async () => {
    const h = await published()
    editRecord(h, (record) => {
      record.eedsh.bundles = ['@deepseek-ai/dsh-base', '@eedsh/generated', '@eedsh/runtime']
    })
    const result = await diagnose(h.fs.fs)
    expect(finding(result, 'consistency')).toMatchObject({
      severity: 'error',
      check: 'consistency',
    })
  })

  it('errors when a record package specification differs from the plan', async () => {
    const h = await published()
    editRecord(h, (record) => {
      record.eedsh.packages['@scope/plugin'] = '9.9.9'
    })
    const result = await diagnose(h.fs.fs)
    expect(finding(result, 'consistency')).toMatchObject({
      severity: 'error',
      check: 'consistency',
    })
    expect(finding(result, 'consistency')?.message).toContain('@scope/plugin')
  })

  it('errors when the record lists a package the plan does not declare', async () => {
    const h = await published()
    editRecord(h, (record) => {
      record.eedsh.packages['@extra/plugin'] = '1.0.0'
    })
    const result = await diagnose(h.fs.fs)
    expect(finding(result, 'consistency')).toMatchObject({
      severity: 'error',
      check: 'consistency',
    })
    expect(finding(result, 'consistency')?.message).toContain('@extra/plugin')
  })

  it('warns when the plan mirror is missing or different', async () => {
    const h = await published()
    const mirrorPath = join(PROFILE_DIR, '.eedsh', 'plan.json')
    h.fs.files.delete(mirrorPath)
    const missing = await diagnose(h.fs.fs)
    expect(finding(missing, 'mirror')).toMatchObject({ severity: 'warning', check: 'mirror' })

    h.fs.files.set(mirrorPath, '{"different":true}\n')
    const different = await diagnose(h.fs.fs)
    expect(finding(different, 'mirror')).toMatchObject({ severity: 'warning', check: 'mirror' })
    expect(finding(different, 'mirror')?.message).toContain('eedsh sync')
  })

  it('reports no mirror finding for a matching mirror', async () => {
    const h = await published()
    const result = await diagnose(h.fs.fs)
    expect(finding(result, 'mirror')).toBeUndefined()
  })
})

describe('doctor manifest checks', () => {
  function editManifest(
    h: Awaited<ReturnType<typeof published>>,
    edit: (manifest: Record<string, unknown>) => void,
  ): string {
    const manifest = JSON.parse(h.fs.files.get(MANIFEST_PATH) ?? '{}') as Record<string, unknown>
    edit(manifest)
    const content = `${JSON.stringify(manifest, null, 2)}\n`
    h.fs.files.set(MANIFEST_PATH, content)
    return content
  }

  it('errors when a managed dependency was removed by hand', async () => {
    const h = await published()
    editManifest(h, (manifest) => {
      const dependencies = manifest.dependencies as Record<string, string>
      delete dependencies['@scope/plugin']
    })
    const result = await diagnose(h.fs.fs)
    expect(finding(result, 'manifest')).toMatchObject({ severity: 'error', check: 'manifest' })
    expect(finding(result, 'manifest')?.message).toContain('@scope/plugin')
    expect(doctorExitCode(result, false)).toBe(1)
  })

  it('errors when the managed bundles are out of recorded order', async () => {
    const h = await published()
    editManifest(h, (manifest) => {
      const dsh = manifest.dsh as { profile: { bundles: string[] } }
      dsh.profile.bundles = ['@eedsh/runtime', '@eedsh/generated', '@deepseek-ai/dsh-base']
    })
    const result = await diagnose(h.fs.fs)
    expect(finding(result, 'manifest')).toMatchObject({ severity: 'error', check: 'manifest' })
    expect(finding(result, 'manifest')?.message).toContain('managed bundles')
  })

  it('warns about managed duplicates in devDependencies without editing them', async () => {
    const h = await published()
    const content = editManifest(h, (manifest) => {
      manifest.devDependencies = { '@scope/plugin': '1.0.0' }
    })
    const result = await diagnose(h.fs.fs)
    const dependencies = finding(result, 'dependencies')
    expect(dependencies).toMatchObject({ severity: 'warning', check: 'dependencies' })
    expect(dependencies?.message).toContain('@scope/plugin')
    expect(dependencies?.message).toContain('devDependencies')
    expect(h.fs.files.get(MANIFEST_PATH)).toBe(content)
  })

  it('warns about overrides that name a managed package', async () => {
    const h = await published()
    editManifest(h, (manifest) => {
      manifest.pnpm = { overrides: { '@scope/plugin': '1.0.0' } }
    })
    const result = await diagnose(h.fs.fs)
    const dependencies = finding(result, 'dependencies')
    expect(dependencies).toMatchObject({ severity: 'warning', check: 'dependencies' })
    expect(dependencies?.message).toContain('resolved version may differ')
  })

  it('names an unreadable dependency entry', async () => {
    const h = await published()
    editManifest(h, (manifest) => {
      manifest.devDependencies = { '@scope/tool': 1 }
    })
    const result = await diagnose(h.fs.fs)
    const item = finding(result, 'dependencies')
    expect(item).toMatchObject({ severity: 'warning', check: 'dependencies' })
    expect(item?.message).toContain('@scope/tool')
    expect(item?.message).toContain('devDependencies')
    expect(item?.message).toContain('not a package specification')
  })

  it('reports the same invalid reason materialization reports', async () => {
    const h = await published()
    h.fs.files.set(MANIFEST_PATH, '[]\n')
    const result = await diagnose(h.fs.fs)
    const read = await Effect.runPromise(readProfileManifest(MANIFEST_PATH, h.fs.fs))
    if (read._tag !== 'invalid') throw new Error('expected an invalid manifest')
    expect(read.reason).toBe('not-an-object')
    expect(finding(result, 'manifest')?.message).toBe(`${read.detail}; run "eedsh sync"`)
    const error = failureOf(await h.runExit())
    expect(error).toMatchObject({ _tag: 'ProfileManifestInvalid', reason: read.reason })
  })
})

describe('doctor scaffolding checks', () => {
  it('warns when a scaffolding file is missing', async () => {
    const h = await published()
    h.fs.files.delete(join(PROFILE_DIR, 'cordis.yml'))
    const result = await diagnose(h.fs.fs)
    expect(finding(result, 'scaffolding')).toMatchObject({
      severity: 'warning',
      check: 'scaffolding',
    })
    expect(finding(result, 'scaffolding')?.message).toContain('cordis.yml')
  })

  it('reports no scaffolding finding for a complete profile', async () => {
    const h = await published()
    const result = await diagnose(h.fs.fs)
    expect(finding(result, 'scaffolding')).toBeUndefined()
  })
})

describe('doctor lockfile checks', () => {
  it('accepts a v9 lockfile with a root importer', async () => {
    const h = await published()
    const result = await diagnose(h.fs.fs)
    expect(finding(result, 'lockfile')).toBeUndefined()
  })

  it('accepts a single non-root importer', async () => {
    const h = await published()
    h.fs.files.set(LOCKFILE_PATH, lockfileText().replace('  .:', `  ${PROFILE_DIR}:`))
    const result = await diagnose(h.fs.fs)
    expect(finding(result, 'lockfile')).toBeUndefined()
  })

  it('errors when the lockfile is missing', async () => {
    const h = await published()
    h.fs.files.delete(LOCKFILE_PATH)
    const result = await diagnose(h.fs.fs)
    expect(finding(result, 'lockfile')).toMatchObject({
      severity: 'error',
      check: 'lockfile',
      path: Option.some(LOCKFILE_PATH),
    })
    expect(finding(result, 'lockfile')?.message).toContain('cannot be verified')
    expect(doctorExitCode(result, false)).toBe(1)
  })

  it('errors when a managed package is missing from the importer', async () => {
    const h = await published()
    h.fs.files.set(
      LOCKFILE_PATH,
      `lockfileVersion: '9.0'
importers:
  .:
    dependencies:
      '@eedsh/runtime':
        specifier: link:/repo/packages/runtime
      '@eedsh/generated':
        specifier: link:./.eedsh/generated
`,
    )
    const result = await diagnose(h.fs.fs)
    expect(finding(result, 'lockfile')).toMatchObject({ severity: 'error', check: 'lockfile' })
    expect(finding(result, 'lockfile')?.message).toContain('@scope/plugin')
  })

  it('warns when the lockfile specifier differs from the record', async () => {
    const h = await published()
    h.fs.files.set(LOCKFILE_PATH, lockfileText({ pluginSpecifier: '^1.0.0' }))
    const result = await diagnose(h.fs.fs)
    expect(finding(result, 'lockfile')).toMatchObject({ severity: 'warning', check: 'lockfile' })
    expect(finding(result, 'lockfile')?.message).toContain('^1.0.0')
    expect(result.errors).toBe(0)
  })

  it('errors when the resolved version is outside the recorded range', async () => {
    const h = await published()
    addRuntimeState(h, { pluginVersion: '2.0.0', pluginInstalledVersion: '2.0.0' })
    const result = await diagnose(h.fs.fs)
    expect(finding(result, 'lockfile')).toMatchObject({ severity: 'error', check: 'lockfile' })
    expect(finding(result, 'lockfile')?.message).toContain('2.0.0')
  })

  it('errors on an unsupported lockfile version', async () => {
    const h = await published()
    h.fs.files.set(
      LOCKFILE_PATH,
      lockfileText().replace("lockfileVersion: '9.0'", "lockfileVersion: '8.0'"),
    )
    const result = await diagnose(h.fs.fs)
    expect(finding(result, 'lockfile')).toMatchObject({ severity: 'error', check: 'lockfile' })
    expect(finding(result, 'lockfile')?.message).toContain('cannot be verified')
  })

  it('reports a missing root importer when importers is not a record', async () => {
    const h = await published()
    h.fs.files.set(LOCKFILE_PATH, ["lockfileVersion: '9.0'", 'importers: []', ''].join('\n'))
    const result = await diagnose(h.fs.fs)
    expect(finding(result, 'lockfile')).toMatchObject({ severity: 'error', check: 'lockfile' })
    expect(finding(result, 'lockfile')?.message).toBe(
      'the lockfile has no root importer, so the installed state cannot be verified; run "eedsh sync"',
    )
  })

  it('reports managed packages missing when importer dependencies is not a record', async () => {
    const h = await published()
    h.fs.files.set(
      LOCKFILE_PATH,
      ["lockfileVersion: '9.0'", 'importers:', '  .:', "    dependencies: 'not-a-record'", ''].join(
        '\n',
      ),
    )
    const result = await diagnose(h.fs.fs)
    const name = Object.keys(recordOf(h).eedsh.packages)[0]
    expect(finding(result, 'lockfile')).toMatchObject({ severity: 'error', check: 'lockfile' })
    expect(finding(result, 'lockfile')?.message).toBe(
      `managed package ${name} is missing from the lockfile root importer; run "eedsh sync"`,
    )
  })

  it('treats a non-object dependency entry as an empty entry', async () => {
    const h = await published()
    h.fs.files.set(
      LOCKFILE_PATH,
      [
        "lockfileVersion: '9.0'",
        'importers:',
        '  .:',
        '    dependencies:',
        "      '@scope/plugin': not-an-entry",
        "      '@eedsh/runtime':",
        '        specifier: link:/repo/packages/runtime',
        "      '@eedsh/generated':",
        '        specifier: link:./.eedsh/generated',
        '',
      ].join('\n'),
    )
    const result = await diagnose(h.fs.fs)
    expect(finding(result, 'lockfile')).toMatchObject({ severity: 'error', check: 'lockfile' })
    expect(finding(result, 'lockfile')?.message).toBe(
      'the lockfile has no resolved version for @scope/plugin; run "eedsh sync"',
    )
  })

  it('keeps a valid version when the specifier is malformed', async () => {
    const h = await published()
    h.fs.files.set(
      LOCKFILE_PATH,
      [
        "lockfileVersion: '9.0'",
        'importers:',
        '  .:',
        '    dependencies:',
        "      '@scope/plugin':",
        '        specifier: 42',
        '        version: 1.0.0',
        "      '@eedsh/runtime':",
        '        specifier: link:/repo/packages/runtime',
        "      '@eedsh/generated':",
        '        specifier: link:./.eedsh/generated',
        '',
      ].join('\n'),
    )
    const result = await diagnose(h.fs.fs)
    expect(finding(result, 'lockfile')).toBeUndefined()
    expect(result.errors).toBe(0)
    expect(result.warnings).toBe(0)
  })
})

describe('doctor installed checks', () => {
  it('accepts a clean installation', async () => {
    const h = await published()
    const result = await diagnose(h.fs.fs)
    expect(finding(result, 'installed')).toBeUndefined()
    expect(result.findings).toEqual([])
  })

  it('errors when a managed package is not installed', async () => {
    const h = await published()
    h.fs.files.delete(join(PROFILE_DIR, 'node_modules', '@scope', 'plugin', 'package.json'))
    const result = await diagnose(h.fs.fs)
    const installed = finding(result, 'installed')
    expect(installed).toMatchObject({ severity: 'error', check: 'installed' })
    expect(installed?.message).toContain('@scope/plugin')
    expect(doctorExitCode(result, false)).toBe(1)
  })

  it('errors when the installed version differs from the lockfile', async () => {
    const h = await published()
    addInstalled(h, '@scope/plugin', '1.2.0')
    const result = await diagnose(h.fs.fs)
    const installed = finding(result, 'installed')
    expect(installed).toMatchObject({ severity: 'error', check: 'installed' })
    expect(installed?.message).toContain('1.2.0')
    expect(installed?.message).toContain('1.0.0')
  })

  it('accepts an installed version inside the recorded range', async () => {
    const h = await published({ range: true })
    addRuntimeState(h, {
      pluginSpecifier: '^1.0.0',
      pluginVersion: '1.4.0',
      pluginInstalledVersion: '1.4.0',
    })
    const result = await diagnose(h.fs.fs)
    expect(finding(result, 'installed')).toBeUndefined()
    expect(result.findings).toEqual([])
  })

  it('reports no installed finding for a link specification', async () => {
    const h = await published()
    const result = await diagnose(h.fs.fs)
    expect(result.errors).toBe(0)
    expect(result.findings.filter((item) => item.check === 'installed')).toEqual([])
    expect(doctorExitCode(result, false)).toBe(0)
  })

  it('reports no installed finding for a file specification', async () => {
    const h = await published({ file: true })
    h.fs.files.set(
      LOCKFILE_PATH,
      lockfileText({ pluginSpecifier: 'file:../plugin', pluginVersion: 'file:../plugin' }),
    )
    addInstalled(h, '@scope/plugin', '0.0.0')
    const result = await diagnose(h.fs.fs)
    expect(result.findings.filter((item) => item.check === 'installed')).toEqual([])
    expect(result.errors).toBe(0)
    expect(doctorExitCode(result, false)).toBe(0)
  })
})

describe('doctor report and exit status', () => {
  it('reports a clean summary for a valid profile', async () => {
    const h = await published()
    const result = await diagnose(h.fs.fs)
    expect(result.findings).toEqual([])
    expect(formatDoctorReport(result)).toEqual(['clean: 0 errors, 0 warnings'])
    expect(doctorExitCode(result, false)).toBe(0)
    expect(doctorExitCode(result, true)).toBe(0)
  })

  it('prints errors before warnings and ends with a summary', async () => {
    const h = await published()
    h.fs.files.delete(planPath(h))
    h.fs.files.delete(join(PROFILE_DIR, 'cordis.yml'))
    const manifest = JSON.parse(h.fs.files.get(MANIFEST_PATH) ?? '{}') as {
      dependencies: Record<string, string>
    }
    delete manifest.dependencies['@scope/plugin']
    h.fs.files.set(MANIFEST_PATH, `${JSON.stringify(manifest, null, 2)}\n`)

    const result = await diagnose(h.fs.fs)
    const lines = formatDoctorReport(result)
    expect(lines.at(-1)).toBe('1 error, 2 warnings')
    expect(lines[0]?.startsWith('error: manifest:')).toBe(true)
    expect(lines[1]?.startsWith('warning: plan:')).toBe(true)
    expect(lines[2]?.startsWith('warning: scaffolding:')).toBe(true)
    expect(doctorExitCode(result, false)).toBe(1)
  })

  it('omits the location for a finding with no path', () => {
    const result: DoctorResult = {
      findings: [
        {
          severity: 'error',
          check: 'record',
          message: 'boom',
          path: Option.none(),
        },
      ],
      errors: 1,
      warnings: 0,
    }
    expect(formatDoctorReport(result)).toEqual(['error: record: boom', '1 error, 0 warnings'])
  })

  it('exits 0 with warnings unless strict is set', async () => {
    const h = await published()
    h.fs.files.delete(planPath(h))
    const result = await diagnose(h.fs.fs)
    expect(result.errors).toBe(0)
    expect(result.warnings).toBeGreaterThan(0)
    expect(doctorExitCode(result, false)).toBe(0)
    expect(doctorExitCode(result, true)).toBe(1)
  })
})

describe('doctor is read-only', () => {
  it('changes no file and takes no lock', async () => {
    const h = await published()
    const files = new Map(h.fs.files)
    const writes = [...h.fs.writeOrder]
    const renames = [...h.fs.renameOrder]
    await diagnose(h.fs.fs)
    expect(new Map(h.fs.files)).toEqual(files)
    expect(h.fs.writeOrder).toEqual(writes)
    expect(h.fs.renameOrder).toEqual(renames)
  })
})

describe('doctor snapshot checks', () => {
  it('errors when a sync publishes during diagnosis', async () => {
    const h = await published()
    const original = h.fs.files.get(RECORD_PATH) ?? '{}'
    const changed = JSON.parse(original) as { eedsh: { generationId: string } }
    changed.eedsh.generationId = 'f'.repeat(64)
    const changedText = JSON.stringify(changed)
    let reads = 0
    const flaky: FileSystem.FileSystem = {
      ...h.fs.fs,
      readFileString: (path) => {
        if (path === RECORD_PATH) {
          reads += 1
          return Effect.succeed(reads > 1 ? changedText : original)
        }
        return h.fs.fs.readFileString(path)
      },
    }
    const result = await diagnose(flaky)
    expect(finding(result, 'snapshot')).toMatchObject({ severity: 'error', check: 'snapshot' })
    expect(finding(result, 'snapshot')?.message).toContain('changed during diagnosis')
    expect(doctorExitCode(result, false)).toBe(1)
  })

  it('errors when the record becomes unreadable during diagnosis', async () => {
    const h = await published()
    const original = h.fs.files.get(RECORD_PATH) ?? '{}'
    let reads = 0
    const flaky: FileSystem.FileSystem = {
      ...h.fs.fs,
      readFileString: (path) => {
        if (path === RECORD_PATH) {
          reads += 1
          return Effect.succeed(reads > 1 ? '{ broken' : original)
        }
        return h.fs.fs.readFileString(path)
      },
    }
    const result = await diagnose(flaky)
    expect(finding(result, 'snapshot')).toMatchObject({ severity: 'error', check: 'snapshot' })
  })
})
describe('doctor DSH provenance and drift', () => {
  it('reports the discovered path and version without a finding when clean', async () => {
    const h = await published()
    const result = await diagnose(h.fs.fs, { dsh: installation('0.2.3-alpha.4') })
    expect(result.dsh).toEqual({
      version: '0.2.3-alpha.4',
      installAnchor: '/opt/dsh/package.json',
      supported: true,
    })
    expect(result.findings.some((item) => item.check === 'dsh')).toBe(false)
    expect(doctorExitCode(result, true)).toBe(0)
  })

  it('reports an unsupported discovered version as an error naming the range', async () => {
    const h = await published()
    const result = await diagnose(h.fs.fs, { dsh: installation('0.3.0') })
    const finding = result.findings.find((item) => item.check === 'dsh')
    expect(finding?.severity).toBe('error')
    expect(finding?.message).toContain('0.3.0')
    expect(finding?.message).toContain(SUPPORTED_DSH_RANGE)
    expect(doctorExitCode(result, false)).toBe(1)
  })

  it('warns about record drift and recommends eedsh sync', async () => {
    const h = await published()
    const result = await diagnose(h.fs.fs, { dsh: installation('0.2.3-alpha.5') })
    const finding = result.findings.find((item) => item.check === 'dsh')
    expect(finding?.severity).toBe('warning')
    expect(finding?.message).toContain('0.2.3-alpha.4')
    expect(finding?.message).toContain('0.2.3-alpha.5')
    expect(finding?.message).toContain('eedsh sync')
    expect(doctorExitCode(result, false)).toBe(0)
    expect(doctorExitCode(result, true)).toBe(1)
  })

  it('reports no DSH finding when no installation is supplied', async () => {
    const h = await published()
    const result = await diagnose(h.fs.fs)
    expect(result.dsh).toBeUndefined()
    expect(result.findings.some((item) => item.check === 'dsh')).toBe(false)
    expect(doctorExitCode(result, true)).toBe(0)
  })

  it('reports a version-1 authoritative plan instead of reading it', async () => {
    const h = await published()
    const content = JSON.stringify({
      format: 'eedsh/profile-plan',
      version: 1,
      dsh: '0.2.3-alpha.4',
    })
    h.fs.files.set(planPath(h), content)
    editRecord(h, (record) => {
      record.eedsh.planHash = sha256(content)
    })
    const result = await diagnose(h.fs.fs)
    const finding = result.findings.find((item) => item.check === 'plan')
    expect(finding?.severity).toBe('error')
    expect(finding?.message).toContain('version 2')
    expect(finding?.message).toContain('eedsh sync')
  })

  it('prints provenance before the findings in the report', async () => {
    const h = await published()
    const result = await diagnose(h.fs.fs, { dsh: installation('0.2.3-alpha.4') })
    const lines = formatDoctorReport(result)
    expect(lines[0]).toContain('0.2.3-alpha.4')
    expect(lines[0]).toContain('/opt/dsh/package.json')
  })
})

describe('doctor source checks', () => {
  const DSH_HOME = '/dsh-home'
  const SOURCE_NAME = '@scope/source-bundle'
  const SOURCE_DECLARATION = {
    from: 'https://example.test/acme/source-bundle.git',
    ref: 'main',
    prepare: [],
  }
  const SOURCE_KEY = sourceKey(SOURCE_DECLARATION)
  const CHECKOUT_DIR = sourceCheckoutDir(DSH_HOME, SOURCE_KEY)
  const SOURCE_STATE = sourceStatePath(DSH_HOME, SOURCE_KEY)
  const LINK_SPEC = sourceLinkSpec(CHECKOUT_DIR)
  const HEAD_COMMIT = 'a'.repeat(40)

  function sourcePlan() {
    return planOf({
      name: 'work',
      bundles: [bundle(BUNDLE), generated()],
      layers: [layer('cli', [insert({ id: 'timer', name: '@deepseek-ai/cordis-plugin-timer' })])],
      packages: { '@scope/plugin': '1.0.0' },
      sources: { [SOURCE_NAME]: SOURCE_DECLARATION },
    })
  }

  function sourceLockfile(spec: string): string {
    return `lockfileVersion: '9.0'
importers:
  .:
    dependencies:
      '@scope/plugin':
        specifier: 1.0.0
        version: 1.0.0
      '@scope/source-bundle':
        specifier: ${spec}
      '@eedsh/runtime':
        specifier: link:/repo/packages/runtime
      '@eedsh/generated':
        specifier: link:./.eedsh/generated
`
  }

  async function publishedSource(options: { headCommit?: string } = {}) {
    const h = harness({
      plan: sourcePlan(),
      directories: [
        CHECKOUT_DIR,
        join(CHECKOUT_DIR, 'lib'),
        join(CHECKOUT_DIR, '.git'),
        join(CHECKOUT_DIR, '.git', 'refs', 'heads'),
      ],
      files: {
        [join(CHECKOUT_DIR, 'package.json')]:
          `${JSON.stringify({ name: SOURCE_NAME, main: './lib/index.js' })}\n`,
        [join(CHECKOUT_DIR, 'lib', 'index.js')]: 'export {}\n',
        [join(CHECKOUT_DIR, '.git', 'HEAD')]: 'ref: refs/heads/main\n',
        [join(CHECKOUT_DIR, '.git', 'refs', 'heads', 'main')]:
          `${options.headCommit ?? HEAD_COMMIT}\n`,
        [SOURCE_STATE]: `${JSON.stringify({
          format: 1,
          name: SOURCE_NAME,
          from: SOURCE_DECLARATION.from,
          ref: 'main',
          commit: HEAD_COMMIT,
          prepare: [],
          preparedAt: '2026-11-03T08:00:00.000Z',
        })}\n`,
      },
    })
    await h.run({ sourceSpecs: { [SOURCE_NAME]: LINK_SPEC } })
    addRuntimeState(h)
    h.fs.files.set(LOCKFILE_PATH, sourceLockfile(LINK_SPEC))
    h.fs.files.set(
      join(PROFILE_DIR, 'node_modules', ...SOURCE_NAME.split('/'), 'package.json'),
      `${JSON.stringify({ name: SOURCE_NAME, version: '1.0.0' })}\n`,
    )
    return h
  }

  function editManifestDependency(
    h: Awaited<ReturnType<typeof publishedSource>>,
    name: string,
    spec: string | undefined,
  ): void {
    const manifest = JSON.parse(h.fs.files.get(MANIFEST_PATH) ?? '{}') as {
      dependencies: Record<string, string>
    }
    if (spec === undefined) delete manifest.dependencies[name]
    else manifest.dependencies[name] = spec
    h.fs.files.set(MANIFEST_PATH, `${JSON.stringify(manifest, null, 2)}\n`)
  }

  function sourcesFinding(result: DoctorResult): DoctorFinding | undefined {
    return finding(result, 'sources')
  }

  it('reports no source finding for a healthy provisioned profile', async () => {
    const h = await publishedSource()
    const result = await diagnose(h.fs.fs, { dshHome: DSH_HOME })
    expect(sourcesFinding(result)).toBeUndefined()
    expect(result.errors).toBe(0)
    expect(doctorExitCode(result, true)).toBe(0)
  })

  it('errors when the provisioned location is missing', async () => {
    const h = await publishedSource()
    for (const path of [...h.fs.files.keys()]) {
      if (path.startsWith(CHECKOUT_DIR)) h.fs.files.delete(path)
    }
    h.fs.directories.delete(CHECKOUT_DIR)
    const result = await diagnose(h.fs.fs, { dshHome: DSH_HOME })
    const item = sourcesFinding(result)
    expect(item).toMatchObject({ severity: 'error', check: 'sources' })
    expect(item?.message).toContain(SOURCE_NAME)
    expect(item?.message).toContain(CHECKOUT_DIR)
    expect(item?.message).toContain('eedsh sync')
    expect(result.errors).toBeGreaterThan(0)
    expect(doctorExitCode(result, false)).toBe(1)
  })

  it('errors when the manifest declares another specification', async () => {
    const h = await publishedSource()
    const other = 'link:/elsewhere/source-bundle'
    editManifestDependency(h, SOURCE_NAME, other)
    const result = await diagnose(h.fs.fs, { dshHome: DSH_HOME })
    const item = sourcesFinding(result)
    expect(item).toMatchObject({ severity: 'error', check: 'sources' })
    expect(item?.message).toContain(SOURCE_NAME)
    expect(item?.message).toContain(other)
    expect(item?.message).toContain(LINK_SPEC)
    expect(doctorExitCode(result, false)).toBe(1)
  })

  it('errors when the provisioned package is not built', async () => {
    const h = await publishedSource()
    h.fs.files.delete(join(CHECKOUT_DIR, 'lib', 'index.js'))
    const result = await diagnose(h.fs.fs, { dshHome: DSH_HOME })
    const item = sourcesFinding(result)
    expect(item).toMatchObject({ severity: 'error', check: 'sources' })
    expect(item?.message).toContain(SOURCE_NAME)
    expect(item?.message).toContain(join(CHECKOUT_DIR, 'lib', 'index.js'))
    expect(doctorExitCode(result, false)).toBe(1)
  })

  it('warns when the working tree is at a different commit than the record', async () => {
    const moved = 'b'.repeat(40)
    const h = await publishedSource({ headCommit: moved })
    const result = await diagnose(h.fs.fs, { dshHome: DSH_HOME })
    const item = sourcesFinding(result)
    expect(item).toMatchObject({ severity: 'warning', check: 'sources' })
    expect(item?.message).toContain(moved)
    expect(item?.message).toContain(HEAD_COMMIT)
    expect(result.errors).toBe(0)
    expect(doctorExitCode(result, false)).toBe(0)
    expect(doctorExitCode(result, true)).toBe(1)
  })

  it('reads the profile manifest once per diagnosis', async () => {
    const h = await publishedSource()
    let reads = 0
    const counting: FileSystem.FileSystem = {
      ...h.fs.fs,
      readFileString: (path) => {
        if (path === MANIFEST_PATH) reads += 1
        return h.fs.fs.readFileString(path)
      },
    }
    const result = await diagnose(counting, { dshHome: DSH_HOME })
    expect(result.errors).toBe(0)
    expect(reads).toBe(1)
  })

  it('never provisions or writes while inspecting a source', async () => {
    const h = await publishedSource()
    const writes = h.fs.writeCount()
    const files = new Map(h.fs.files)
    await diagnose(h.fs.fs, { dshHome: DSH_HOME })
    expect(h.fs.writeCount()).toBe(writes)
    expect(new Map(h.fs.files)).toEqual(files)
  })
})
