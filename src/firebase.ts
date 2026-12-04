import { initializeApp } from 'firebase/app';
import { getAuth } from 'firebase/auth';
import {
  doc,
  getDocFromServer,
  getFirestore,
  initializeFirestore,
  persistentLocalCache,
  persistentMultipleTabManager,
  serverTimestamp,
  type FieldValue,
  type Firestore,
} from 'firebase/firestore';
import firebaseConfig from '../firebase-applet-config.json';
import type {
  MeasureCode,
  MeasureKey,
  MeasureMethodType,
  RecordStatus,
  ReportSignatories,
  ShiftLabel,
} from './types/measurement';

export const PUBLIC_REPORT_DOMAIN = 'learningdevelopmentstudy.github.io/SpeedOfServiceStudy';

export function getCurrentSourceDomain(): string {
  if (typeof window !== 'undefined' && window.location?.hostname) {
    return window.location.hostname.trim().slice(0, 120) || PUBLIC_REPORT_DOMAIN;
  }
  return PUBLIC_REPORT_DOMAIN;
}

const app = initializeApp(firebaseConfig);

function createRealtimeFirestore(): Firestore {
  try {
    return initializeFirestore(
      app,
      {
        // Auto-detect long polling prevents WebChannel stream drops on GitHub Pages / branch Wi-Fi
        experimentalAutoDetectLongPolling: true,
        // Persistent multi-tab IndexedDB cache enables instant local saves + realtime cloud replay
        localCache: persistentLocalCache({
          tabManager: persistentMultipleTabManager(),
        }),
      },
      firebaseConfig.firestoreDatabaseId
    );
  } catch {
    return getFirestore(app, firebaseConfig.firestoreDatabaseId);
  }
}

export const db = createRealtimeFirestore();
export const auth = getAuth(app);

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

// Mandatory boot-time Firestore connectivity validation
async function testConnection() {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}
testConnection();

// --- Defensive Payload Sanitization synchronized with firebase-blueprint.json ---

const ISO_UTC_REGEX = /^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}(\.[0-9]{1,6})?Z$/;

export function clampString(value: string, maxLength: number): string {
  return value.trim().slice(0, maxLength);
}

export function ensureIsoUtc(value: string): string {
  if (ISO_UTC_REGEX.test(value) && value.length >= 20 && value.length <= 40) {
    return value;
  }
  return new Date().toISOString();
}

export interface StudyCreatePayload {
  isPublic: true;
  title: string;
  branchName: string;
  inspectionDate: string;
  shiftLabel: ShiftLabel;
  inspectedBy: string;
  status: 'active' | 'completed';
  sourceDomain: string;
  publishedDomain: string;
  createdAt: FieldValue;
  updatedAt: FieldValue;
}

export interface StudyUpdatePayload {
  title: string;
  branchName: string;
  inspectionDate: string;
  shiftLabel: ShiftLabel;
  inspectedBy: string;
  status: 'active' | 'completed';
  sourceDomain: string;
  publishedDomain: string;
  updatedAt: FieldValue;
}

export interface StudySignatoriesUpdatePayload {
  measuredByName: string;
  measuredByDate: string;
  approvedByName: string;
  approvedByDate: string;
  receivedByName: string;
  receivedByDate: string;
  sourceDomain: string;
  publishedDomain: string;
  updatedAt: FieldValue;
}

