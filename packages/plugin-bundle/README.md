# @eedsh/plugin-bundle

Build-time TypeScript authoring for a DeepSeek Harness (DSH) plugin bundle's
`cordis.patch.yml`. It is **not** a runtime bundle and is never loaded by a
profile: a plugin repository uses it as a development dependency to generate
the patch file that the published plugin ships.

The generated file is ordinary DSH YAML. A profile started by a plain DSH
installation reads the plugin exactly like any other bundle; it needs no
`@eedsh` package, profile, or runtime. The package is ESM with TypeScript
declarations, supports Node `>=22.19`, and depends only on `js-yaml` at
runtime.

## Install

```sh
pnpm add -D @eedsh/plugin-bundle
```

## Define the bundle patch

```ts
// src/cordis.ts
import { defineBundlePatch, group, js } from '@eedsh/plugin-bundle'

export default defineBundlePatch((patch) => {
  patch
    .insert({ id: 'my-plugin', name: 'my-plugin', config: { enabled: true } })
    .insert(
      group('my-tools', { name: 'cordis:group', isolate: { myTool: true } }, [
        { id: 'my-tool', name: 'my-plugin/tool' },
      ]),
    )
    .insert({
      id: 'my-plugin-on-windows',
      name: 'my-plugin/windows',
      disabled: js("process.platform !== 'win32'"),
    })
})
```

The surface is deliberately only the bundle's Loader patch layer: `insert`,
`override`, `disable`, `enable`, `raw`, `group`, and `js`. It has no
profile selection, bundle queries, package or source declarations, generated
layer marker, or preset selection.

## Generate and check the file

Every fallible operation returns a tagged `Result`: a success carries
`value`, and a failure carries `failure` with one of the package's closed
failure variants. Nothing in the package raises for expected failures, so a
build script branches on `_tag` instead of catching. `formatFailure` renders
the tag, the located path, and the platform cause when there is one.

```ts
// scripts/bundle.ts
import { fileURLToPath } from 'node:url'
import {
  checkBundlePatch,
  formatFailure,
  writeBundlePatch,
  type BundlePatch,
} from '@eedsh/plugin-bundle'

const definition = (await import(new URL('../src/cordis.ts', import.meta.url).href)) as {
  default: BundlePatch
}
const output = fileURLToPath(new URL('../cordis.patch.yml', import.meta.url))

if (process.argv.includes('--check')) {
  const result = checkBundlePatch(definition.default, output)
  if (result._tag === 'Failure') {
    console.error(formatFailure(result.failure))
    process.exit(1)
  }
} else {
  const result = writeBundlePatch(definition.default, output)
  if (result._tag === 'Failure') {
    console.error(formatFailure(result.failure))
    process.exit(1)
  }
}
```

Run the script with the repository's TypeScript runner, such as `tsx`, or
with Node's type stripping. `writeBundlePatch` validates the patch first, then
writes exactly the emitted bytes through a same-directory temporary file, so a
failed write leaves the previous file and removes the temporary. `checkBundlePatch`
never writes; it reports a missing artifact separately from a stale one and
names the first differing line.

`emitBundlePatch` returns the artifact text with the generated-file header;
`emitPatchesYaml` returns only YAML, without validation or the header;
`loadPatchesYaml` parses either form back into DSH patch data.

## Commit and check the artifact

Commit the generated `cordis.patch.yml` and include it in the plugin's
`files`. Add the check to the repository's normal checks and to `prepack`, so
CI and the tarball cannot publish a drift. Hand-written YAML comments are not
preserved; the TypeScript definition is the source of truth and the generated
header points at it.

## Package metadata

```json
{
  "dsh": { "bundle": { "patch": "./cordis.patch.yml" } },
  "files": ["lib", "cordis.patch.yml"]
}
```

Keep `@eedsh/plugin-bundle` in `devDependencies` only. The plugin's runtime
entry stays a normal Cordis plugin and imports no eedsh code. Do not add an
eedsh manifest field, and do not put an eedsh package in `dependencies` or
`peerDependencies`.

## Output contract

- A top-level YAML array of DSH Loader patch entries.
- `group` emits `group: true`, the optional `isolate` map, and ordered
  `config` children.
- `js(source)` emits a DSH `!!js` scalar, never an `$eedsh` expression node.
- Output is deterministic: authored order, stable keys, no timestamps,
  absolute paths, generator version, or eedsh-generated bundle name.
- Strict operations validate structure and JSON compatibility before writing;
  target resolution and composition remain DSH's job.

## Publishing

The package version is `0.1.0`, with `publishConfig.access: public` and the
repository's MIT license. The repository owner confirms ownership of the
`@eedsh` npm scope and performs the final `npm publish`; this repository does
not publish. Before handoff, verify the packed artifact in a clean project:

```sh
pnpm --filter @eedsh/plugin-bundle build
mkdir -p .tmp/pack
pnpm --filter @eedsh/plugin-bundle pack --pack-destination "$PWD/.tmp/pack"
pnpm test:plugin-bundle-clean-install "$PWD/.tmp/pack"
```

The check installs the tarball into a temporary project, typechecks a consumer,
emits a patch, and parses it with DSH's own Loader schema. The tarball contains
only the built entry, its declarations, the README, the license, and the
manifest; its manifest declares `@eedsh/plugin-bundle` `0.1.0` with public
access and `js-yaml` as the only runtime dependency.

## License

MIT
