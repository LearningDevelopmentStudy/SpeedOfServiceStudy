/**
 * Dirty Dozen Security Test Specification for CadenceOps Firestore Rules.
 * Run with Firebase Emulator Suite (@firebase/rules-unit-testing) when testing locally.
 */
export interface DirtyDozenCase {
  id: string;
  name: string;
  collection: 'users' | 'slaConfigs' | 'measurements';
  operation: 'get' | 'list' | 'create' | 'update' | 'delete';
  expected: 'PERMISSION_DENIED';
  payload: Record<string, unknown>;
}

export const DIRTY_DOZEN_PAYLOADS: DirtyDozenCase[] = [
  {
    id: 'DD-01',
    name: 'Unauthenticated measurement create',
    collection: 'measurements',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    payload: { auth: null, measureKey: 'ATC_ACK', durationMs: 4200 },
  },
  {
    id: 'DD-02',
    name: 'Unverified email measurement create',
    collection: 'measurements',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    payload: { auth: { uid: 'userA', email_verified: false }, measureKey: 'ATC_ACK' },
  },
  {
    id: 'DD-03',
    name: 'Identity spoofing (ownerId mismatch)',
    collection: 'measurements',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    payload: { auth: { uid: 'userA', email_verified: true }, ownerId: 'userB' },
  },
  {
    id: 'DD-04',
    name: 'Cross-tenant PII read on /users/{otherUid}',
    collection: 'users',
    operation: 'get',
    expected: 'PERMISSION_DENIED',
    payload: { auth: { uid: 'userA', email_verified: true }, targetDoc: 'users/userB' },
  },
  {
    id: 'DD-05',
    name: 'Blanket collection list on /users',
    collection: 'users',
    operation: 'list',
    expected: 'PERMISSION_DENIED',
    payload: { auth: { uid: 'userA', email_verified: true } },
  },
  {
    id: 'DD-06',
    name: 'Shadow / ghost field injection on create',
    collection: 'measurements',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    payload: { ownerId: 'userA', isAdmin: true, ghostFlag: 'injected' },
  },
  {
    id: 'DD-07',
    name: 'Document ID poisoning (invalid characters / >128 chars)',
    collection: 'measurements',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    payload: { docId: 'invalid$doc!id/../../x' },
  },
  {
    id: 'DD-08',
    name: 'Backdated client createdAt timestamp',
    collection: 'measurements',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    payload: { createdAt: '2020-01-01T00:00:00Z' },
  },
  {
    id: 'DD-09',
    name: 'Immutable durationMs tampering during update',
    collection: 'measurements',
    operation: 'update',
    expected: 'PERMISSION_DENIED',
    payload: { affectedKeys: ['durationMs', 'updatedAt'], durationMs: 500 },
  },
  {
    id: 'DD-10',
    name: 'Terminal state bypass after status === verified',
    collection: 'measurements',
    operation: 'update',
    expected: 'PERMISSION_DENIED',
    payload: { existingStatus: 'verified', notes: 'Tampered note' },
  },
  {
    id: 'DD-11',
    name: 'Value & array poisoning (negative duration, >6 checkpoints)',
    collection: 'measurements',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    payload: { durationMs: -100, checkpoints: ['1', '2', '3', '4', '5', '6', '7'] },
  },
  {
    id: 'DD-12',
    name: 'Invalid measureKey enum and malformed ISO timestamp',
    collection: 'measurements',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    payload: { measureKey: 'UNKNOWN_KPI', startedAtIso: 'not-a-timestamp' },
  },
];
