/**
 * Payload-First Security Test Suite Specification for Veridian Risk Firestore Rules.
 * Validates the 12 adversarial payloads defined in security_spec.md against
 * blueprint bounds and access invariants.
 */

import blueprint from './firebase-blueprint.json';

export interface SecurityPayloadTest {
  id: number;
  name: string;
  collection: string;
  operation: 'get' | 'list' | 'create' | 'update' | 'delete';
  expected: 'PERMISSION_DENIED';
  payload?: Record<string, unknown>;
  reason: string;
}

export const dirtyDozenTests: SecurityPayloadTest[] = [
  {
    id: 1,
    name: 'Shadow Field Injection on Alert Create',
    collection: '/fraud_alerts/alert_01',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    payload: { alertId: 'alert_01', isVerified: true },
    reason: 'Blocked by keys().hasOnly() strict blueprint gate.'
  },
  {
    id: 2,
    name: 'Role Self-Escalation on User Registration',
    collection: '/users/user_1',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    payload: { uid: 'user_1', role: 'admin' },
    reason: 'Self-registration strictly restricted to role == analyst.'
  },
  {
    id: 3,
    name: 'Role Privilege Escalation on Profile Update',
    collection: '/users/user_1',
    operation: 'update',
    expected: 'PERMISSION_DENIED',
    payload: { role: 'admin' },
    reason: 'affectedKeys().hasOnly([displayName, updatedAt]) blocks role changes.'
  },
  {
    id: 4,
    name: 'Unverified Admin Email Spoof',
    collection: '/admins/attacker_uid',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    reason: 'isAdmin() requires request.auth.token.email_verified == true.'
  },
  {
    id: 5,
    name: 'Cross-User PII Read',
    collection: '/users/victim_uid',
    operation: 'get',
    expected: 'PERMISSION_DENIED',
    reason: 'PII isolation limits read to isOwner(userId) || isAdmin().'
  },
  {
    id: 6,
    name: 'ID Poisoning',
    collection: '/fraud_alerts/bad$id_poison',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    reason: 'isValidId() enforces ^[a-zA-Z0-9_\\-]+$ and <= 128 chars.'
  },
  {
    id: 7,
    name: 'Timestamp Forgery',
    collection: '/fraud_alerts/alert_02',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    payload: { createdAt: '2020-01-01T00:00:00Z' },
    reason: 'Temporal integrity mandates createdAt == request.time.'
  },
  {
    id: 8,
    name: 'Terminal State Re-opening',
    collection: '/fraud_alerts/alert_confirmed',
    operation: 'update',
    expected: 'PERMISSION_DENIED',
    payload: { triageStatus: 'OPEN' },
    reason: 'Terminal state lock blocks non-admin mutation of CONFIRMED_FRAUD/FALSE_POSITIVE.'
  },
  {
    id: 9,
    name: 'Audit Log Tampering',
    collection: '/audit_logs/log_01',
    operation: 'delete',
    expected: 'PERMISSION_DENIED',
    reason: 'audit_logs enforces allow update, delete: if false.'
  },
  {
    id: 10,
    name: 'Owner Hijacking',
    collection: '/model_versions/mv_01',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    payload: { ownerId: 'other_user_uid' },
    reason: 'Create rule mandates incoming().ownerId == request.auth.uid.'
  },
  {
    id: 11,
    name: 'Value Poisoning on Allowed Update Field',
    collection: '/fraud_alerts/alert_01',
    operation: 'update',
    expected: 'PERMISSION_DENIED',
    payload: { analystNotes: 'x'.repeat(501) },
    reason: 'isValidFraudAlert() enforces analystNotes.size() <= 500 on every update.'
  },
  {
    id: 12,
    name: 'Unscoped Collection Scraping',
    collection: '/fraud_alerts',
    operation: 'list',
    expected: 'PERMISSION_DENIED',
    reason: 'allow list mandates resource.data.ownerId == request.auth.uid || isAdmin().'
  }
];

export function verifyBlueprintCoverage(): boolean {
  const collections = Object.keys(blueprint.firestore ?? {});
  return collections.length === 7 && dirtyDozenTests.length === 12;
}
