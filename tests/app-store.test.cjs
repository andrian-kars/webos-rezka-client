'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { createAppStore } = require('../service/app-store.cjs');
const { createProgressStore } = require('../service/progress.cjs');

function service() {
  const calls = [], restored = [];
  const store = createAppStore(['session', 'progress']);
  const rpc = store.wrap(async request => { calls.push(request.method); if (request.method === 'login') store.set('session', 'signed-in'); return { returnValue: true, result: 1 }; }, () => restored.push(store.get('session')));
  return { store, rpc, calls, restored };
}

test('a new service asks for the saved data once, before doing anything', async () => {
  const { rpc, calls, restored } = service();
  assert.equal((await rpc({ method: 'status', store: { id: '', revisions: {} } })).errorCode, 'STORE_REQUIRED');
  assert.equal((await rpc({ method: 'status' })).errorCode, 'STORE_REQUIRED');
  assert.deepEqual(calls, []);
  assert.deepEqual(await rpc({ method: 'status', store: { saved: { session: 'old', other: 'x' } } }), { returnValue: true, result: 1 });
  await rpc({ method: 'status', store: { saved: { session: 'stale' } } });
  assert.deepEqual(restored, ['old']);
});

test('changed data is returned until the app has seen it', async () => {
  const { rpc } = service();
  const reply = await rpc({ method: 'login', store: { saved: {} } });
  assert.deepEqual(reply.store.parts, { session: { revision: 1, data: 'signed-in' } });
  assert.deepEqual((await rpc({ method: 'status', store: { id: '', revisions: {} } })).store, reply.store);
  assert.deepEqual((await rpc({ method: 'status', store: { id: 'another', revisions: { session: 1 } } })).store, reply.store);
  assert.equal((await rpc({ method: 'status', store: { id: reply.store.id, revisions: { session: 1 } } })).store, undefined);
});

test('watch positions kept by the app survive a restart, are bounded and tolerate bad data', () => {
  let saved;
  const open = () => createProgressStore({ load: () => saved, save: data => { saved = data; } });
  const movie = (id, position) => ({ id: String(id), translatorId: '1', position, duration: 100, completed: false });
  open().set('91', movie(1, 5));
  assert.equal(open().get('91', movie(1, 0)).position, 5);
  const progress = open();
  for (let id = 2; id <= 200; id++) progress.set('91', movie(id, 1));
  progress.set('91', movie(1, 9));
  progress.set('91', movie(201, 1));
  assert.equal(Object.keys(JSON.parse(saved).entries).length, 200);
  assert.equal(open().get('91', movie(1, 0)).position, 9);
  assert.equal(open().get('91', movie(2, 0)), null);
  saved = '{broken';
  assert.equal(open().get('91', movie(1, 0)), null);
});
