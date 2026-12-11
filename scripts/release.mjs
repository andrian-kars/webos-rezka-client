// Writes the files that Homebrew Channel reads next to the IPK, and checks a release tag against the app's version.
// Usage: node scripts/release.mjs [vX.Y.Z]
import { createHash } from 'node:crypto'
import { readFileSync, writeFileSync } from 'node:fs'

const root = new URL('../', import.meta.url)
const app = JSON.parse(readFileSync(new URL('webos/appinfo.json', root), 'utf8'))
const tag = process.argv[2] || `v${app.version}`
if (tag !== `v${app.version}`) throw new Error(`The tag ${tag} does not match the app's version ${app.version}.`)

const repository = 'andrian-kars/webos-rezka-client'
const source = `https://github.com/${repository}`
const iconUri = `https://raw.githubusercontent.com/${repository}/${tag}/webos/large-icon.png`
// The build for older TVs also runs on new ones, and Homebrew Channel offers one file for all.
const name = `${app.id}_${app.version}_webos5-23.ipk`
const ipk = readFileSync(new URL(`artifacts/${name}`, root))
const manifest = {
  id: app.id, version: app.version, type: app.type, title: app.title, appDescription: app.appDescription, iconUri,
  sourceUrl: source, rootRequired: false, ipkUrl: `${source}/releases/download/${tag}/${name}`,
  ipkHash: { sha256: createHash('sha256').update(ipk).digest('hex') }, ipkSize: ipk.length,
}
const manifestName = `${app.id}.manifest.json`
const latest = `${source}/releases/latest/download`
const repo = { packages: [{ id: app.id, title: app.title, iconUri, manifestUrl: `${latest}/${manifestName}`, shortDescription: app.appDescription, manifest }] }
const write = (file, value) => writeFileSync(new URL(`artifacts/${file}`, root), JSON.stringify(value, null, 2) + '\n')
write(manifestName, manifest)
write('homebrew.json', repo)
console.log(`Release files for ${tag} are in artifacts/.`)
