'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { shouldReconnectIdle } = require('./provider-idle');

test('does not restart a socket before its idle threshold', () => {
  assert.equal(shouldReconnectIdle({
    isOpen: true, openedAt: 1000, lastMessageAt: 2000, now: 4999, idleMs: 3000,
  }), false);
});

test('restarts an open socket that never receives market data', () => {
  assert.equal(shouldReconnectIdle({
    isOpen: true, openedAt: 1000, lastMessageAt: null, now: 4000, idleMs: 3000,
  }), true);
});

test('a recent market-data message resets the idle window', () => {
  assert.equal(shouldReconnectIdle({
    isOpen: true, openedAt: 1000, lastMessageAt: 3500, now: 5000, idleMs: 3000,
  }), false);
  assert.equal(shouldReconnectIdle({
    isOpen: true, openedAt: 1000, lastMessageAt: 3500, now: 6500, idleMs: 3000,
  }), true);
});

test('does not restart closed, connecting, or invalid sockets', () => {
  assert.equal(shouldReconnectIdle({ isOpen: false, openedAt: 1000, now: 5000, idleMs: 3000 }), false);
  assert.equal(shouldReconnectIdle({ isOpen: true, openedAt: 0, now: 5000, idleMs: 3000 }), false);
  assert.equal(shouldReconnectIdle({ isOpen: true, openedAt: 1000, now: 5000, idleMs: 0 }), false);
});
