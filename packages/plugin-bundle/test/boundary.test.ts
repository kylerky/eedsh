import { readdirSync, readFileSync } from 'node:fs'
import { join, relative } from 'node:path'
import { describe, expect, it } from 'vitest'

const srcDir = join(import.meta.dirname, '..', 'src')

function sourceFiles(dir: string): string[] {
  const entries = readdirSync(dir, { withFileTypes: true })
  const files: string[] = []
  for (const entry of entries) {
    const path = join(dir, entry.name)
    if (entry.isDirectory()) files.push(...sourceFiles(path))
    else if (entry.isFile() && path.endsWith('.ts')) files.push(path)
  }
  return files
}

/** JavaScript exception control flow in one source text. */
function exceptionSites(text: string): string[] {
  const sites: string[] = []
  if (/\bthrow\b/.test(text)) sites.push('throw')
  if (/\btry\s*\{/.test(text)) sites.push('try')
  if (/\bcatch\s*\(/.test(text)) sites.push('catch')
  return sites
}

describe('exception boundary', () => {
  it('uses no throw and confines try/catch to attempt.ts', () => {
    for (const file of sourceFiles(srcDir)) {
      const name = relative(srcDir, file).replaceAll('\\', '/')
      const sites = exceptionSites(readFileSync(file, 'utf8'))
      expect(sites, `${name} must have no exception control flow`).toEqual(
        name === 'attempt.ts' ? ['try', 'catch'] : [],
      )
    }
  })

  it('flags a probe throw in another module', () => {
    expect(exceptionSites('export function probe() { throw new Error("probe") }')).toEqual([
      'throw',
    ])
  })
})
