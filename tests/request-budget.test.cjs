'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { createSite } = require('./fixtures/site.cjs');

/** The app's side of the service: it keeps the service's data and returns it after a restart. */
function createApp(site) {
  const saved = { session: site.session() };
  let id = '', revisions = {};
  const send = (method, params, withData) => site.rpc({ method, params, store: { id, revisions, ...(withData ? { saved } : {}) } });
  return {
    saved,
    async call(method, params = {}) {
      let reply = await send(method, params, false);
      if (reply.errorCode === 'STORE_REQUIRED') reply = await send(method, params, true);
      if (reply.store) {
        if (reply.store.id !== id) { id = reply.store.id; revisions = {}; }
        for (const [name, part] of Object.entries(reply.store.parts)) { revisions[name] = part.revision; saved[name] = part.data; }
      }
      return reply;
    },
  };
}
const position = (site, seconds) => ({ id: '100', url: site.address(100), translatorId: '1', season: 1, episode: 2, position: seconds, duration: 2800, completed: false, updatedAt: new Date().toISOString() });
const sent = site => site.requests.map(request => request.what);

// The player saves every 10 seconds, and the TV may stop the service between any two saves.
for (const restarts of [false, true]) {
  test(`a 45-minute episode costs at most 3 requests ${restarts ? 'when the TV restarts the service before every save' : 'while the service stays up'}`, async t => {
    const site = createSite(); t.after(() => site.close());
    const app = createApp(site);
    assert.equal((await app.call('status')).result.account.name, 'Tester');
    site.requests.length = 0;
    const before = site.starts;
    let last;
    for (let save = 1; save <= 270; save++) { if (restarts) site.stopService(); last = await app.call('saveProgress', position(site, save * 10)); }
    assert.equal(site.starts - before, restarts ? 270 : 0);
    assert.equal(last.result.progress.position, 2700);
    assert.equal(last.result.episodeSynced, true);
    assert.equal(sent(site).filter(what => what.startsWith('POST /ajax/send_save/')).length, 1, sent(site).join('\n'));
    assert.ok(site.requests.length <= 3, sent(site).join('\n'));
  });
}

test('after the site refuses access, saving and signing out send nothing more', async t => {
  const site = createSite(); t.after(() => site.close());
  const app = createApp(site);
  await app.call('status');
  site.requests.length = 0;
  site.block();
  let last;
  for (let save = 1; save <= 100; save++) { site.stopService(); last = await app.call('saveProgress', position(site, save * 10)); }
  assert.equal(last.result.syncError.code, 'ACCESS_DENIED');
  assert.equal(last.result.progress.position, 1000);
  assert.equal(site.requests.length, 1, sent(site).join('\n'));
  site.stopService();
  assert.equal((await app.call('logout')).returnValue, true);
  assert.equal(site.requests.length, 1, sent(site).join('\n'));
  assert.deepEqual(JSON.parse(app.saved.session).jar.cookies, []);
});

test('a series that opens with a Ukrainian voiceover costs one request more than its page', async t => {
  const site = createSite(); t.after(() => site.close());
  const app = createApp(site);
  await app.call('status');
  site.requests.length = 0;
  const page = (await app.call('details', { url: site.address(220) })).result;
  assert.equal(page.selectedTranslatorId, '1');
  const ukrainian = page.translators.find(item => item.language === 'uk');
  assert.deepEqual(ukrainian, { id: '358', name: 'HDrezka Studio', language: 'uk' });
  assert.equal((await app.call('details', { url: site.address(220), translatorId: ukrainian.id })).result.selectedTranslatorId, '358');
  // Asked for again, both come from what the service has.
  await app.call('details', { url: site.address(220), translatorId: ukrainian.id });
  assert.deepEqual(sent(site), ['GET /series/drama/220-title-220-2020.html', 'POST /ajax/get_cdn_series/ (get_episodes)']);
});
