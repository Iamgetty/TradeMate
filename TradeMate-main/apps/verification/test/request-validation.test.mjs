import test from 'node:test';
import assert from 'node:assert/strict';
import { validateCreateVerificationRequest, VerificationRequestValidationError } from '../dist/request-validation.js';
import { createSyntheticMrzPng } from './synthetic-mrz-png.mjs';

const validPng = createSyntheticMrzPng().toString('base64');

const now = new Date('2026-11-29T10:00:00.000Z');
const valid = {
  kind: 'government_id',
  countryCode: 'NG',
  subject: { reference: 'integrator-ref-123', type: 'individual' },
  consent: { captured: true, capturedAt: '2026-11-29T09:59:00.000Z', noticeVersion: 'notice-v1' },
  evidence: [{ type: 'government_id_front', mediaType: 'application/pdf', data: 'JVBERi0=' }],
};

test('accepts a minimal government ID request with bounded evidence', () => {
  const result = validateCreateVerificationRequest(valid, now);
  assert.equal(result.kind, 'government_id');
  assert.equal(result.evidence.length, 1);
  assert.equal(result.evidence[0].data, 'JVBERi0=');
});

test('requires evidence appropriate to the verification kind', () => {
  assert.throws(() => validateCreateVerificationRequest({ ...valid, evidence: [] }, now), VerificationRequestValidationError);
  assert.throws(() => validateCreateVerificationRequest({
    ...valid, kind: 'face_match',
    evidence: [{ type: 'government_id_front', mediaType: 'image/jpeg', data: '/9j/' }],
  }, now), VerificationRequestValidationError);
  assert.throws(() => validateCreateVerificationRequest({
    ...valid, kind: 'business_registry',
    subject: { reference: 'business-1', type: 'business' },
  }, now), VerificationRequestValidationError);
});

test('rejects malformed, oversized, duplicate and unexpected evidence fields', () => {
  assert.throws(() => validateCreateVerificationRequest({
    ...valid, evidence: [{ ...valid.evidence[0], data: 'not base64!' }],
  }, now), VerificationRequestValidationError);
  assert.throws(() => validateCreateVerificationRequest({
    ...valid, evidence: [{ ...valid.evidence[0], data: 'A'.repeat(7_000_000) }],
  }, now), VerificationRequestValidationError);
  assert.throws(() => validateCreateVerificationRequest({
    ...valid, evidence: [valid.evidence[0], valid.evidence[0]],
  }, now), VerificationRequestValidationError);
  assert.throws(() => validateCreateVerificationRequest({ ...valid, unexpected: 'value' }, now), VerificationRequestValidationError);
});

test('requires explicit captured consent and rejects future consent timestamps', () => {
  assert.throws(() => validateCreateVerificationRequest({
    ...valid, consent: { ...valid.consent, captured: false },
  }, now), VerificationRequestValidationError);
  assert.throws(() => validateCreateVerificationRequest({
    ...valid, consent: { ...valid.consent, capturedAt: '2027-01-01T00:00:00.000Z' },
  }, now), VerificationRequestValidationError);
});

test('rejects business and individual subject/evidence mismatches', () => {
  assert.throws(() => validateCreateVerificationRequest({
    ...valid, subject: { reference: 'person-1', type: 'business' },
  }, now), VerificationRequestValidationError);
  const business = validateCreateVerificationRequest({
    ...valid, kind: 'business_ownership',
    subject: { reference: 'business-1', type: 'business' },
    evidence: [{ type: 'business_registration', mediaType: 'application/pdf', data: 'JVBERi0=' }],
  }, now);
  assert.equal(business.subject.type, 'business');
});

test('binds request kinds to implemented KYC, KYB and biometric product surfaces', () => {
  assert.equal(validateCreateVerificationRequest(valid, now, 'kyc').kind, 'government_id');
  assert.throws(() => validateCreateVerificationRequest(valid, now, 'aml'), VerificationRequestValidationError);
  assert.throws(() => validateCreateVerificationRequest(valid, now, 'kyb'), VerificationRequestValidationError);
});

test('accepts the initial biometric and KYB evidence shapes only for their matching products', () => {
  const faceMatch = validateCreateVerificationRequest({
    ...valid,
    kind: 'face_match',
    evidence: [
      { type: 'government_id_front', mediaType: 'application/pdf', data: 'JVBERi0=' },
      { type: 'selfie', mediaType: 'image/png', data: validPng },
    ],
  }, now, 'biometric');
  assert.equal(faceMatch.kind, 'face_match');

  const business = validateCreateVerificationRequest({
    ...valid,
    kind: 'business_registry',
    subject: { reference: 'business-ref', type: 'business' },
    evidence: [{ type: 'business_registration', mediaType: 'application/pdf', data: 'JVBERi0=' }],
  }, now, 'kyb');
  assert.equal(business.subject.type, 'business');

  assert.throws(() => validateCreateVerificationRequest({
    ...valid,
    kind: 'liveness',
    evidence: [{ type: 'selfie', mediaType: 'application/pdf', data: 'JVBERi0=' }],
  }, now, 'biometric'), VerificationRequestValidationError);
});

test('rejects evidence whose file signature does not match its declared media type', () => {
  assert.throws(() => validateCreateVerificationRequest({
    ...valid, evidence: [{ ...valid.evidence[0], mediaType: 'image/png', data: validPng }],
  }, now), VerificationRequestValidationError);
  assert.throws(() => validateCreateVerificationRequest({
    ...valid, evidence: [{ ...valid.evidence[0], mediaType: 'image/jpeg', data: validPng }],
  }, now), VerificationRequestValidationError);
});
