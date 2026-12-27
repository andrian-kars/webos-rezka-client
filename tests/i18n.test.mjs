import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import test from 'node:test'

const read = file => readFileSync(new URL('../' + file, import.meta.url), 'utf8')
const uk = JSON.parse(read('src/data/uk.json'))
const ui = readdirSync(new URL('../src', import.meta.url), { recursive: true }).map(name => 'src/' + name.replaceAll('\\', '/')).filter(name => /\.tsx?$/.test(name) && !/\.test\.tsx?$/.test(name))
const unescape = text => text.replace(/\\(['"])/g, '$1')
// Every string literal up to the matching quote, e.g. both branches of t(a ? 'x' : 'y').
const literals = source => [...source.matchAll(/'((?:[^'\\\n]|\\.)*)'|"((?:[^"\\\n]|\\.)*)"/g)].map(match => unescape(match[1] ?? match[2]))

test('every interface string has a Ukrainian translation', () => {
  const missing = []
  for (const file of ui) {
    const source = read(file)
    for (const call of source.matchAll(/\b(?:t|serviceText)\(\s*('(?:[^'\\\n]|\\.)*'|"(?:[^"\\\n]|\\.)*")/g)) {
      const text = literals(call[1])[0]
      if (!uk[text]) missing.push(file + ': ' + text)
    }
    for (const call of source.matchAll(/\bt\([^'"()]*\?[^()]*\)/g)) {
      for (const text of literals(call[0]).filter(value => /^[A-Z]/.test(value))) if (!uk[text]) missing.push(file + ': ' + text)
    }
  }
  assert.deepEqual(missing, [])
})

test('text kept in constants has a Ukrainian translation', () => {
  const missing = []
  for (const file of ui) for (const call of read(file).matchAll(/\b(?:title|label|subtitle|note|text|hint): ('(?:[^'\\\n]|\\.)*'|"(?:[^"\\\n]|\\.)*")/g)) {
    const text = literals(call[1])[0]
    // The languages to choose from are named in themselves.
    if (/^[A-Z][a-z]/.test(text) && text !== 'English' && !uk[text]) missing.push(file + ': ' + text)
  }
  assert.deepEqual(missing, [])
})

test('every service message has a Ukrainian translation', () => {
  const missing = []
  for (const file of readdirSync(new URL('../service', import.meta.url)).filter(name => name.endsWith('.cjs'))) {
    const source = read('service/' + file)
    const messages = file === 'dispatch.cjs'
      ? [...source.matchAll(/^  [A-Z_]+: ('.*'),\r?$/gm)]
      : file === 'transport.cjs' ? [] : [...source.matchAll(/fail\([^;]*?'[A-Z_]+', ('(?:[^'\\\n]|\\.)*')/g)]
    for (const match of messages) { const text = literals(match[1])[0]; if (!uk[text]) missing.push(file + ': ' + text) }
  }
  assert.deepEqual(missing, [])
})

test('every genre has a name and a Ukrainian translation', () => {
  const { names, categories } = JSON.parse(read('src/data/genres.json'))
  for (const [category, slugs] of Object.entries(categories)) {
    assert.equal(new Set(slugs).size, slugs.length, category)
    for (const slug of slugs) assert.ok(uk[names[slug]], `${category}/${slug}`)
  }
})

test('the words the app translates itself have both languages, and none stays in Russian', () => {
  const { words, countries } = JSON.parse(read('src/data/site-terms.json'))
  for (const [russian, english] of Object.entries(words)) assert.ok(uk[english], russian)
  for (const [russian, names] of Object.entries(countries)) {
    assert.equal(names.length, 2, russian)
    assert.doesNotMatch(names[0], /[а-яёіїєґ]/i, russian)
    assert.doesNotMatch(names[1], /[ыэёъ]/i, russian)
  }
})

test('translations keep their placeholders and the interface has no Russian-only letters', () => {
  const names = text => (text.match(/\{\w+\}/g) || []).sort().join()
  for (const [en, value] of Object.entries(uk)) {
    assert.equal(names(value), names(en), en)
    assert.doesNotMatch(value, /[ыэёъ]/i, en)
  }
})
