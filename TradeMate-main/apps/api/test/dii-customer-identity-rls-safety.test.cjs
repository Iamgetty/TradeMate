'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { resolveTestConnectionString } = require('../scripts/test-dii-customer-identity-rls');

test('DII customer RLS qualification requires its explicit database variable', () => {
  assert.throws(() => resolveTestConnectionString({
    DATABASE_URL: 'postgres://postgres:secret@localhost:5432/trademate_test',
  }), /DII_CUSTOMER_RLS_TEST_DATABASE_URL is required/);
});

test('DII customer RLS qualification accepts an explicitly named loopback test database', () => {
  const url = 'postgres://postgres:test@127.0.0.1:5432/trademate_test';
  assert.equal(resolveTestConnectionString({ DII_CUSTOMER_RLS_TEST_DATABASE_URL: url }), url);
});

test('DII customer RLS qualification rejects remote hosts and non-test database names', () => {
  assert.throws(() => resolveTestConnectionString({
    DII_CUSTOMER_RLS_TEST_DATABASE_URL: 'postgres://user:pass@db.example.com:5432/trademate_test',
  }), /loopback PostgreSQL/);
  assert.throws(() => resolveTestConnectionString({
    DII_CUSTOMER_RLS_TEST_DATABASE_URL: 'postgres://user:pass@localhost:5432/trademate',
  }), /test\/CI database/);
});

test('DII customer RLS qualification rejects URL query overrides', () => {
  assert.throws(() => resolveTestConnectionString({
    DII_CUSTOMER_RLS_TEST_DATABASE_URL: 'postgres://user:pass@localhost:5432/trademate_test?host=remote.example',
  }), /must not contain query parameters/);
});
