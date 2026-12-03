import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { describe, expect, it } from 'vitest'
import { type BundlePatch, emitBundlePatch } from '../src/index'

const packageDir = join(import.meta.dirname, '..')

/**
 * Extract the first TypeScript fenced block under a package README heading.
 * @param lines - README lines.
 * @param heading - heading text without the leading `## `.
 * @returns the block source.
 */
function exampleBlock(lines: readonly string[], heading: string): string {
  const headingIndex = lines.findIndex((line) => line.trim() === `## ${heading}`)
  if (headingIndex < 0) throw new Error(`README is missing the "${heading}" heading`)
  const fenceIndex = lines.findIndex(
    (line, index) => index > headingIndex && /^\s*```ts\s*$/.test(line),
  )
  if (fenceIndex < 0) throw new Error(`README "${heading}" has no TypeScript block`)
  const endIndex = lines.findIndex((line, index) => index > fenceIndex && /^\s*```\s*$/.test(line))
  if (endIndex < 0) throw new Error(`README "${heading}" has an unterminated TypeScript block`)
  return `${lines.slice(fenceIndex + 1, endIndex).join('\n')}\n`
}

describe('README definition example', () => {
  it('runs and emits the documented bundle patch', async () => {
    const text = await readFile(join(packageDir, 'README.md'), 'utf8')
    const source = exampleBlock(text.split('\n'), 'Define the bundle patch')
    const tempRoot = join(packageDir, 'test', '.tmp')
    await mkdir(tempRoot, { recursive: true })
    const dir = await mkdtemp(join(tempRoot, 'readme-'))
    try {
      const modulePath = join(dir, 'example.ts')
      await writeFile(modulePath, source)
      const loaded = (await import(pathToFileURL(modulePath).href)) as { default?: unknown }
      const emitted = emitBundlePatch(loaded.default as BundlePatch)
      if (emitted._tag === 'Failure') throw new Error(emitted.failure._tag)
      expect(emitted.value).toContain('id: my-plugin')
      expect(emitted.value).toContain('cordis:group')
      expect(emitted.value).toContain('!!js')
    } finally {
      await rm(dir, { recursive: true, force: true })
    }
  })
})
