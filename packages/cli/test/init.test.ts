import { existsSync, readFileSync } from 'node:fs'
import { mkdir, mkdtemp, readFile, stat, writeFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { join, resolve } from 'node:path'
import * as NodeServices from '@effect/platform-node/NodeServices'
import { Effect, Layer } from 'effect'
import * as PlatformError from 'effect/PlatformError'
import * as Result from 'effect/Result'
import { describe, expect, it } from 'vitest'
import { loadConfig as loadConfigUnprovided } from '../src/config'
import {
  initConfigTemplate,
  initPackageManifest,
  initTsconfigTemplate,
  resolveInitDependencySpecs,
  TYPESCRIPT_SPEC,
} from '../src/init'
import { bundleResolverLayer } from '../src/internal/effect/layer'
import { devDshInstallation } from './support/bridge'
import { type CliOverrides, captureOutput, runCli } from './support/cli'
import { fakePackageManager, memoryFileSystem } from './support/fakes'

const testResolver = bundleResolverLayer.pipe(Layer.provide(NodeServices.layer))
const loadConfig = (configPath: string) =>
  loadConfigUnprovided(configPath, { installation: devDshInstallation(), env: {} }).pipe(
    Effect.provide(Layer.merge(NodeServices.layer, testResolver)),
  )

const tempRoot = join(process.cwd(), 'packages/cli/.tmp')
const configDir = join('/xdg', 'eedsh')
const configPath = join(configDir, 'config.ts')
const packagePath = join(configDir, 'package.json')
const tsconfigPath = join(configDir, 'tsconfig.json')

const require = createRequire(import.meta.url)

/**
 * The CLI's own dependency manifests, so the init command can resolve its
 * dependency specs through the invocation's (fake) filesystem.
 */
function cliManifestFiles(): Record<string, string> {
  const paths = [
    require.resolve('@eedsh/config/package.json'),
    require.resolve('effect/package.json'),
  ]
  return Object.fromEntries(paths.map((path) => [path, readFileSync(path, 'utf8')]))
}

interface HarnessOptions {
  files?: Record<string, string>
  failInstall?: boolean
  env?: Record<string, string | undefined>
  failAnchorWrite?: boolean
}

function harness(options: HarnessOptions = {}) {
  const seeded = cliManifestFiles()
  const fs = memoryFileSystem({ ...seeded, ...options.files })
  const packages = fakePackageManager(options.failInstall === true ? { fail: true } : {})
  const out: string[] = []
  const err: string[] = []
  const fileSystem =
    options.failAnchorWrite === true
      ? {
          ...fs.fs,
          writeFileString: (path: string, content: string) =>
            path.startsWith(join(resolve('/dsh-home'), '.local'))
              ? Effect.fail(
                  PlatformError.systemError({
                    _tag: 'PermissionDenied',
                    module: 'FileSystem',
                    method: 'writeFileString',
                    pathOrDescriptor: path,
                  }),
                )
              : fs.fs.writeFileString(path, content),
        }
      : fs.fs
  const overrides: CliOverrides = {
    output: captureOutput(out, err),
    environment: {
      env: { XDG_CONFIG_HOME: '/xdg', ...options.env },
      cwd: process.cwd(),
    },
    fileSystem,
    packageManager: packages.shape,
  }
  return {
    fs,
    packages,
    out,
    err,
    /** The files this run wrote, ignoring the CLI's own seeded manifests. */
    written: () => [...fs.files.keys()].filter((path) => !(path in seeded)),
    overrides,
    run: (argv: readonly string[]) => runCli(argv, overrides),
    text: () => ({ out: out.join('\n'), err: err.join('\n') }),
  }
}

function json(value: string | undefined): Record<string, any> {
  if (value === undefined) throw new Error('missing file content')
  return JSON.parse(value) as Record<string, any>
}

describe('init templates', () => {
  it('writes config.ts, package.json, and tsconfig.json', async () => {
    const h = harness()
    expect(await h.run(['init', '--no-install'])).toBe(0)
    expect(h.fs.files.has(configPath)).toBe(true)
    expect(h.fs.files.has(packagePath)).toBe(true)
    expect(h.fs.files.has(tsconfigPath)).toBe(true)
    expect(h.fs.createdDirectories).toContain(configDir)
    expect(h.packages.installs).toEqual([])

    const config = h.fs.files.get(configPath) ?? ''
    expect(config).toContain('defineConfig')
    expect(config).toContain(".profile('default'")
    expect(config).toContain('.generated()')
    expect(config).toContain('export default () => defineConfig()')
    expect(config).not.toContain('defineProfile')

    const manifest = json(h.fs.files.get(packagePath))
    expect(manifest.type).toBe('module')
    expect(manifest.private).toBe(true)
    expect(Object.keys(manifest.devDependencies)).toEqual(
      expect.arrayContaining(['@eedsh/config', 'effect', 'typescript']),
    )
  })

  it('writes link specs for an unpublished workspace and exact versions otherwise', async () => {
    const specs = await Effect.runPromise(
      resolveInitDependencySpecs().pipe(Effect.provide(NodeServices.layer)),
    )
    expect(specs.config).toMatch(/^link:/)
    expect(specs.effect).toMatch(/^link:/)
    expect(specs.typescript).toBe(TYPESCRIPT_SPEC)

    const published = json(
      initPackageManifest({ config: '1.2.3', effect: '4.0.6', typescript: TYPESCRIPT_SPEC }),
    )
    expect(published.devDependencies['@eedsh/config']).toBe('1.2.3')
    expect(published.devDependencies.effect).toBe('4.0.6')
    expect(published.devDependencies.typescript).toBe(TYPESCRIPT_SPEC)
  })

  it('includes the config in the scaffolded tsconfig', () => {
    const tsconfig = json(initTsconfigTemplate())
    const include: string[] = tsconfig.include
    expect(include.some((pattern) => pattern.includes('*.ts'))).toBe(true)
    expect(
      include.some(
        (pattern) => pattern === 'config.ts' || pattern === '**/*.ts' || pattern === '*.ts',
      ),
    ).toBe(true)
    expect(tsconfig.compilerOptions.strict).toBe(true)
    expect(tsconfig.compilerOptions.noEmit).toBe(true)
    expect(initConfigTemplate()).toContain('@eedsh/config')
  })

  it('installs with pnpm by default', async () => {
    const h = harness()
    expect(await h.run(['init'])).toBe(0)
    expect(h.packages.installs).toEqual([configDir])
  })
})

describe('init behavior', () => {
  it('defers installation and prints the install command with --no-install', async () => {
    const h = harness()
    expect(await h.run(['init', '--no-install'])).toBe(0)
    expect(h.packages.installs).toEqual([])
    const text = h.text().out
    expect(text).toContain(`cd ${configDir} && pnpm install`)
    expect(text).toContain(configDir)
    expect(text).toContain('eedsh check')
    expect(text).toContain('eedsh sync')
    expect(text).toContain('eedsh run')
  })

  it('never overwrites an existing config.ts and creates missing files', async () => {
    const mine = '// my profile config\n'
    const h = harness({ files: { [configPath]: mine } })
    expect(await h.run(['init', '--no-install'])).toBe(0)
    expect(h.fs.files.get(configPath)).toBe(mine)
    expect(h.fs.files.has(packagePath)).toBe(true)
    expect(h.fs.files.has(tsconfigPath)).toBe(true)
    expect(h.text().out).toMatch(/kept/i)
    expect(h.text().out).toContain('config.ts')
  })

  it('preserves existing package.json and tsconfig.json', async () => {
    const manifest = '{"name":"mine"}\n'
    const tsconfig = '{"compilerOptions":{}}\n'
    const h = harness({
      files: { [configPath]: '// mine\n', [packagePath]: manifest, [tsconfigPath]: tsconfig },
    })
    expect(await h.run(['init', '--no-install'])).toBe(0)
    expect(h.fs.files.get(packagePath)).toBe(manifest)
    expect(h.fs.files.get(tsconfigPath)).toBe(tsconfig)
  })

  it('does not initialize a repository', async () => {
    const h = harness()
    expect(await h.run(['init', '--no-install'])).toBe(0)
    const paths = [...h.fs.files.keys(), ...h.fs.directories]
    expect(paths.some((path) => path.split('/').includes('.git'))).toBe(false)
  })

  it('keeps the written files and names the step when installation fails', async () => {
    const h = harness({ failInstall: true })
    expect(await h.run(['init'])).toBe(1)
    expect(h.fs.files.has(configPath)).toBe(true)
    expect(h.fs.files.has(packagePath)).toBe(true)
    expect(h.fs.files.has(tsconfigPath)).toBe(true)
    const errors = h.text().err
    expect(errors).toContain(configDir)
    expect(errors.toLowerCase()).toContain('install')
  })

  it('rejects an unknown init option without writing files', async () => {
    const h = harness()
    expect(await h.run(['init', '--bogus'])).toBe(2)
    expect(h.written()).toEqual([])
    expect(h.fs.createdDirectories).toEqual([])
  })

  it('prints init --help with the deployment flag', async () => {
    const h = harness()
    expect(await h.run(['init', '--help'])).toBe(0)
    const text = h.text().out
    expect(text).toContain('init')
    expect(text).toContain('--no-install')
  })
})

describe('init on a real filesystem', () => {
  it('creates the config directory owner-only and writes a loadable project', async () => {
    const home = await mkdtemp(join(tempRoot, 'init-'))
    const out: string[] = []
    const err: string[] = []
    const code = await runCli(['init', '--no-install'], {
      environment: { env: { XDG_CONFIG_HOME: home }, cwd: process.cwd() },
      output: captureOutput(out, err),
    })
    expect(code).toBe(0)
    const dir = join(home, 'eedsh')
    // Windows has no POSIX permission bits; the mode is only meaningful elsewhere.
    if (process.platform !== 'win32') {
      const mode = (await stat(dir)).mode & 0o777
      expect(mode).toBe(0o700)
    }
    for (const name of ['config.ts', 'package.json', 'tsconfig.json']) {
      expect(existsSync(join(dir, name))).toBe(true)
    }
    expect(existsSync(join(dir, '.git'))).toBe(false)
    expect(await readFile(join(dir, 'config.ts'), 'utf8')).toContain('defineConfig')
    expect(out.join('\n')).toContain(dir)
    expect(err.join('\n')).toBe('')
  })

  it('loads the generated config as an eedsh config', async () => {
    const home = await mkdtemp(join(tempRoot, 'init-load-'))
    const code = await runCli(['init', '--no-install'], {
      environment: { env: { XDG_CONFIG_HOME: home }, cwd: process.cwd() },
      output: captureOutput([], []),
    })
    expect(code).toBe(0)
    const { config } = await Effect.runPromise(loadConfig(join(home, 'eedsh', 'config.ts')))
    expect(Object.keys(config.profiles)).toEqual(['default'])
    const profile = config.profiles.default
    expect(profile !== undefined && Result.isSuccess(profile)).toBe(true)
  })

  it('enforces owner-only mode even with a default umask', async () => {
    const home = await mkdtemp(join(tempRoot, 'init-mode-'))
    const code = await runCli(['init', '--no-install'], {
      environment: { env: { XDG_CONFIG_HOME: home }, cwd: process.cwd() },
      output: captureOutput([], []),
    })
    expect(code).toBe(0)
    // Windows has no POSIX permission bits; the mode is only meaningful elsewhere.
    if (process.platform !== 'win32') {
      expect((await stat(join(home, 'eedsh'))).mode & 0o077).toBe(0)
    }
  })

  it('writes the installation anchor owner-only', async () => {
    const home = await mkdtemp(join(tempRoot, 'init-anchor-mode-'))
    const fixture = await writeDshFixture()
    const dshHome = join(home, 'dsh-home')
    const code = await runCli(['init', '--no-install', '--dsh', fixture.dir], {
      environment: {
        env: { XDG_CONFIG_HOME: home, DSH_HOME: dshHome },
        cwd: process.cwd(),
      },
      output: captureOutput([], []),
    })
    expect(code).toBe(0)
    const anchor = join(dshHome, '.local', 'state', 'installation.json')
    expect(existsSync(anchor)).toBe(true)
    if (process.platform !== 'win32') expect((await stat(anchor)).mode & 0o077).toBe(0)
  })
})
const anchorHome = resolve('/dsh-home')
const anchorPath = join(anchorHome, '.local', 'state', 'installation.json')

interface DshFixture {
  readonly dir: string
  readonly anchor: string
  readonly version: string
}

async function writeDshFixture(version = '0.2.3-alpha.4'): Promise<DshFixture> {
  await mkdir(tempRoot, { recursive: true })
  const dir = await mkdtemp(join(tempRoot, 'init-dsh-'))
  await mkdir(join(dir, 'lib'), { recursive: true })
  const anchor = join(dir, 'package.json')
  await writeFile(
    anchor,
    JSON.stringify({ name: '@deepseek-ai/dsh', version, bin: { dsh: './lib/bin.js' } }, null, 2),
  )
  await writeFile(join(dir, 'lib', 'bin.js'), '#!/usr/bin/env node\n')
  return { dir, anchor, version }
}

function anchorJson(fixture: DshFixture): string {
  return JSON.stringify(
    { format: 1, installAnchor: fixture.anchor, version: fixture.version },
    null,
    2,
  )
}

/** Seed the invocation filesystem with the real fixture package it must validate. */
function fixtureFiles(fixture: DshFixture): Record<string, string> {
  return {
    [fixture.anchor]: JSON.stringify(
      { name: '@deepseek-ai/dsh', version: fixture.version, bin: { dsh: './lib/bin.js' } },
      null,
      2,
    ),
    [join(fixture.dir, 'lib', 'bin.js')]: '#!/usr/bin/env node\n',
  }
}

describe('init installation anchor', () => {
  it('validates and records an explicit --dsh installation', async () => {
    const fixture = await writeDshFixture()
    const h = harness({ env: { DSH_HOME: anchorHome }, files: fixtureFiles(fixture) })
    const code = await h.run(['init', '--no-install', '--dsh', fixture.dir])
    expect(code).toBe(0)
    expect(h.fs.files.has(configPath)).toBe(true)
    expect(h.fs.files.has(packagePath)).toBe(true)
    expect(h.fs.files.has(tsconfigPath)).toBe(true)
    const record = JSON.parse(h.fs.files.get(anchorPath) ?? '{}') as Record<string, unknown>
    expect(record).toMatchObject({
      format: 1,
      installAnchor: fixture.anchor,
      version: fixture.version,
      recordedBy: 'init',
    })
    const manifest = json(h.fs.files.get(packagePath))
    expect(Object.keys(manifest.devDependencies)).not.toContain('@deepseek-ai/dsh')
    expect(h.fs.files.get(configPath)).not.toContain('.dsh(')
    expect(h.text().out).toContain('recorded installation anchor')
    expect(h.text().out).toContain(fixture.version)
  })

  it('reports an existing anchor without querying anything', async () => {
    const fixture = await writeDshFixture('0.2.3-alpha.5')
    const h = harness({
      env: { DSH_HOME: anchorHome },
      files: { ...fixtureFiles(fixture), [anchorPath]: anchorJson(fixture) },
    })
    const code = await h.run(['init', '--no-install'])
    expect(code).toBe(0)
    expect(h.text().out).toContain('installation:')
    expect(h.text().out).toContain(fixture.anchor)
    expect(h.text().out).toContain(fixture.version)
    expect(h.fs.files.get(anchorPath)).toBe(anchorJson(fixture))
    expect(h.packages.installs).toEqual([])
  })

  it('succeeds without DSH and explains the first-sync bootstrap', async () => {
    const h = harness({ env: { DSH_HOME: anchorHome } })
    const code = await h.run(['init', '--no-install'])
    expect(code).toBe(0)
    expect(h.fs.files.has(configPath)).toBe(true)
    expect(h.fs.files.has(anchorPath)).toBe(false)
    expect(h.text().out).toContain('eedsh sync')
    expect(h.text().out).toContain('pnpm')
  })

  it('rejects an invalid --dsh without writing the project', async () => {
    const h = harness({ env: { DSH_HOME: anchorHome } })
    const missing = join(tempRoot, 'missing-dsh')
    const code = await h.run(['init', '--no-install', '--dsh', missing])
    expect(code).toBe(1)
    expect(h.written()).toEqual([])
    expect(h.fs.createdDirectories).toEqual([])
    expect(h.text().err).toContain('dsh.anchor_invalid')
  })

  it('keeps the project files and refreshes the anchor on a re-run', async () => {
    const first = await writeDshFixture('0.2.3-alpha.4')
    const second = await writeDshFixture('0.2.3-alpha.5')
    const h = harness({
      env: { DSH_HOME: anchorHome },
      files: { ...fixtureFiles(first), ...fixtureFiles(second) },
    })
    expect(await h.run(['init', '--no-install', '--dsh', first.dir])).toBe(0)
    const config = h.fs.files.get(configPath)
    const manifest = h.fs.files.get(packagePath)
    const tsconfig = h.fs.files.get(tsconfigPath)

    expect(await h.run(['init', '--no-install', '--dsh', second.dir])).toBe(0)
    expect(h.fs.files.get(configPath)).toBe(config)
    expect(h.fs.files.get(packagePath)).toBe(manifest)
    expect(h.fs.files.get(tsconfigPath)).toBe(tsconfig)
    const record = JSON.parse(h.fs.files.get(anchorPath) ?? '{}') as Record<string, unknown>
    expect(record.installAnchor).toBe(second.anchor)
    expect(record.version).toBe(second.version)
  })

  it('keeps a usable project when the anchor write fails', async () => {
    const fixture = await writeDshFixture()
    const h = harness({
      env: { DSH_HOME: anchorHome },
      files: fixtureFiles(fixture),
      failAnchorWrite: true,
    })
    const code = await h.run(['init', '--no-install', '--dsh', fixture.dir])
    expect(code).toBe(0)
    expect(h.fs.files.has(configPath)).toBe(true)
    expect(h.fs.files.has(packagePath)).toBe(true)
    expect(h.fs.files.has(tsconfigPath)).toBe(true)
    expect(h.fs.files.has(anchorPath)).toBe(false)
    expect(h.text().err).toContain('cannot record the installation anchor')
  })

  it('lists --dsh in init --help', async () => {
    const h = harness()
    expect(await h.run(['init', '--help'])).toBe(0)
    expect(h.text().out).toContain('--dsh')
  })
})
