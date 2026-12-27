import { spawnSync } from 'node:child_process'
import { realpathSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
// A terminal on Windows may spell the drive "c:". Vitest would then load itself twice and find no tests.
const root = realpathSync.native(fileURLToPath(new URL('..', import.meta.url)))
const { status } = spawnSync(process.execPath, ['node_modules/vitest/vitest.mjs', 'run', ...process.argv.slice(2)], { cwd: root, stdio: 'inherit' })
process.exit(status ?? 1)
