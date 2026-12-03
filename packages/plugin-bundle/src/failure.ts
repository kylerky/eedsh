/**
 * The closed failure union every public operation reports, plus the formatter
 * that renders it for a build log.
 * @module @eedsh/plugin-bundle/failure
 */

/** One located validation problem. */
export interface BundlePatchIssue {
  /** Path relative to the top-level patch list. */
  readonly path: ReadonlyArray<PropertyKey>
  /** A human-readable problem description. */
  readonly message: string
}

/** Patch data that is not structurally valid DSH patch data. */
export interface InvalidBundlePatch {
  readonly _tag: 'InvalidBundlePatch'
  readonly issues: readonly BundlePatchIssue[]
}

/** An expression node the emitter does not recognize. */
export interface MalformedExpression {
  readonly _tag: 'MalformedExpression'
  readonly path: ReadonlyArray<PropertyKey>
}

/** YAML the DSH patch dialect cannot produce or parse. */
export interface InvalidYaml {
  readonly _tag: 'InvalidYaml'
  readonly message: string
}

/** A committed artifact that is missing or differs from the emission. */
export interface ArtifactMismatch {
  readonly _tag: 'ArtifactMismatch'
  readonly path: string
  /** Whether the artifact is absent or merely out of date. */
  readonly reason: 'missing' | 'stale'
  /** The first differing line, one-based; present for a stale artifact. */
  readonly line?: number
}

/** A file operation that failed, with the platform error as its cause. */
export interface ArtifactIoFailed {
  readonly _tag: 'ArtifactIoFailed'
  readonly path: string
  readonly operation: 'read' | 'write'
  readonly cause: unknown
}

/** Every failure the package reports. */
export type BundleFailure =
  | InvalidBundlePatch
  | MalformedExpression
  | InvalidYaml
  | ArtifactMismatch
  | ArtifactIoFailed

/** Render one issue path as `bundle[0].insert[1]`. */
export function formatPath(path: ReadonlyArray<PropertyKey>): string {
  let rendered = 'bundle'
  for (const key of path) {
    rendered += typeof key === 'number' ? `[${key}]` : `.${String(key)}`
  }
  return rendered
}

function formatIssue(issue: BundlePatchIssue): string {
  return `${formatPath(issue.path)}: ${issue.message}`
}

function causeText(cause: unknown): string {
  return cause instanceof Error ? cause.message : String(cause)
}

/**
 * Render a failure as one line for a build log: its tag, every located path,
 * and the platform cause where one exists.
 * @param failure - the failure to render.
 * @returns a human-readable line.
 */
export function formatFailure(failure: BundleFailure): string {
  switch (failure._tag) {
    case 'InvalidBundlePatch':
      return failure.issues.length === 0
        ? 'InvalidBundlePatch: the bundle patch is invalid'
        : `InvalidBundlePatch: ${failure.issues.map(formatIssue).join('; ')}`
    case 'MalformedExpression':
      return `MalformedExpression: ${formatPath(failure.path)}: cannot emit a malformed expression node`
    case 'InvalidYaml':
      return `InvalidYaml: ${failure.message}`
    case 'ArtifactMismatch':
      return failure.reason === 'missing'
        ? `ArtifactMismatch: ${failure.path} does not exist; regenerate it from the bundle definition`
        : `ArtifactMismatch: ${failure.path} is stale (first difference at line ${failure.line ?? 1}); regenerate it from the bundle definition`
    case 'ArtifactIoFailed':
      return `ArtifactIoFailed: ${failure.operation} failed for ${failure.path}: ${causeText(failure.cause)}`
  }
}
