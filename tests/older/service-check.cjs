'use strict';
// Checks the service bundles under an old Node.js, so this file must stay plain ES2017.
// Usage: node tests/older/service-check.cjs SERVICE_BUNDLE CHECK_BUNDLE
const assert = require('assert');
const fs = require('fs');
const http = require('http');
const https = require('https');
const path = require('path');
const zlib = require('zlib');
const Module = require('module');
const [service, check] = process.argv.slice(2).map(file => path.resolve(file));

let handler;
const load = Module._load;
Module._load = function (request) {
  if (request === 'webos-service') return function () { this.register = (name, done) => { assert.strictEqual(name, 'rpc'); handler = done; }; };
  return load.apply(this, arguments);
};
const rpc = payload => new Promise(respond => handler({ payload, respond }));
const fixture = name => fs.readFileSync(path.join(__dirname, '../fixtures/provider', name + '.html'), 'utf8');

async function main() {
  require(service);
  assert.ok(handler, 'The service did not start.');
  assert.strictEqual((await rpc({ method: 'status', params: {} })).errorCode, 'STORE_REQUIRED');
  assert.strictEqual((await rpc({ method: 'nothing', params: {}, store: { saved: {} } })).errorCode, 'INVALID_INPUT');
  assert.strictEqual((await rpc({ method: 'configure', params: { mirror: 'https://example.com' }, store: { saved: {} } })).errorCode, 'BLOCKED_URL');

  const { RezkaTransport, createProvider, createProgressStore } = require(check);
  const seen = [];
  const site = http.createServer((req, res) => {
    seen.push(req);
    const pages = { '/': 'catalog', '/films/': 'catalog', '/series/drama/42-fixture.html': 'details' };
    const name = pages[req.url.split('?')[0]];
    const body = name ? fixture(name) : req.url.startsWith('/ajax/get_comments/') ? JSON.stringify({ comments: '<ol class="comments-tree-list"><li class="comments-tree-item" data-id="1" data-indent="0"><div class="b-comment"><span class="name">User</span><div class="text">Hello<br>there</div></div></li></ol>', navigation: '' }) : '<li><a href="/films/7-x.html"><span class="enty">Found</span></a></li>';
    res.writeHead(200, { 'Content-Type': 'text/html', 'Content-Encoding': 'gzip', 'Set-Cookie': 'a=b; Path=/' });
    res.end(zlib.gzipSync(body));
  });
  await new Promise(done => site.listen(0, '127.0.0.1', done));
  const mirror = 'http://127.0.0.1:' + site.address().port;
  let saved;
  const transport = new RezkaTransport({ mirror, allowLocalhostForTests: true, onSessionChange: data => { saved = data; } });
  let positions;
  const provider = createProvider({ transport, progress: createProgressStore({ load: () => positions, save: data => { positions = data; } }) });
  assert.strictEqual((await provider.dispatch('status')).account, null);
  assert.strictEqual((await provider.dispatch('catalog', { category: 'films' })).items[0].id, '42');
  const url = mirror + '/series/drama/42-fixture.html';
  const details = await provider.dispatch('details', { url });
  assert.ok(details.episodes.length && details.translators.length);
  assert.deepStrictEqual((await provider.dispatch('comments', { id: '42', url })).items[0].text, [{ text: 'Hello\nthere' }]);
  await provider.dispatch('suggest', { query: 'x' });
  assert.strictEqual(seen[seen.length - 1].method, 'POST');
  assert.strictEqual(seen[seen.length - 1].headers.cookie, 'a=b');
  assert.ok(new RezkaTransport({ allowLocalhostForTests: true }).restoreSession(saved));
  assert.deepStrictEqual(await provider.dispatch('logout').then(value => value.account), null);
  site.close();

  // A certificate of the kind most sites use is accepted, and a wrong one is not.
  const get = address => new Promise((resolve, reject) => https.get(new URL(address), { rejectUnauthorized: true }, res => { res.resume(); resolve(res.statusCode); }).on('error', reject));
  if (process.env.CHECK_TLS) {
    assert.strictEqual(await get('https://letsencrypt.org/'), 200);
    assert.ok(await get('https://www.cloudflare.com/') < 500);
    await get('https://expired.badssl.com/').then(() => { throw new Error('An expired certificate was accepted.'); }, error => assert.ok(/CERT/.test(error.code), error.code));
  }
  console.log('The service works on Node.js ' + process.versions.node + '.');
}
main().then(() => process.exit(0), error => { console.error(error); process.exit(1); });
