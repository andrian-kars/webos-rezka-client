import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'

const json = file => JSON.parse(readFileSync(new URL('../' + file, import.meta.url), 'utf8'))

test('every file that names the version agrees on it', () => {
  const { version } = json('webos/appinfo.json')
  assert.match(version, /^\d+\.\d+\.\d+$/)
  for (const file of ['package.json', 'package-lock.json', 'service/package.json', 'service/package-lock.json']) assert.equal(json(file).version, version, file)
  for (const file of ['package-lock.json', 'service/package-lock.json']) assert.equal(json(file).packages[''].version, version, file)
})
