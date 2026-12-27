'use strict';
// Loaded before the tests and the demo mode: from here on this process can reach this computer only. The site bans the
// address and the account behind automated requests, so nothing but a deliberate live run may ever send it one.
const net = require('node:net');
const dns = require('node:dns');

const local = host => !host || host === 'localhost' || host === '::1' || host === '0.0.0.0' || host === '::' || /^127\./.test(host);
const refuse = host => Object.assign(new Error(`Blocked a connection to ${host}: tests and demo mode stay on this computer.`), { code: 'LOCAL_ONLY' });

const connect = net.Socket.prototype.connect;
net.Socket.prototype.connect = function (...args) {
  // Node calls this with (options), (port, host), (path), or an array of these already put in order.
  const [first, second] = Array.isArray(args[0]) ? args[0] : args;
  const host = first && typeof first === 'object' ? first.host : typeof second === 'string' ? second : undefined;
  if (local(host)) return connect.apply(this, args);
  process.nextTick(() => this.destroy(refuse(host)));
  return this;
};

for (const target of [dns, dns.promises]) {
  const lookup = target.lookup;
  target.lookup = function (host, ...rest) {
    if (local(host) || net.isIP(host)) return lookup.call(this, host, ...rest);
    const callback = rest[rest.length - 1];
    if (typeof callback !== 'function') return Promise.reject(refuse(host));
    process.nextTick(callback, refuse(host));
  };
}
globalThis[Symbol.for('rezka.local-only')] = true;
