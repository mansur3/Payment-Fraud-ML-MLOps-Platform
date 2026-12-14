# Veridian Risk — Firestore Security Specification

## 1. Data Invariants
1. **Default Deny**: All unmatched paths deny read and write unconditionally.
2. **Email Verification Mandate**: All operational reads and writes require an authenticated user with `request.auth.token.email_verified == true`.
3. **PII Isolation**: User profiles (`/users/{userId}`) contain email addresses and are strictly readable and writable only by the profile owner or a verified admin. Self-assignment of `admin` or `ml_engineer` roles during creation or profile update is forbidden.
4. **Scoped Queries**: Every `allow list` rule enforces `isVerified() && (isAdmin() || resource.data.ownerId == request.auth.uid)`. Client queries must filter by `ownerId` unless the caller is an admin.
5. **Terminal State Locking**: Once a `FraudAlert` reaches `CONFIRMED_FRAUD` or `FALSE_POSITIVE`, or a `RetrainingRun` reaches `SUCCEEDED`, `REJECTED_BY_GATE`, or `FAILED`, non-admin users cannot mutate it further.
6. **Immutable Audit Trail**: `/audit_logs/{logId}` is append-only; `update` and `delete` are denied for all clients including admins.
7. **Temporal & Ownership Immutability**: `createdAt == request.time` on create; `updatedAt == request.time`, `createdAt == existing().createdAt`, and `ownerId == existing().ownerId` on update.

## 2. The "Dirty Dozen" Adversarial Payloads (Must Return PERMISSION_DENIED)
1. **Shadow Field Injection on Alert Create**: Payload adds `isVerified: true` to `/fraud_alerts/alert_01`.
2. **Role Self-Escalation on User Registration**: Non-admin creates `/users/{uid}` with `role: "admin"`.
3. **Role Privilege Escalation on Profile Update**: User updates `/users/{uid}` changing `role` from `"analyst"` to `"admin"`.
4. **Unverified Admin Email Spoof**: Request with `email: "mansurdewan26@gmail.com"` and `email_verified: false`.
5. **Cross-User PII Read**: Non-admin user attempts `get` on `/users/other_uid`.
6. **ID Poisoning**: Create `/fraud_alerts/../../bad$id` or a 200-char document ID.
7. **Timestamp Forgery**: Create `/fraud_alerts/alert_02` with backdated client timestamp instead of `request.time`.
8. **Terminal State Re-opening**: Non-admin updates a `CONFIRMED_FRAUD` alert back to `OPEN`.
9. **Audit Log Tampering**: Any user (even admin) attempts to `update` or `delete` `/audit_logs/log_01`.
10. **Owner Hijacking**: Analyst creates `/model_versions/mv_01` setting `ownerId` to another user's UID.
11. **Value Poisoning on Allowed Update Field**: Update `/fraud_alerts/alert_01` with `analystNotes` exceeding 500 characters or numeric type instead of string.
12. **Unscoped Collection Scraping**: Non-admin attempts `list` on `/fraud_alerts` without `where('ownerId', '==', uid)`.
