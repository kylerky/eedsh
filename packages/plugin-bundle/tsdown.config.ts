import { defineConfig } from 'tsdown'

export default defineConfig({
  entry: 'src/index.ts',
  outDir: 'lib',
  tsconfig: '../../tsconfig.base.json',
  fixedExtension: false,
  target: false,
  sourcemap: false,
  dts: true,
  deps: {
    alwaysBundle: ['@eedsh/patch-contract'],
    // A regex would also become Rolldown's external filter, which runs before
    // tsdown's alwaysBundle override. Excluding the contract here keeps it
    // bundled while every other private eedsh package stays external.
    neverBundle: (id: string) =>
      id.startsWith('@eedsh/') && !id.startsWith('@eedsh/patch-contract'),
  },
})
