# Security Specification — CadenceOps Firestore Rules

## 1. Data Invariants
1. **Default-Deny Baseline**: Every unspecified collection or document path is denied for both reads and writes.
2. **Verified Identity Mandate**: All reads and writes require an authenticated user (`request.auth != null`) with a verified email (`request.auth.token.email_verified == true`).
3. **Strict Ownership & PII Isolation**:
   - `/users/{userId}` holds PII (`email`, `displayName`). Only the owner (`request.auth.uid == userId`) can read or write their own profile. List queries on `/users` are strictly forbidden.
   - `/slaConfigs/{userId}` can only be read or written by the owner (`request.auth.uid == userId`). List queries on `/slaConfigs` are strictly forbidden.
   - `/measurements/{measurementId}` is strictly scoped to `ownerId == request.auth.uid`. Both single-document `get` and collection `list` explicitly enforce `resource.data.ownerId == request.auth.uid` on the server rule (never delegated to client queries).
4. **Temporal Integrity**: `createdAt` must equal `request.time` on create and remain immutable on update. `updatedAt` must equal `request.time` on both create and update.
5. **Terminal State Locking**: Once a measurement's `status` transitions from `'recorded'` to `'verified'`, no further updates are permitted.
6. **Strict Schema & Volumetric Guards**: Every document enforces exact keys (`hasAll` + `hasOnly`), string length caps, regex-guarded IDs and ISO timestamps, bounded integer ranges (`durationMs` 100..86400000, `targetMs` 1000..7200000), and bounded `checkpoints` array (`size() <= 6`).

## 2. The "Dirty Dozen" Adversarial Payloads
1. **Unauthenticated Write**: Creating a measurement without `request.auth` -> `PERMISSION_DENIED`.
2. **Unverified Email Write**: Creating a measurement with `email_verified: false` -> `PERMISSION_DENIED`.
3. **Identity Spoofing**: User A creating a measurement with `ownerId: "user_B"` -> `PERMISSION_DENIED`.
4. **Cross-Tenant PII Read**: User A reading `/users/user_B` -> `PERMISSION_DENIED`.
5. **Blanket Collection Scrape**: User A issuing an unfiltered `list` on `/measurements` or `/users` -> `PERMISSION_DENIED`.
6. **Shadow / Ghost Field Injection**: Adding an undeclared key (`isAdmin: true` or `extraFlag: 1`) on create or update -> `PERMISSION_DENIED`.
7. **ID Poisoning**: Creating `/measurements/../../evil$id!` or a 200-char document ID -> `PERMISSION_DENIED`.
8. **Backdated Server Timestamp**: Sending a client-crafted `createdAt` or `updatedAt` != `request.time` -> `PERMISSION_DENIED`.
9. **Immutable Field Tampering**: Attempting to change `ownerId`, `measureKey`, `durationMs`, or `createdAt` during an update -> `PERMISSION_DENIED`.
10. **Terminal State Bypass**: Attempting to modify `notes` or revert `status` after `existing().status == 'verified'` -> `PERMISSION_DENIED`.
11. **Value & Array Poisoning**: Sending `durationMs: -50`, `notes` > 300 chars, or `checkpoints` with > 6 elements or non-string first element -> `PERMISSION_DENIED`.
12. **Invalid Enum / Timestamp Format**: Sending an unknown `measureKey: "HACK"` or malformed `startedAtIso: "yesterday"` -> `PERMISSION_DENIED`.
