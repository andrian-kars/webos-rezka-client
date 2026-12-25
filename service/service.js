'use strict';
const Service = require('webos-service');
const { RezkaTransport } = require('./transport.cjs');
const { createProvider } = require('./provider.cjs');
const { createDispatcher } = require('./dispatch.cjs');
const { createProgressStore } = require('./progress.cjs');
const { createAppStore } = require('./app-store.cjs');

const service = new Service('io.github.andriankars.rezkaclient.service');
const store = createAppStore(['session', 'progress', 'account']);
const transport = new RezkaTransport({ onSessionChange: data => store.set('session', data) });
const progress = createProgressStore({ load: () => store.get('progress'), save: data => store.set('progress', data) });
const provider = createProvider({ transport, progress, memory: { save: data => store.set('account', data) } });
const dispatch = store.wrap(createDispatcher(provider), () => { if (transport.restoreSession(store.get('session'))) provider.restore(store.get('account')); });
service.register('rpc', message => {
  dispatch(message.payload).then(reply => message.respond(reply));
});
