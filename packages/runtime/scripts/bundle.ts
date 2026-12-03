import { fileURLToPath } from 'node:url'
import { checkBundlePatch, formatFailure, writeBundlePatch } from '@eedsh/plugin-bundle'
import definition from '../src/cordis.ts'

const output = fileURLToPath(new URL('../cordis.patch.yml', import.meta.url))

if (process.argv.includes('--check')) {
  const result = checkBundlePatch(definition, output)
  if (result._tag === 'Failure') {
    console.error(formatFailure(result.failure))
    process.exit(1)
  }
} else {
  const result = writeBundlePatch(definition, output)
  if (result._tag === 'Failure') {
    console.error(formatFailure(result.failure))
    process.exit(1)
  }
}
