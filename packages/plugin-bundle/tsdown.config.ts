import { defineConfig } from 'tsdown'

export default defineConfig({
  entry: 'src/index.ts',
  outDir: 'lib',
  tsconfig: '../../tsconfig.base.json',
  fixedExtension: false,
  target: false,
  sourcemap: false,
  dts: true,
  deps: { neverBundle: [/^@eedsh\//] },
})
