'use strict';
// What Node.js 8 and 12 lack, which webOS 5 to 23 run. Only the build for older TVs loads this file, before anything else.
const url = require('node:url');
const net = require('node:net');
const http = require('node:http');
const https = require('node:https');

function add(target, name, value) {
  if (!(name in target)) Object.defineProperty(target, name, { value, writable: true, configurable: true });
}
add(global, 'URL', url.URL);
add(global, 'URLSearchParams', url.URLSearchParams);
add(global, 'queueMicrotask', work => { Promise.resolve().then(work); });
add(Object, 'fromEntries', entries => {
  const result = {};
  for (const [key, value] of entries) result[key] = value;
  return result;
});
function flat(list, depth = 1) { return list.reduce((all, item) => all.concat(Array.isArray(item) && depth > 1 ? flat(item, depth - 1) : item), []); }
add(Array.prototype, 'flat', function (depth) { return flat(this, depth); });
add(Array.prototype, 'flatMap', function (map, self) { return flat(this.map(map, self)); });
add(String.prototype, 'matchAll', function (pattern) {
  const text = String(this), copy = new RegExp(pattern.source, pattern.flags), found = [];
  for (let match; (match = copy.exec(text));) { found.push(match); if (!match[0]) copy.lastIndex++; }
  return found[Symbol.iterator]();
});

// Returns the address as a list of 16-bit numbers, or null.
function numbers(address, type) {
  if (type === 'ipv4') {
    if (net.isIP(address) !== 4) return null;
    const [a, b, c, d] = address.split('.').map(Number);
    return [a * 256 + b, c * 256 + d];
  }
  if (net.isIP(address) !== 6) return null;
  let text = address.split('%')[0];
  const dotted = text.match(/\d+\.\d+\.\d+\.\d+$/);
  if (dotted) text = text.slice(0, -dotted[0].length) + numbers(dotted[0], 'ipv4').map(value => value.toString(16)).join(':');
  const [start, end] = text.split('::').map(part => part ? part.split(':').map(value => parseInt(value, 16)) : []);
  return end ? [...start, ...new Array(8 - start.length - end.length).fill(0), ...end] : start;
}
class OlderBlockList {
  constructor() { this.rules = []; }
  addSubnet(address, prefix, type = 'ipv4') {
    const value = numbers(address, type);
    if (!value) throw new TypeError('Invalid address.');
    this.rules.push({ value, prefix, type });
  }
  check(address, type = 'ipv4') {
    const value = numbers(address, type);
    return !!value && this.rules.some(rule => rule.type === type && rule.value.every((part, index) => {
      const ignored = Math.min(16, Math.max(0, (index + 1) * 16 - rule.prefix));
      return part >> ignored === value[index] >> ignored;
    }));
  }
}
add(net, 'BlockList', OlderBlockList);

// Before Node.js 10.9 a request takes either an address or options, not both.
function splitAddress(request) {
  return (address, options, done) => {
    if (!(address instanceof url.URL) || !options || typeof options !== 'object') return request(address, options, done);
    const target = { protocol: address.protocol, hostname: address.hostname.replace(/^\[|\]$/g, ''), path: address.pathname + address.search };
    if (address.port) target.port = Number(address.port);
    return request(Object.assign(target, options), done);
  };
}
const [major, minor] = process.versions.node.split('.').map(Number);
if (major < 10 || major === 10 && minor < 9) {
  for (const client of [http, https]) for (const name of ['request', 'get']) client[name] = splitAddress(client[name].bind(client));
}

module.exports = { OlderBlockList, splitAddress };
