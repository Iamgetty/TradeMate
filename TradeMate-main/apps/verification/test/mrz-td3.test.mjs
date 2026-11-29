import test from 'node:test';
import assert from 'node:assert/strict';
import { parseTd3PassportMrz } from '../dist/mrz-td3.js';

const validSample = [
  'P<UTOERIKSSON<<ANNA<MARIA<<<<<<<<<<<<<<<<<<<',
  'L898902C36UTO7408122F1204159ZE184226B<<<<<10',
].join('\n');

test('parses known ICAO TD3 passport example and validates check digits', () => {
  const parsed = parseTd3PassportMrz(validSample);
  assert.ok(parsed);
  assert.equal(parsed.surname, 'ERIKSSON');
  assert.equal(parsed.givenNames, 'ANNA MARIA');
  assert.equal(parsed.documentNumber, 'L898902C3');
  assert.equal(parsed.nationality, 'UTO');
  assert.equal(parsed.birthDateYYMMDD, '740812');
  assert.equal(parsed.expiryDateYYMMDD, '120415');
  assert.ok(parsed.valid);
  assert.ok(Object.values(parsed.checks).every(Boolean));
});

test('rejects malformed line lengths, non-passport type, and invalid alphabet', () => {
  assert.equal(parseTd3PassportMrz('short\nline'), null);
  assert.equal(parseTd3PassportMrz(validSample.replace('P<UTO', 'I<UTO')), null);
  assert.equal(parseTd3PassportMrz(validSample.replace('ERIKSSON', 'ERIKSSON!')), null);
});

test('reports invalid checksum without falsely marking MRZ valid', () => {
  const bad = validSample.replace('7408122', '7408123');
  const parsed = parseTd3PassportMrz(bad);
  assert.ok(parsed);
  assert.equal(parsed.checks.birthDate, false);
  assert.equal(parsed.valid, false);
});
