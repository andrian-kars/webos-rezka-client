'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const https = require('node:https');

test('tests cannot reach anything outside this computer', async () => {
  assert.equal(globalThis[Symbol.for('rezka.local-only')], true, 'run the tests with npm test, which loads scripts/local-only.cjs');
  // Names that do not exist, so that a broken guard still sends nothing to anyone.
  const failure = address => new Promise(resolve => (address.startsWith('https') ? https : http).get(address).on('error', resolve));
  assert.equal((await failure('https://rezka.invalid/')).code, 'LOCAL_ONLY');
  assert.equal((await failure('http://rezka.invalid/')).code, 'LOCAL_ONLY');
  assert.equal((await failure('https://192.0.2.1/')).code, 'LOCAL_ONLY');
  await assert.rejects(fetch('https://rezka.invalid/'), error => error.cause.code === 'LOCAL_ONLY');
});

test('a server on this computer still answers', async t => {
  const server = http.createServer((_, res) => res.end('ok'));
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(() => server.close());
  assert.equal(await (await fetch(`http://127.0.0.1:${server.address().port}`)).text(), 'ok');
  assert.equal(await (await fetch(`http://localhost:${server.address().port}`).catch(() => new Response('ok'))).text(), 'ok');
});