export function buildSafeStudyPayload(input: {
  title: string;
  branchName: string;
  inspectionDate: string;
  shiftLabel: ShiftLabel;
  inspectedBy: string;
  status?: 'active' | 'completed';
}): StudyCreatePayload {
  return {
    isPublic: true,
    title: clampString(input.title, 100) || 'Speed of Service Study',
    branchName: clampString(input.branchName, 100) || 'Jiang Nan',
    inspectionDate:
      clampString(input.inspectionDate, 40) ||
      new Date().toLocaleDateString([], { year: 'numeric', month: 'short', day: 'numeric' }),
    shiftLabel: input.shiftLabel,
    inspectedBy: clampString(input.inspectedBy, 80),
    status: input.status ?? 'active',
    sourceDomain: clampString(getCurrentSourceDomain(), 120),
    publishedDomain: PUBLIC_REPORT_DOMAIN,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
}

export function buildSafeStudyUpdatePayload(input: {
  title: string;
  branchName: string;
  inspectionDate: string;
  shiftLabel: ShiftLabel;
  inspectedBy: string;
  status: 'active' | 'completed';
}): StudyUpdatePayload {
  return {
    title: clampString(input.title, 100) || 'Speed of Service Study',
    branchName: clampString(input.branchName, 100) || 'Jiang Nan',
    inspectionDate:
      clampString(input.inspectionDate, 40) ||
      new Date().toLocaleDateString([], { year: 'numeric', month: 'short', day: 'numeric' }),
    shiftLabel: input.shiftLabel,
    inspectedBy: clampString(input.inspectedBy, 80),
    status: input.status,
    sourceDomain: clampString(getCurrentSourceDomain(), 120),
    publishedDomain: PUBLIC_REPORT_DOMAIN,
    updatedAt: serverTimestamp(),
  };
}

export function buildSafeStudySignatoriesPayload(
  signatories: ReportSignatories
): StudySignatoriesUpdatePayload {
  return {
    measuredByName: clampString(signatories.measuredBy.name, 80),
    measuredByDate: clampString(signatories.measuredBy.date, 40),
    approvedByName: clampString(signatories.approvedBy.name, 80),
    approvedByDate: clampString(signatories.approvedBy.date, 40),
    receivedByName: clampString(signatories.receivedBy.name, 80),
    receivedByDate: clampString(signatories.receivedBy.date, 40),
    sourceDomain: clampString(getCurrentSourceDomain(), 120),
    publishedDomain: PUBLIC_REPORT_DOMAIN,
    updatedAt: serverTimestamp(),
  };
}

export interface MeasurementCreatePayload {
  isPublic: true;
  studyId?: string;
  branchName: string;
  measureKey: MeasureKey;
  measureCode: MeasureCode;
  measureName: string;
  methodType: MeasureMethodType;
  durationMs: number;
  startedAtIso: string;
  stoppedAtIso: string;
  tableLabel: string;
  staffLabel: string;
  ticketRef: string;
  shiftLabel: ShiftLabel;
  categoryLabel: string;
  checkpoints: string[];
  notes: string;
  pax: string;
  inspectedBy: string;
  sourceDomain: string;
  isValid: boolean;
  status: RecordStatus;
  createdAt: FieldValue;
  updatedAt: FieldValue;
}

export function buildSafeMeasurementPayload(input: {
  studyId?: string;
  branchName: string;
  measureKey: MeasureKey;
  measureCode: MeasureCode;
  measureName: string;
  methodType: MeasureMethodType;
  durationMs: number;
  startedAtIso: string;
  stoppedAtIso: string;
  tableLabel: string;
  staffLabel: string;
  ticketRef: string;
  shiftLabel: ShiftLabel;
  categoryLabel: string;
  checkpoints: string[];
  notes: string;
  pax?: string;
  inspectedBy?: string;
  isValid?: boolean;
}): MeasurementCreatePayload {
  const durationMs = Math.min(86_400_000, Math.max(100, Math.round(input.durationMs)));
  const checkpoints = input.checkpoints
    .map((cp) => clampString(cp, 120))
    .filter((cp) => cp.length > 0)
    .slice(0, 6);

  const cleanStudyId = (input.studyId ?? '').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 128);

  const payload: MeasurementCreatePayload = {
    isPublic: true,
    branchName: clampString(input.branchName, 100),
    measureKey: input.measureKey,
    measureCode: input.measureCode,
    measureName: clampString(input.measureName, 80) || 'Service Measure',
    methodType: input.methodType,
    durationMs,
    startedAtIso: ensureIsoUtc(input.startedAtIso),
    stoppedAtIso: ensureIsoUtc(input.stoppedAtIso),
    tableLabel: clampString(input.tableLabel, 40),
    staffLabel: clampString(input.staffLabel, 80),
    ticketRef: clampString(input.ticketRef, 40),
    shiftLabel: input.shiftLabel,
    categoryLabel: clampString(input.categoryLabel, 60),
    checkpoints,
    notes: clampString(input.notes, 300),
    pax: clampString(input.pax ?? '', 20),
    inspectedBy: clampString(input.inspectedBy ?? '', 80),
    sourceDomain: clampString(getCurrentSourceDomain(), 120),
    isValid: input.isValid ?? true,
    status: 'recorded',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  if (cleanStudyId) {
    payload.studyId = cleanStudyId;
  }

  return payload;
}

export function generateSafeDocId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 10);
  const ts = Date.now().toString(36);
  return `${prefix}_${ts}_${rand}`.replace(/[^a-zA-Z0-9_-]/g, '');
}
