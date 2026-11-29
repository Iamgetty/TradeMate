import { randomUUID } from 'node:crypto';
import type { Metadusk IdentityPersistence, TenantAdminMembershipRecord } from './repository-contracts.js';
import type { AuthorizedTenantAdminContext } from './tenant-admin-authorization.js';
import { requireTenantAdminRole } from './tenant-admin-authorization.js';

export class TenantAdminMembershipLifecycleError extends Error {
  constructor(message = 'The tenant administrator membership operation could not be completed.') {
    super(message);
    this.name = 'TenantAdminMembershipLifecycleError';
  }
}

export interface AddTenantAdminInput {
  issuer: string;
  subject: string;
}

/** Owner-controlled lifecycle. New invitations are limited to the admin role;
 * owner creation/transfer requires a separate, explicitly designed workflow. */
export async function addTenantAdmin(
  persistence: Metadusk IdentityPersistence,
  actor: AuthorizedTenantAdminContext,
  input: AddTenantAdminInput,
  now: Date = new Date(),
): Promise<TenantAdminMembershipRecord> {
  requireTenantAdminRole(actor, 'owner');
  if (!Number.isFinite(now.getTime()) ||
      typeof input.issuer !== 'string' || !/^https:\/\//.test(input.issuer) ||
      typeof input.subject !== 'string' || input.subject.length < 1 ||
      input.subject.length > 255 || /[\x00-\x1f\x7f]/.test(input.subject)) {
    throw new TenantAdminMembershipLifecycleError('A valid external identity is required.');
  }
  let issuerUrl: URL;
  try { issuerUrl = new URL(input.issuer); } catch {
    throw new TenantAdminMembershipLifecycleError('A valid external identity is required.');
  }
  if (issuerUrl.protocol !== 'https:' || issuerUrl.username || issuerUrl.password ||
      issuerUrl.search || issuerUrl.hash) {
    throw new TenantAdminMembershipLifecycleError('A valid external identity is required.');
  }

  const createdAt = now.toISOString();
  return persistence.withTransaction(async (tx) => {
    const existing = await tx.tenantAdmins.findByIdentity(actor.tenantId, input.issuer, input.subject);
    if (existing) throw new TenantAdminMembershipLifecycleError('The identity already has a tenant membership.');
    const membership = await tx.tenantAdmins.create({
      id: randomUUID(),
      tenantId: actor.tenantId,
      identityIssuer: input.issuer,
      identitySubject: input.subject,
      role: 'admin',
      status: 'active',
      createdAt,
      updatedAt: createdAt,
    });
    await tx.audit.append({
      id: randomUUID(),
      tenantId: actor.tenantId,
      actorType: 'tenant_admin',
      actorId: actor.membershipId,
      action: 'tenant_admin.created',
      targetType: 'tenant_admin_membership',
      targetId: membership.id,
      occurredAt: createdAt,
      requestId: actor.requestId,
      metadata: { role: 'admin' },
    });
    return membership;
  });
}

export async function suspendTenantAdmin(
  persistence: Metadusk IdentityPersistence,
  actor: AuthorizedTenantAdminContext,
  membershipId: string,
  now: Date = new Date(),
): Promise<void> {
  requireTenantAdminRole(actor, 'owner');
  if (!membershipId || membershipId === actor.membershipId || !Number.isFinite(now.getTime())) {
    throw new TenantAdminMembershipLifecycleError();
  }
  const updatedAt = now.toISOString();
  await persistence.withTransaction(async (tx) => {
    const target = await tx.tenantAdmins.findById(actor.tenantId, membershipId);
    // This operation deliberately cannot suspend an owner. That prevents the
    // lifecycle API from ever removing the final owner from a tenant.
    if (!target || target.tenantId !== actor.tenantId || target.role !== 'admin' || target.status !== 'active') {
      throw new TenantAdminMembershipLifecycleError();
    }
    const changed = await tx.tenantAdmins.transitionStatus(actor.tenantId, membershipId, 'active', 'suspended', updatedAt);
    if (!changed) throw new TenantAdminMembershipLifecycleError();
    await tx.audit.append({
      id: randomUUID(),
      tenantId: actor.tenantId,
      actorType: 'tenant_admin',
      actorId: actor.membershipId,
      action: 'tenant_admin.suspended',
      targetType: 'tenant_admin_membership',
      targetId: membershipId,
      occurredAt: updatedAt,
      requestId: actor.requestId,
      metadata: { previousStatus: 'active' },
    });
  });
}
export async function reactivateTenantAdmin(
  persistence: Metadusk IdentityPersistence,
  actor: AuthorizedTenantAdminContext,
  membershipId: string,
  now: Date = new Date(),
): Promise<void> {
  requireTenantAdminRole(actor, 'owner');
  if (!membershipId || membershipId === actor.membershipId || !Number.isFinite(now.getTime())) {
    throw new TenantAdminMembershipLifecycleError();
  }
  const updatedAt = now.toISOString();
  await persistence.withTransaction(async (tx) => {
    const target = await tx.tenantAdmins.findById(actor.tenantId, membershipId);
    if (!target || target.tenantId !== actor.tenantId || target.role !== 'admin' || target.status !== 'suspended') {
      throw new TenantAdminMembershipLifecycleError();
    }
    const changed = await tx.tenantAdmins.transitionStatus(actor.tenantId, membershipId, 'suspended', 'active', updatedAt);
    if (!changed) throw new TenantAdminMembershipLifecycleError();
    await tx.audit.append({
      id: randomUUID(),
      tenantId: actor.tenantId,
      actorType: 'tenant_admin',
      actorId: actor.membershipId,
      action: 'tenant_admin.reactivated',
      targetType: 'tenant_admin_membership',
      targetId: membershipId,
      occurredAt: updatedAt,
      requestId: actor.requestId,
      metadata: { previousStatus: 'suspended' },
    });
  });
}
