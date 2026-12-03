import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

const packageDir = join(import.meta.dirname, '..')
const manifest = JSON.parse(readFileSync(join(packageDir, 'package.json'), 'utf8')) as Record<
  string,
  any
>

describe('publishable manifest', () => {
  it('is public, versioned, licensed, and ESM', () => {
    expect(manifest.private, 'package.json must not declare private').toBeUndefined()
    expect(manifest.version, 'version must be 0.1.0').toBe('0.1.0')
    expect(manifest.publishConfig?.access, 'publishConfig.access must be public').toBe('public')
    expect(manifest.license, 'license must be MIT').toBe('MIT')
    expect(manifest.type, 'package type must be module').toBe('module')
  })

  it('declares its entry, types, and published files', () => {
    expect(manifest.exports?.['.']?.types, 'exports must declare declarations').toBe(
      './lib/index.d.ts',
    )
    expect(manifest.exports?.['.']?.default, 'exports must declare the ESM entry').toBe(
      './lib/index.js',
    )
    expect(manifest.files, 'files must include the build output').toContain('lib')
    expect(manifest.files, 'files must include the README').toContain('README.md')
    expect(manifest.files, 'files must include the license').toContain('LICENSE')
  })

  it('declares the exercised Node range', () => {
    expect(manifest.engines?.node, 'engines.node must be >=22.19').toBe('>=22.19')
  })

  it('keeps js-yaml as the only runtime dependency', () => {
    expect(Object.keys(manifest.dependencies ?? {}), 'runtime dependencies').toEqual(['js-yaml'])
  })

  it('is not a DSH runtime bundle', () => {
    expect(manifest.dsh, 'the package must not declare a dsh field').toBeUndefined()
  })
})
