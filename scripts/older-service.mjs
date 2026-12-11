// Bundles the TV service into one file that Node.js 8 can run.
import { mkdir } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { rolldown } from 'rolldown'

const root = fileURLToPath(new URL('..', import.meta.url))
const shims = path.join(root, 'service', 'older-tv.cjs')

export async function buildOlderService(entry, output) {
  await mkdir(path.dirname(output), { recursive: true })
  const bundle = await rolldown({
    input: 'older-entry', platform: 'node', external: ['webos-service'],
    transform: { target: 'es2017' },
    plugins: [{
      name: 'older-node',
      resolveId: id => id === 'older-entry' ? id : id.startsWith('node:') ? { id: id.slice(5), external: true } : undefined,
      load: id => id === 'older-entry' ? { code: `require(${JSON.stringify(shims)});\nmodule.exports = require(${JSON.stringify(path.resolve(root, entry))});\n`, moduleType: 'js' } : undefined,
    }],
  })
  await bundle.write({ file: output, format: 'cjs', minify: false })
  await bundle.close()
}

if (process.argv[3]) await buildOlderService(process.argv[2], path.resolve(process.argv[3]))
