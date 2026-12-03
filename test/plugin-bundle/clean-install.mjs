/**
 * Clean-install acceptance for the packed @eedsh/plugin-bundle tarball.
 *
 * Creates a temporary project outside this checkout, installs the tarball with
 * npm, typechecks a consumer against the package declarations, emits a patch,
 * and parses the emitted YAML with DSH's own Loader schema. The workspace is
 * only read: no source file is written.
 *
 * Usage: node test/plugin-bundle/clean-install.mjs <tarball-or-directory> [--keep]
 */
import { execFileSync } from 'node:child_process'
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'

const repoRoot = resolve(import.meta.dirname, '..', '..')
const keep = process.argv.includes('--keep')
const target = process.argv.slice(2).find((argument) => !argument.startsWith('--'))
if (target === undefined) {
  console.error('usage: node test/plugin-bundle/clean-install.mjs <tarball-or-directory> [--keep]')
  process.exit(1)
}

function tarballPath(input) {
  const absolute = resolve(input)
  if (absolute.endsWith('.tgz')) return absolute
  const entries = readdirSync(absolute).filter((name) => name.endsWith('.tgz'))
  if (entries.length !== 1) {
    throw new Error(`expected exactly one .tgz in ${absolute}, found ${entries.length}`)
  }
  return join(absolute, entries[0])
}

function pinnedVersion(manifestPath, group, name) {
  const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'))
  const version = manifest[group]?.[name] ?? manifest.dependencies?.[name]
  if (typeof version !== 'string') {
    throw new Error(`${manifestPath} declares no ${group} ${name}`)
  }
  return version
}

const dshVersion = pinnedVersion(
  join(repoRoot, 'packages', 'cli', 'package.json'),
  'devDependencies',
  '@deepseek-ai/dsh-app-boot',
)
const typescriptVersion = pinnedVersion(
  join(repoRoot, 'package.json'),
  'devDependencies',
  'typescript',
)
const tarball = tarballPath(target)
const project = mkdtempSync(join(tmpdir(), 'eedsh-plugin-bundle-clean-install-'))
const npmCache = join(project, 'npm-cache')

const consumerTs = `import {
  defineBundlePatch,
  emitBundlePatch,
  js,
  type BundlePatch,
} from '@eedsh/plugin-bundle'

const patch: BundlePatch = defineBundlePatch((builder) => {
  builder
    .insert({ id: 'clean-install', name: '@fixture/clean-install' })
    .insert({
      id: 'clean-install-windows',
      name: '@fixture/clean-install/windows',
      disabled: js("process.platform === 'win32'"),
    })
})

const emitted = emitBundlePatch(patch)
if (emitted._tag === 'Failure') throw new Error(emitted.failure._tag)
export const yaml: string = emitted.value
`

const consumerMjs = `import {
  checkBundlePatch,
  emitBundlePatch,
  writeBundlePatch,
} from '@eedsh/plugin-bundle'

const patch = [
  {
    insert: [
      { id: 'clean-install', name: '@fixture/clean-install' },
      {
        id: 'clean-install-windows',
        name: '@fixture/clean-install/windows',
        disabled: { $eedsh: { expr: "process.platform === 'win32'" } },
      },
    ],
  },
]

const written = writeBundlePatch(patch, 'cordis.patch.yml')
if (written._tag === 'Failure') throw new Error(written.failure._tag)
const checked = checkBundlePatch(patch, 'cordis.patch.yml')
if (checked._tag === 'Failure') throw new Error(checked.failure._tag)
const emitted = emitBundlePatch(patch)
if (emitted._tag === 'Failure') throw new Error(emitted.failure._tag)
if (!emitted.value.includes('!!js')) throw new Error('emission has no !!js scalar')
if (emitted.value.includes('$eedsh')) throw new Error('emission leaked a $eedsh node')
`

try {
  writeFileSync(
    join(project, 'package.json'),
    `${JSON.stringify({ name: 'plugin-bundle-clean-install', private: true, type: 'module' }, null, 2)}\n`,
  )
  console.log(`clean-install: installing ${tarball} with DSH app-boot ${dshVersion}`)
  execFileSync(
    'npm',
    [
      'install',
      '--no-audit',
      '--no-fund',
      '--no-package-lock',
      '--cache',
      npmCache,
      tarball,
      `@deepseek-ai/dsh-app-boot@${dshVersion}`,
      `typescript@${typescriptVersion}`,
    ],
    { cwd: project, stdio: 'inherit' },
  )

  writeFileSync(join(project, 'consumer.ts'), consumerTs)
  writeFileSync(
    join(project, 'tsconfig.json'),
    `${JSON.stringify(
      {
        compilerOptions: {
          target: 'es2022',
          module: 'nodenext',
          moduleResolution: 'nodenext',
          strict: true,
          skipLibCheck: true,
          noEmit: true,
          types: [],
        },
        include: ['consumer.ts'],
      },
      null,
      2,
    )}\n`,
  )
  const tsc = join(
    project,
    'node_modules',
    '.bin',
    process.platform === 'win32' ? 'tsc.cmd' : 'tsc',
  )
  execFileSync(tsc, ['-p', 'tsconfig.json'], { cwd: project, stdio: 'inherit' })
  console.log('clean-install: consumer declarations typecheck')

  writeFileSync(join(project, 'consumer.mjs'), consumerMjs)
  execFileSync(process.execPath, ['consumer.mjs'], { cwd: project, stdio: 'inherit' })
  console.log('clean-install: emitted and checked cordis.patch.yml')

  const requireProject = createRequire(join(project, 'package.json'))
  const appBootPath = requireProject.resolve('@deepseek-ai/dsh-app-boot')
  const appBoot = await import(pathToFileURL(appBootPath).href)
  const patches = appBoot.loadOverlayPatches('clean-install', join(project, 'cordis.patch.yml'))
  if (!Array.isArray(patches) || patches.length !== 1) {
    throw new Error(`DSH parsed ${patches.length} patches, expected one`)
  }
  const row = patches[0]?.insert?.[0]
  if (row?.id !== 'clean-install') throw new Error('DSH parsed no clean-install row')
  console.log('clean-install: DSH parsed the emitted patch')
  console.log('clean-install: ok')
} finally {
  if (keep) console.log(`clean-install: kept ${project}`)
  else rmSync(project, { recursive: true, force: true })
}
