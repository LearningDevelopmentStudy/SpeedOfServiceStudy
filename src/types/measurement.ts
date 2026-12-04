import type { Timestamp } from 'firebase/firestore';

export type MeasureKey =
  | 'ATC_ACK'
  | 'ATC_ATT'
  | 'SET'
  | 'IST'
  | 'OPT'
  | 'OPR'
  | 'FST'
  | 'SRT'
  | 'CBT'
  | 'TCT';

export type MeasureCode =
  | 'ATC'
  | 'SET'
  | 'IST'
  | 'OPT'
  | 'OPR'
  | 'FST'
  | 'SRT'
  | 'CBT'
  | 'TCT';

export type MeasureMethodType =
  | 'reflex_tap'
  | 'handoff_checklist'
  | 'staff_relay'
  | 'milestone_laps'
  | 'pos_split'
  | 'kitchen_queue'
  | 'runner_dispatch'
  | 'call_queue'
  | 'bill_checkpoint'
  | 'table_turn';

export type ShiftLabel = 'Breakfast' | 'Lunch' | 'Dinner' | 'Late Night' | 'All Day';

export type RecordStatus = 'recorded';

export type StageGroup =
  | 'Arrival & Seating'
  | 'Order & Kitchen'
  | 'Table Service'
  | 'Closing & Turn';

export interface MeasureDefinition {
  key: MeasureKey;
  order: number;
  code: MeasureCode;
  name: string;
  shortName: string;
  stageGroup: StageGroup;
  startPoint: string;
  stopPoint: string;
  methodType: MeasureMethodType;
  methodTitle: string;
  methodSummary: string;
  whyDifferent: string;
  bestPracticeTip: string;
  supportsConcurrent: boolean;
  nextChainKey?: MeasureKey;
  categoryLabelPrompt: string;
  categoryPresets: string[];
  checkpointLabels?: string[];
}

export type StudyStatus = 'active' | 'completed';

export interface StudyReport {
  id: string;
  isPublic: true;
  title: string;
  branchName: string;
  inspectionDate: string;
  shiftLabel: ShiftLabel;
  inspectedBy: string;
  status: StudyStatus;
  sourceDomain?: string;
  publishedDomain?: string;
  measuredByName?: string;
  measuredByDate?: string;
  approvedByName?: string;
  approvedByDate?: string;
  receivedByName?: string;
  receivedByDate?: string;
  createdAt: Timestamp | null;
  updatedAt: Timestamp | null;
}

export interface ServiceMeasurement {
  id: string;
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
  pax?: string;
  inspectedBy?: string;
  sourceDomain?: string;
  isValid: boolean;
  status: RecordStatus;
  createdAt: Timestamp | null;
  updatedAt: Timestamp | null;
}

export interface ActiveTimerInstance {
  id: string;
  measureKey: MeasureKey;
  startedAtMs: number;
  startedAtIso: string;
  stoppedAtMs?: number;
  stoppedAtIso?: string;
  tableLabel: string;
  staffLabel: string;
  secondaryStaffLabel?: string;
  ticketRef: string;
  categoryLabel: string;
  pax: string;
  notes: string;
  isValid: boolean;
  checkpoints: { label: string; elapsedMs: number }[];
  checkedGates: Record<string, boolean>;
}

export type SignatoryRoleKey = 'measuredBy' | 'approvedBy' | 'receivedBy';

export interface SignatoryEntry {
  name: string;
  date: string;
  signatureDataUrl: string | null;
}

export interface ReportSignatories {
  measuredBy: SignatoryEntry;
  approvedBy: SignatoryEntry;
  receivedBy: SignatoryEntry;
}

export function formatDuration(ms: number): string {
  const safeMs = Math.max(0, Math.round(ms));
  const totalSeconds = Math.floor(safeMs / 1000);
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  const tenths = Math.floor((safeMs % 1000) / 100);

  if (hours > 0) {
    return `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
  }
  return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}.${tenths}`;
}

export function formatDurationCompact(ms: number): string {
  const safeMs = Math.max(0, Math.round(ms));
  if (safeMs < 60_000) {
    return `${(safeMs / 1000).toFixed(1)}s`;
  }
  const mins = Math.floor(safeMs / 60_000);
  const secs = Math.round((safeMs % 60_000) / 1000);
  if (secs === 60) {
    return `${mins + 1}m 00s`;
  }
  return `${mins}m ${String(secs).padStart(2, '0')}s`;
}

export function computeMedianMs(values: number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  if (sorted.length % 2 === 0) {
    return Math.round((sorted[mid - 1] + sorted[mid]) / 2);
  }
  return sorted[mid];
}

export function formatLocalTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleTimeString([], {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
}

export function formatLocalDateTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString([], {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
}

export function inferCurrentShift(): ShiftLabel {
  const h = new Date().getHours();
  if (h >= 6 && h < 11) return 'Breakfast';
  if (h >= 11 && h < 15) return 'Lunch';
  if (h >= 15 && h < 22) return 'Dinner';
  return 'Late Night';
}
