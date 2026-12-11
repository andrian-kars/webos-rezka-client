'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const net = require('node:net');
const { OlderBlockList, splitAddress } = require('../service/older-tv.cjs');

test('the block list for older TVs agrees with the one in Node.js', () => {
  const own = new OlderBlockList(), real = new net.BlockList();
  const rules = [['10.0.0.0', 8, 'ipv4'], ['100.64.0.0', 10, 'ipv4'], ['172.16.0.0', 12, 'ipv4'], ['198.51.100.0', 24, 'ipv4'], ['::', 96, 'ipv6'], ['::1', 128, 'ipv6'], ['fe80::', 10, 'ipv6'], ['fc00::', 7, 'ipv6'], ['2001:db8::', 32, 'ipv6'], ['64:ff9b:1::', 48, 'ipv6'], ['2001::', 23, 'ipv6']];
  for (const rule of rules) { own.addSubnet(...rule); real.addSubnet(...rule); }
  const addresses = ['10.1.2.3', '11.0.0.0', '100.63.255.255', '100.64.0.1', '100.127.255.255', '100.128.0.0', '172.15.255.255', '172.31.0.1', '172.32.0.0', '198.51.100.9', '198.51.101.1', '8.8.8.8'];
  for (const address of addresses) assert.equal(own.check(address, 'ipv4'), real.check(address, 'ipv4'), address);
  for (const address of ['::', '::1', '::2', '::1.2.3.4', 'fe80::1', 'febf::1', 'fec0::1', 'fd00::1', '2001:db8::5', '2001:db9::5', '64:ff9b:1::9', '64:ff9b:2::9', '2001:1ff::1', '2001:200::1', '2606:4700::1111', '1:2:3:4:5:6:7:8']) assert.equal(own.check(address, 'ipv6'), real.check(address, 'ipv6'), address);
  assert.equal(own.check('nonsense', 'ipv4'), false);
  assert.throws(() => own.addSubnet('nonsense', 8, 'ipv4'));
});
test('an address and options become one set of options', () => {
  const calls = [], done = () => {};
  const request = splitAddress((...args) => calls.push(args));
  request(new URL('https://[::1]:8443/a/b?c=d'), { method: 'POST' }, done);
  assert.deepEqual(calls[0], [{ protocol: 'https:', hostname: '::1', path: '/a/b?c=d', port: 8443, method: 'POST' }, done]);
  request({ hostname: 'x' }, done);
  assert.deepEqual(calls[1], [{ hostname: 'x' }, done, undefined]);
});
