import { spawn } from 'node:child_process'
import { existsSync, mkdirSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { createTestVideo } from './test-video.mjs'
const root = fileURLToPath(new URL('..', import.meta.url))
const fixture = process.argv.includes('--fixture')
if (fixture && !existsSync(new URL('../.state/test-video.mp4', import.meta.url))) {
  mkdirSync(new URL('../.state', import.meta.url), { recursive: true })
  await createTestVideo(fileURLToPath(new URL('../.state/test-video.mp4', import.meta.url)))
}
const env = { ...process.env, REZKA_FIXTURE: fixture ? '1' : '0', VITE_FIXTURE: fixture ? '1' : '0' }
const children = [spawn(process.execPath, ['scripts/dev-service.cjs'], { cwd: root, env, stdio: 'inherit' }), spawn(process.execPath, ['node_modules/vite/bin/vite.js'], { cwd: root, env, stdio: 'inherit' })]
let stopping = false
function stop(code = 0) { if (stopping) return; stopping = true; for (const child of children) child.kill('SIGTERM'); process.exitCode = code }
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => stop())
for (const child of children) { child.on('error', () => stop(1)); child.on('exit', code => stop(code || 0)) }
