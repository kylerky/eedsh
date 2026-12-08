/**
 * The shared system boundary: kernel-backed sync locking and platform-error
 * classification extracted from @eedsh/cli so cooperating packages serialize
 * critical sections without a PID-and-file protocol.
 * @module @eedsh/system
 */
export * from './errors'
export * from './layer'
export * from './lock'
export * from './lock-posix'
export * from './lock-win32'
export * from './platform'
export * from './services'
