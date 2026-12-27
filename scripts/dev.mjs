import { spawn } from 'node:child_process'
import { existsSync, mkdirSync, renameSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { createTestVideo } from './test-video.mjs'
const root = fileURLToPath(new URL('..', import.meta.url))
// Demo data unless asked otherwise: the site bans the address behind automated requests, so one forgotten flag must not reach it.
const fixture = !process.argv.includes('--live')
if (fixture && !existsSync(new URL('../.state/test-video.mp4', import.meta.url))) {
  mkdirSync(new URL('../.state', import.meta.url), { recursive: true })
  // Written beside its place first: several servers may start at once, and none may see half a video.
  const video = fileURLToPath(new URL('../.state/test-video.mp4', import.meta.url))
  await createTestVideo(`${video}.${process.pid}`)
  renameSync(`${video}.${process.pid}`, video)
}
const env = { ...process.env, REZKA_LIVE: fixture ? '0' : '1', VITE_FIXTURE: fixture ? '1' : '0', REZKA_DEMO: process.argv.includes('--fixture') ? '0' : '1' }
// Vite allows one server for a project because they would share a cache; a test server has its own.
const vite = ['node_modules/vite/bin/vite.js', ...(process.env.WEB_PORT ? ['--bypass-lock'] : [])]
const children = [spawn(process.execPath, ['scripts/dev-service.cjs'], { cwd: root, env, stdio: 'inherit' }), spawn(process.execPath, vite, { cwd: root, env, stdio: 'inherit' })]
let stopping = false
function stop(code = 0) { if (stopping) return; stopping = true; for (const child of children) child.kill('SIGTERM'); process.exitCode = code }
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => stop())
for (const child of children) { child.on('error', () => stop(1)); child.on('exit', code => stop(code || 0)) }
