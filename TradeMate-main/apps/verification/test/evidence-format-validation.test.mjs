import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { hasValidImageContainer } from '../dist/evidence-format-validation.js';
import { createSyntheticMrzPng } from './synthetic-mrz-png.mjs';

test('accepts structurally valid synthetic PNG evidence', () => {
  const png = createSyntheticMrzPng();
  assert.equal(hasValidImageContainer(png, 'image/png'), true);
  png.fill(0);
});

test('rejects truncated PNG, corrupt chunk CRC and trailing polyglot bytes', () => {
  const png = createSyntheticMrzPng();
  assert.equal(hasValidImageContainer(png.subarray(0, png.length - 1), 'image/png'), false);
  const corrupt = Buffer.from(png);
  corrupt[corrupt.length - 5] ^= 0xff;
  assert.equal(hasValidImageContainer(corrupt, 'image/png'), false);
  const polyglot = Buffer.concat([png, Buffer.from('MZ executable payload')]);
  assert.equal(hasValidImageContainer(polyglot, 'image/png'), false);
  png.fill(0);
  corrupt.fill(0);
  polyglot.fill(0);
});

test('rejects malformed, oversized-dimension and decompression-bomb PNGs', () => {
  assert.equal(hasValidImageContainer(Buffer.from('iVBORw0KGgo=', 'base64'), 'image/png'), false);
  const png = createSyntheticMrzPng();
  const oversized = Buffer.from(png);
  oversized.writeUInt32BE(0xffffffff, 16);
  assert.equal(hasValidImageContainer(oversized, 'image/png'), false);
  png.fill(0);
  oversized.fill(0);
});

test('accepts complete bounded JPEG and rejects truncated or appended data', () => {
  const rendered = spawnSync('convert', ['-size', '8x8', 'xc:white', '-quality', '80', 'jpeg:-'], {
    encoding: null, maxBuffer: 1024 * 1024,
  });
  assert.equal(rendered.status, 0, 'ImageMagick JPEG fixture renderer must succeed');
  const jpeg = rendered.stdout;
  assert.equal(hasValidImageContainer(jpeg, 'image/jpeg'), true);
  assert.equal(hasValidImageContainer(jpeg.subarray(0, jpeg.length - 2), 'image/jpeg'), false);
  assert.equal(hasValidImageContainer(Buffer.concat([jpeg, Buffer.from('trailing')]), 'image/jpeg'), false);
  jpeg.fill(0);
});

test('does not accept image bytes under a different media type', () => {
  const png = createSyntheticMrzPng();
  assert.equal(hasValidImageContainer(png, 'image/jpeg'), false);
  assert.equal(hasValidImageContainer(png, 'application/pdf'), false);
  png.fill(0);
});
