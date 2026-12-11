import { access, cp, mkdir, rename, rm, readFile, readdir, writeFile } from 'node:fs/promises'
import { spawn } from 'node:child_process'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { buildOlderService } from './older-service.mjs'

// With --older, packs the build for webOS 5 to 23.
const older = process.argv.includes('--older')
const root = fileURLToPath(new URL('..', import.meta.url))
const stage = path.join(root, 'build', 'package')
await rm(stage, { recursive: true, force: true })
await mkdir(stage, { recursive: true })
await mkdir(path.join(root, 'artifacts'), { recursive: true })
await cp(path.join(root, 'dist'), path.join(stage, 'app'), { recursive: true })
for (const name of ['appinfo.json', 'icon.png', 'large-icon.png', 'splash-background.png']) await cp(path.join(root, 'webos', name), path.join(stage, 'app', name))
await cp(path.join(root, 'webos', 'licenses'), path.join(stage, 'app', 'licenses'), { recursive: true, filter: source => !path.extname(source) || path.extname(source) === '.txt' })
await mkdir(path.join(stage, 'service'), { recursive: true })
if (!older) for (const name of ['app-store.cjs', 'dispatch.cjs', 'package-lock.json', 'package.json', 'parsers.cjs', 'progress.cjs', 'provider.cjs', 'service.js', 'services.json', 'transport.cjs']) await cp(path.join(root, 'service', name), path.join(stage, 'service', name))
if (older) {
  await buildOlderService('service/service.js', path.join(stage, 'service', 'service.js'))
  await cp(path.join(root, 'service', 'services.json'), path.join(stage, 'service', 'services.json'))
  const { dependencies, engines, ...info } = JSON.parse(await readFile(path.join(root, 'service', 'package.json'), 'utf8'))
  await writeFile(path.join(stage, 'service', 'package.json'), JSON.stringify(info, null, 2) + '\n')
  // The libraries are inside the bundle, so their licenses go next to it.
  const modules = path.join(root, 'service', 'node_modules')
  for (const name of await readdir(modules)) for (const file of await readdir(path.join(modules, name)).catch(() => [])) {
    if (/^licen[cs]e/i.test(file)) await cp(path.join(modules, name, file), path.join(stage, 'service', 'licenses', name + '.txt'))
  }
} else await cp(path.join(root, 'service', 'node_modules'), path.join(stage, 'service', 'node_modules'), { recursive: true, filter: source => !source.split(path.sep).includes('.bin') })
const html = await readFile(path.join(stage, 'app', 'index.html'), 'utf8')
if (/type="module"|crossorigin|src="\//.test(html)) throw new Error('Package contains file://-incompatible entry URLs or module script.')
const app = JSON.parse(await readFile(path.join(stage, 'app', 'appinfo.json'), 'utf8'))
const folder = path.join(root, 'artifacts', older ? 'older' : '')
await mkdir(folder, { recursive: true })
let output = path.join(folder, `${app.id}_${app.version}_all.ipk`)
const args = ['exec', '--yes', '--package=@webos-tools/cli@3.2.6', '--', 'ares-package', path.join(stage, 'app'), path.join(stage, 'service'), '--outdir', folder]
const hook = `--require="${path.join(root, 'scripts', 'portable-tar.cjs').replaceAll('\\', '/')}"`
// Windows cannot spawn npm.cmd without a shell, so reuse the npm that runs this script.
const npm = process.env.npm_execpath
const child = spawn(npm ? process.execPath : 'npm', npm ? [npm, ...args] : args, { cwd: root, stdio: 'inherit', env: { ...process.env, NODE_OPTIONS: [process.env.NODE_OPTIONS, hook].filter(Boolean).join(' ') } })
const code = await new Promise(resolve => child.once('exit', resolve))
if (code !== 0) process.exit(Number(code) || 1)
await access(output)
if (older) {
  const renamed = path.join(root, 'artifacts', `${app.id}_${app.version}_webos5-23.ipk`)
  await rename(output, renamed)
  await rm(folder, { recursive: true })
  output = renamed
}
console.log('IPK:', output)
