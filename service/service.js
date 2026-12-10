'use strict';
const Service = require('webos-service');
const { RezkaTransport } = require('./transport.cjs');
const { createProvider } = require('./provider.cjs');
const { createDispatcher } = require('./dispatch.cjs');
const { createProgressStore } = require('./progress.cjs');
const { createAppStore } = require('./app-store.cjs');

const service = new Service('io.github.tmichaelan.app.rezkaclient.service');
const store = createAppStore(['session', 'progress']);
const transport = new RezkaTransport({ mirror: 'https://hdrezka-home.tv', onSessionChange: data => store.set('session', data) });
const progress = createProgressStore({ load: () => store.get('progress'), save: data => store.set('progress', data) });
const dispatch = store.wrap(createDispatcher(createProvider({ transport, progress })), () => transport.restoreSession(store.get('session')));
service.register('rpc', message => {
  dispatch(message.payload).then(reply => message.respond(reply));
});
