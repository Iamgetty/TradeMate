import test from 'node:test';
import assert from 'node:assert/strict';
import {
  addTenantAdmin,
  suspendTenantAdmin,
  reactivateTenantAdmin,
  TenantAdminMembershipLifecycleError,
} from '../dist/tenant-admin-membership-lifecycle.js';
import { TenantAdminAuthorizationError } from '../dist/tenant-admin-authorization.js';

const owner = { tenantId: 'tenant-1', actorId: 'owner-1', membershipId: 'owner-1', role: 'owner', requestId: 'request-1' };
const admin = { ...owner, actorId: 'admin-1', membershipId: 'admin-1', role: 'admin' };
const ownerRecord = { id: 'owner-1', tenantId: 'tenant-1', identityIssuer: 'https://id.example/', identitySubject: 'owner-sub', role: 'owner', status: 'active', createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z' };

function fakePersistence({ beforeTransition } = {}) {
  const memberships = new Map([[ownerRecord.id, ownerRecord]]);
  const audits = [];
  let transactions = 0;
  const tx = {
    tenantAdmins: {
      async findByIdentity(tenantId, issuer, subject) {
        return [...memberships.values()].find(x => x.tenantId === tenantId && x.identityIssuer === issuer && x.identitySubject === subject) ?? null;
      },
      async findById(tenantId, id) {
        const record = memberships.get(id);
        return record?.tenantId === tenantId ? record : null;
      },
      async create(record) { memberships.set(record.id, record); return record; },
      async transitionStatus(tenantId, id, expectedStatus, nextStatus, updatedAt) {
        beforeTransition?.({ memberships, tenantId, id, expectedStatus, nextStatus });
        const record = memberships.get(id);
        if (!record || record.tenantId !== tenantId || record.status !== expectedStatus) return false;
        memberships.set(id, { ...record, status: nextStatus, updatedAt });
        return true;
      },
    },
    audit: { async append(event) { audits.push(event); } },
  };
  return {
    memberships, audits,
    get transactions() { return transactions; },
    async withTransaction(work) { transactions++; return work(tx); },
  };
}

test('owner can add an admin with an audit event in the same transaction', async () => {
  const db = fakePersistence();
  const result = await addTenantAdmin(db, owner, { issuer: 'https://id.example/', subject: 'opaque-subject' }, new Date('2026-11-29T00:00:00.000Z'));
  assert.equal(result.role, 'admin');
  assert.equal(result.status, 'active');
  assert.equal(result.tenantId, owner.tenantId);
  assert.equal(db.audits[0].action, 'tenant_admin.created');
  assert.equal(db.audits[0].targetId, result.id);
  assert.equal(db.transactions, 1);
});

test('non-owner cannot add or suspend admins', async () => {
  const db = fakePersistence();
  await assert.rejects(() => addTenantAdmin(db, admin, { issuer: 'https://id.example/', subject: 'new-subject' }), TenantAdminAuthorizationError);
  await assert.rejects(() => suspendTenantAdmin(db, admin, 'admin-2'), TenantAdminAuthorizationError);
  assert.equal(db.transactions, 0);
});

test('duplicate identity and malformed external identity are rejected', async () => {
  const db = fakePersistence();
  await assert.rejects(() => addTenantAdmin(db, owner, { issuer: ownerRecord.identityIssuer, subject: ownerRecord.identitySubject }), TenantAdminMembershipLifecycleError);
  await assert.rejects(() => addTenantAdmin(db, owner, { issuer: 'http://id.example/', subject: 'x' }), TenantAdminMembershipLifecycleError);
  await assert.rejects(() => addTenantAdmin(db, owner, { issuer: 'https://id.example/', subject: 'bad\u0000subject' }), TenantAdminMembershipLifecycleError);
  assert.equal(db.memberships.size, 1);
});

test('owner can suspend an active admin and audit it atomically', async () => {
  const db = fakePersistence();
  db.memberships.set('admin-2', { ...ownerRecord, id: 'admin-2', role: 'admin', identitySubject: 'admin-sub' });
  await suspendTenantAdmin(db, owner, 'admin-2', new Date('2026-11-29T00:00:00.000Z'));
  assert.equal(db.memberships.get('admin-2').status, 'suspended');
  assert.equal(db.audits[0].action, 'tenant_admin.suspended');
  assert.equal(db.audits[0].targetId, 'admin-2');
  assert.equal(db.transactions, 1);
});

test('owner cannot suspend any owner, itself, a cross-tenant member or an inactive admin', async () => {
  const db = fakePersistence();
  db.memberships.set('admin-2', { ...ownerRecord, id: 'admin-2', role: 'admin', identitySubject: 'admin-sub', status: 'suspended' });
  db.memberships.set('owner-2', { ...ownerRecord, id: 'owner-2', identitySubject: 'owner-two' });
  db.memberships.set('other-tenant-admin', { ...ownerRecord, id: 'other-tenant-admin', tenantId: 'tenant-2', role: 'admin' });
  await assert.rejects(() => suspendTenantAdmin(db, owner, 'owner-1'), TenantAdminMembershipLifecycleError);
  await assert.rejects(() => suspendTenantAdmin(db, owner, 'owner-2'), TenantAdminMembershipLifecycleError);
  await assert.rejects(() => suspendTenantAdmin(db, owner, 'admin-2'), TenantAdminMembershipLifecycleError);
  await assert.rejects(() => suspendTenantAdmin(db, owner, 'other-tenant-admin'), TenantAdminMembershipLifecycleError);
  assert.equal(db.audits.length, 0);
});

test('owner can reactivate a suspended admin and audit it atomically', async () => {
  const db = fakePersistence();
  db.memberships.set('admin-2', { ...ownerRecord, id: 'admin-2', role: 'admin', identitySubject: 'admin-sub', status: 'suspended' });
  await reactivateTenantAdmin(db, owner, 'admin-2', new Date('2026-11-29T00:00:00.000Z'));
  assert.equal(db.memberships.get('admin-2').status, 'active');
  assert.equal(db.audits[0].action, 'tenant_admin.reactivated');
  assert.equal(db.audits[0].targetId, 'admin-2');
  assert.equal(db.transactions, 1);
});

test('reactivation rejects owners, active admins and cross-tenant targets', async () => {
  const db = fakePersistence();
  db.memberships.set('admin-active', { ...ownerRecord, id: 'admin-active', role: 'admin', identitySubject: 'active-admin' });
  db.memberships.set('admin-suspended', { ...ownerRecord, id: 'admin-suspended', role: 'admin', identitySubject: 'suspended-admin', status: 'suspended' });
  db.memberships.set('other-tenant-admin', { ...ownerRecord, id: 'other-tenant-admin', tenantId: 'tenant-2', role: 'admin', status: 'suspended' });
  await assert.rejects(() => reactivateTenantAdmin(db, owner, 'owner-1'), TenantAdminMembershipLifecycleError);
  await assert.rejects(() => reactivateTenantAdmin(db, owner, 'admin-active'), TenantAdminMembershipLifecycleError);
  await assert.rejects(() => reactivateTenantAdmin(db, owner, 'other-tenant-admin'), TenantAdminMembershipLifecycleError);
  assert.equal(db.audits.length, 0);
});


test('concurrent membership state change fails compare-and-set without writing a misleading audit event', async () => {
  const db = fakePersistence({
    beforeTransition({ memberships, id }) {
      const record = memberships.get(id);
      memberships.set(id, { ...record, status: 'suspended' });
    },
  });
  db.memberships.set('admin-2', { ...ownerRecord, id: 'admin-2', role: 'admin', identitySubject: 'admin-sub' });
  await assert.rejects(() => suspendTenantAdmin(db, owner, 'admin-2', new Date('2026-11-29T00:00:00.000Z')), TenantAdminMembershipLifecycleError);
  assert.equal(db.memberships.get('admin-2').status, 'suspended');
  assert.equal(db.audits.length, 0);
});
