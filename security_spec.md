# Edulincore Firestore Security Specification

## 1. Data Invariants
1. **Root Master Gate**: Every subcollection document lives under `/workspaces/{ownerUid}/...` and requires the parent workspace document to exist and belong to `request.auth.uid` (or a verified platform admin `mulunduminarm@gmail.com` with `email_verified == true`).
2. **Verified Identity**: All reads and writes require `request.auth != null && request.auth.token.email_verified == true`.
3. **Immutable Ownership & Timestamps**: `ownerUid` and `createdAt` cannot change after creation. Write timestamps (`createdAt` on create, `updatedAt` on create/update) must match `request.time`.
4. **Strict Keys & Types**: Every entity enforces `hasAll` + `hasOnly` on create, `affectedKeys().hasOnly(...)` on update, numeric bounds (`0..100` on CA1/CA2/Exam/Final scores), enum checks, and `.size()` caps on every string and array.
5. **PII Isolation**: `/workspaces/{ownerUid}/directory/{userId}` (emails, phone numbers) and all student records are strictly readable only by `ownerUid == request.auth.uid` or verified admin. No blanket `isSignedIn()` reads or lists exist.
6. **Immutable Audit Logs**: `auditLogs` entries can be created by owner/admin and read by owner/admin, but cannot be updated or deleted by clients.

## 2. The "Dirty Dozen" Attack Payloads (All Must Return `PERMISSION_DENIED`)
1. **Identity Spoofing on Workspace Create**: `{ ownerUid: "victim-uid", ownerEmail: "a@b.com", displayName: "Spoof", seeded: false, createdAt: serverTimestamp, updatedAt: serverTimestamp }`
2. **Unverified Admin Email Spoof**: Caller has `email: "mulunduminarm@gmail.com"` with `email_verified: false` reading another user's workspace.
3. **Cross-Tenant List Scraping**: Authenticated user A issuing `list` on `/workspaces/USER_B_UID/students`.
4. **Shadow Field Injection (Create)**: Creating a student with extra field `{ isVerified: true }`.
5. **Shadow Field Injection (Update)**: Updating a mark with extra field `{ approvedByAdmin: true }`.
6. **ID Poisoning**: Creating `/workspaces/{uid}/marks/` with a 1,500-character document ID containing spaces/symbols.
7. **Out-of-Range Mark Score**: Creating or updating a mark with `examScore: 150` or `ca1: -5`.
8. **Value Poisoning on Subjects Array**: Creating a classMapping with 50 subjects or `subjects: [12345]`.
9. **Client-Spoofed Timestamp**: Creating a workspace with `createdAt: "2020-01-01T00:00:00Z"` instead of `request.time`.
10. **Immutable Ownership Mutation**: Updating a workspace to change `ownerUid` from `uidA` to `uidB`.
11. **Audit Log Tampering**: Updating or deleting an existing `/workspaces/{uid}/auditLogs/{logId}` entry.
12. **PII Blanket Read**: Non-owner authenticated user attempting `get` on `/workspaces/USER_B_UID/directory/usr_1`.
