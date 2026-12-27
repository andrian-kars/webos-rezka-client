'use strict';
const path = require('path');
const { createDispatcher } = require('../service/dispatch.cjs');
const { createDevServer } = require('./dev-server.cjs');
const fixtureMode = process.env.REZKA_LIVE !== '1';
if (fixtureMode) require('./local-only.cjs');
let provider;
if (fixtureMode) provider = require('./fixture-provider.cjs').createFixtureProvider({ demo: process.env.REZKA_DEMO === '1' });
else {
  const { RezkaTransport } = require('../service/transport.cjs');
  const { createProvider } = require('../service/provider.cjs');
  const transport = new RezkaTransport({ sessionFile: path.join(__dirname, '..', '.state', 'live-session.json'), minGapMs: Number(process.env.REZKA_GAP_MS) || undefined });
  provider = createProvider({ transport, progressFile: path.join(__dirname, '..', '.state', 'live-progress.json') });
}
const server = createDevServer({ dispatch: createDispatcher(provider), fixture: fixtureMode ? provider : null, mediaFile: path.join(__dirname, '..', '.state', 'test-video.mp4') });
const port = Number(process.env.SERVICE_PORT || 5174);
server.listen(port, '127.0.0.1', () => console.log(`Rezka development service: http://127.0.0.1:${port} (${fixtureMode ? 'demo data, nothing leaves this computer' : 'LIVE: every action is a request to the site'})`));
for (const event of ['SIGINT', 'SIGTERM']) process.on(event, () => server.close(() => process.exit(0)));
