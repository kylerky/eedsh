// A lock holder that never releases: the parent kills it to simulate a crash.
import { Effect } from 'effect'
import { makePosixSyncLock } from '../../src/lock-posix'

const lockPath = process.argv[2]
if (lockPath === undefined) throw new Error('usage: lock-holder <lockPath>')
const lock = makePosixSyncLock()
Effect.runPromise(lock.acquire(lockPath))
  .then(() => {
    process.stdout.write('held\n')
    setInterval(() => undefined, 1000)
  })
  .catch((cause: unknown) => {
    process.stderr.write(String(cause))
    process.exit(1)
  })
