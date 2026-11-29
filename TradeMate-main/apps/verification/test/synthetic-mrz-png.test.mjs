import test from 'node:test';
import assert from 'node:assert/strict';
import { createSyntheticMrzPng } from './synthetic-mrz-png.mjs';

test('generates a bounded PNG fixture with the expected dimensions and signature', () => {
  const image = createSyntheticMrzPng();
  assert.ok(image.length > 0 && image.length <= 5 * 1024 * 1024);
  assert.deepEqual([...image.subarray(0, 8)], [137, 80, 78, 71, 13, 10, 26, 10]);
  assert.equal(image.readUInt32BE(16), 1800);
  assert.equal(image.readUInt32BE(20), 700);
});
