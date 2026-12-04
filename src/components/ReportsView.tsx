import React, { useEffect, useMemo, useState } from 'react';
import { Check, CheckCircle2, Download, FileText, PenLine, Printer, QrCode } from 'lucide-react';
import { BRANCHES, MEASURES } from '../data/measures';
import {
  computeMedianMs,
  formatDuration,
  type MeasureKey,
  type ReportSignatories,
  type ServiceMeasurement,
  type ShiftLabel,
  type SignatoryEntry,
  type SignatoryRoleKey,
  type StudyReport,
} from '../types/measurement';
import {
  exportAllMeasuresPdf,
  exportSingleMeasurePdf,
  exportSummaryOnlyPdf,
} from '../utils/pdfReport';
import { buildReadOnlyReportUrl } from '../utils/qrReport';
import { FormalQrVerificationBlock } from './ReportQrBadge';
import { ReportQrModal } from './ReportQrModal';
import { SignatureModal } from './SignatureModal';

interface ReportsViewProps {
  studies: StudyReport[];
  records: ServiceMeasurement[];
  activeBranch: string;
  activeStudyId: string | null;
  activeInspector: string;
  initialSelected?: 'ALL' | MeasureKey;
  onGoToTimers: (key?: MeasureKey) => void;
  onMarkStudyCompleted?: (studyId: string) => Promise<void>;
  onSaveStudySignatories?: (studyId: string, signatories: ReportSignatories) => Promise<void>;
  onOpenReadOnlyReport: (studyId: string) => void;
}

type ReportTab = 'SUMMARY' | 'ALL' | MeasureKey;

const SHIFTS: ('ALL' | ShiftLabel)[] = ['ALL', 'Breakfast', 'Lunch', 'Dinner', 'Late Night', 'All Day'];
const SIGNATURES_STORAGE_KEY = 'jnsos_report_signatories_v1';

function createEmptySignatories(defaultInspector: string, defaultDate: string): ReportSignatories {
  const cleanInspector = defaultInspector && defaultInspector !== '—' ? defaultInspector : '';
  return {
    measuredBy: {
      name: cleanInspector,
      date: cleanInspector ? defaultDate : '',
      signatureDataUrl: null,
    },
    approvedBy: {
      name: '',
      date: '',
      signatureDataUrl: null,
    },
    receivedBy: {
      name: '',
      date: '',
      signatureDataUrl: null,
    },
  };
}

function loadBranchSignatories(
  branchKey: string,
  defaultInspector: string,
  defaultDate: string,
  cloudStudy?: StudyReport | null
): ReportSignatories {
  const fallback = createEmptySignatories(defaultInspector, defaultDate);
  const cloudMeasuredName = cloudStudy?.measuredByName?.trim() || '';
  const cloudMeasuredDate = cloudStudy?.measuredByDate?.trim() || '';
  const cloudApprovedName = cloudStudy?.approvedByName?.trim() || '';
  const cloudApprovedDate = cloudStudy?.approvedByDate?.trim() || '';
  const cloudReceivedName = cloudStudy?.receivedByName?.trim() || '';
  const cloudReceivedDate = cloudStudy?.receivedByDate?.trim() || '';

  const cloudMerged: ReportSignatories = {
    measuredBy: {
      name: cloudMeasuredName || fallback.measuredBy.name,
      date: cloudMeasuredDate || fallback.measuredBy.date,
      signatureDataUrl: null,
    },
    approvedBy: {
      name: cloudApprovedName,
      date: cloudApprovedDate,
      signatureDataUrl: null,
    },
    receivedBy: {
      name: cloudReceivedName,
      date: cloudReceivedDate,
      signatureDataUrl: null,
    },
  };

  try {
    const raw = window.localStorage.getItem(SIGNATURES_STORAGE_KEY);
    if (!raw) return cloudMerged;
    const parsed = JSON.parse(raw) as Record<string, Partial<ReportSignatories>>;
    const saved = parsed[branchKey];
    if (!saved) return cloudMerged;
    return {
      measuredBy: {
        name: cloudMeasuredName || saved.measuredBy?.name || fallback.measuredBy.name,
        date: cloudMeasuredDate || saved.measuredBy?.date || fallback.measuredBy.date,
        signatureDataUrl: saved.measuredBy?.signatureDataUrl ?? null,
      },
      approvedBy: {
        name: cloudApprovedName || saved.approvedBy?.name || '',
        date: cloudApprovedDate || saved.approvedBy?.date || '',
        signatureDataUrl: saved.approvedBy?.signatureDataUrl ?? null,
      },
      receivedBy: {
        name: cloudReceivedName || saved.receivedBy?.name || '',
        date: cloudReceivedDate || saved.receivedBy?.date || '',
        signatureDataUrl: saved.receivedBy?.signatureDataUrl ?? null,
      },
    };
  } catch {
    return cloudMerged;
  }
}

function saveBranchSignatories(branchKey: string, signatories: ReportSignatories) {
  try {
    const raw = window.localStorage.getItem(SIGNATURES_STORAGE_KEY);
    const parsed = raw ? (JSON.parse(raw) as Record<string, ReportSignatories>) : {};
    parsed[branchKey] = signatories;
    window.localStorage.setItem(SIGNATURES_STORAGE_KEY, JSON.stringify(parsed));
  } catch {
    // Ignore storage quota / privacy mode errors gracefully
  }
}

function downloadCsv(filename: string, items: ServiceMeasurement[]) {
  if (items.length === 0) return;
  const headers = [
    'Record ID',
    'Branch',
    'Measure Key',
    'Measure Code',
    'Measure Name',
    'Duration (ms)',
    'TIME',
    'PAX',
    'REMARKS',
    'VALIDITY',
    'Started At (UTC ISO)',
    'Stopped At (UTC ISO)',
    'Table / Zone',
    'Staff',
    'Shift',
    'Inspected By',
  ];

  const escapeCell = (val: string | number | boolean) => {
    const str = String(val ?? '');
    if (str.includes(',') || str.includes('"') || str.includes('\n')) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };

  const rows = items.map((r) => [
    r.id,
    r.branchName || '',
    r.measureKey,
    r.measureCode,
    r.measureName,
    r.durationMs,
    formatDuration(r.durationMs),
    r.pax || '1',
    r.notes,
    r.isValid ? 'VALID' : 'INVALID',
    r.startedAtIso,
    r.stoppedAtIso,
    r.tableLabel,
    r.staffLabel,
    r.shiftLabel,
    r.inspectedBy || '',
  ]);

  const csv = [headers, ...rows].map((row) => row.map(escapeCell).join(',')).join('\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}

/**
 * Shared 6-Column Master Grid (16% | 14% | 12% | 23% | 19% | 16% = 100%)
 * Ensures all vertical grid lines in the Header, Metadata, Checklist Table,
 * and Summary Table align down the page:
 *
 * Line 1 (16%): Right border of Logo, MEASURE#, and CODE
 * Line 2 (30%): Right border of Date of Inspection labels and TIME
 * Line 3 (42%): Right border of PAX and MEASURE NAME
 * Line 4 (65%): Right border of Speed of Service and VALID/INVALID SAMPLES
 * Line 5 (84%): Right border of LND Study Form No., REMARKS, and FASTEST/SLOWEST
 * Line 6 (100%): Right outer border of Form Value (1/0), VALIDITY, and AVERAGE TIME
 */
const MasterColGroup: React.FC = () => (
  <colgroup>
    <col className="w-[16%]" />
    <col className="w-[14%]" />
    <col className="w-[12%]" />
    <col className="w-[23%]" />
    <col className="w-[19%]" />
    <col className="w-[16%]" />
  </colgroup>
);

interface FormalDocumentHeaderProps {
  todayStr: string;
  storeLocationText: string;
  shiftText: string;
  inspectorText: string;
}

const FormalDocumentHeader: React.FC<FormalDocumentHeaderProps> = ({
  todayStr,
  storeLocationText,
  shiftText,
  inspectorText,
}) => (
  <div className="overflow-x-auto">
    <table className="w-full table-fixed border-collapse border border-black text-[11px] leading-tight text-black bg-white">
      <MasterColGroup />
      <tbody>
        {/* Row 1: Logo (Col 1, rowSpan 2) | Speed of Service (Col 2..4, rowSpan 2) | LND Study Form No. (Col 5) | 1 (Col 6) */}
        <tr className="h-6">
          <td
            rowSpan={2}
            className="border border-black px-2 py-1 text-center align-middle bg-white"
          >
            <img
              src={`${import.meta.env.BASE_URL}assets/aistudio/JN_LOGO_LANDSCAPE_25408581.png`}
              alt="JIANG NAN"
              className="h-8 w-auto mx-auto object-contain"
            />
          </td>
          <td
            colSpan={3}
            rowSpan={2}
            className="border border-black px-2 py-1 text-center align-middle bg-white"
          >
            <h2 className="text-[15px] font-bold tracking-tight text-black">
              Speed of Service
            </h2>
          </td>
          <td className="border border-black px-2.5 py-1 font-bold text-black text-right align-middle bg-white">
            LND Study Form No.:
          </td>
          <td className="border border-black px-2.5 py-1 font-normal text-black text-left align-middle bg-white">
            1
          </td>
        </tr>

        {/* Row 2: Revision No. (Col 5) | 0 (Col 6) */}
        <tr className="h-6">
          <td className="border border-black px-2.5 py-1 font-bold text-black text-right align-middle bg-white">
            Revision No.:
          </td>
          <td className="border border-black px-2.5 py-1 font-normal text-black text-left align-middle bg-white">
            0
          </td>
        </tr>

        {/* Row 3: Date of Inspection (Col 1..2 = 30% | Col 3..6 = 70%) */}
        <tr className="h-6">
          <td
            colSpan={2}
            className="border border-black px-2.5 py-1 font-bold text-black align-middle bg-neutral-100"
          >
            Date of Inspection:
          </td>
          <td
            colSpan={4}
            className="border border-black px-2.5 py-1 font-normal text-black align-middle bg-white"
          >
            {todayStr}
          </td>
        </tr>

        {/* Row 4: Store Location (Col 1..2 = 30% | Col 3..6 = 70%) */}
        <tr className="h-6">
          <td
            colSpan={2}
            className="border border-black px-2.5 py-1 font-bold text-black align-middle bg-neutral-100"
          >
            Store Location:
          </td>
          <td
            colSpan={4}
            className="border border-black px-2.5 py-1 font-normal text-black align-middle bg-white"
          >
            {storeLocationText}
          </td>
        </tr>

        {/* Row 5: Time of Inspection (Col 1..2 = 30% | Col 3..6 = 70%) */}
        <tr className="h-6">
          <td
            colSpan={2}
            className="border border-black px-2.5 py-1 font-bold text-black align-middle bg-neutral-100"
          >
            Time of Inspection:
          </td>
          <td
            colSpan={4}
            className="border border-black px-2.5 py-1 font-normal text-black align-middle bg-white"
          >
            {shiftText}
          </td>
        </tr>

        {/* Row 6: Inspected By (Col 1..2 = 30% | Col 3..6 = 70%) */}
        <tr className="h-6">
          <td
            colSpan={2}
            className="border border-black px-2.5 py-1 font-bold text-black align-middle bg-neutral-100"
          >
            Inspected By:
          </td>
          <td
            colSpan={4}
            className="border border-black px-2.5 py-1 font-normal text-black align-middle bg-white"
          >
            {inspectorText}
          </td>
        </tr>
      </tbody>
    </table>
  </div>
);

interface SignatureCellProps {
  entry: SignatoryEntry;
  roleLabel: string;
  onEdit: () => void;
}

const SignatureCell: React.FC<SignatureCellProps> = ({ entry, roleLabel, onEdit }) => {
  const displayNameDate =
    entry.name.trim() && entry.date.trim()
      ? `${entry.name.trim()} / ${entry.date.trim()}`
      : entry.name.trim() || entry.date.trim();

  const isEmpty = !entry.signatureDataUrl && !displayNameDate;

  return (
    <td
      onClick={onEdit}
      title={`Click to add name and digital signature for ${roleLabel}`}
      className="border border-black px-2.5 py-1.5 text-center align-bottom bg-white hover:bg-neutral-50 cursor-pointer transition-colors group"
    >
      <div className="min-h-[62px] flex flex-col items-center justify-end gap-0.5">
        {entry.signatureDataUrl ? (
          <img
            src={entry.signatureDataUrl}
            alt={`${roleLabel} signature`}
            className="max-h-11 max-w-full object-contain mx-auto"
          />
        ) : isEmpty ? (
          <span className="my-auto inline-flex items-center gap-1 text-[10px] text-neutral-400 group-hover:text-red-600 transition-colors print:hidden">
            <PenLine className="w-3 h-3" aria-hidden="true" />
            Click to sign / add name
          </span>
        ) : null}

        {displayNameDate ? (
          <div className="font-bold text-black text-[11px] leading-tight">
            {displayNameDate}
          </div>
        ) : null}
      </div>
    </td>
  );
};

interface FormalSignatureBlockProps {
  signatories: ReportSignatories;
  onOpenSignModal: (role: SignatoryRoleKey) => void;
  completedStudyId?: string | null;
  onOpenQrModal?: () => void;
}

const FormalSignatureBlock: React.FC<FormalSignatureBlockProps> = ({
  signatories,
  onOpenSignModal,
  completedStudyId,
  onOpenQrModal,
}) => (
  <div className="pt-2 space-y-2 break-inside-avoid overflow-x-auto">
    <table className="w-full table-fixed border-collapse border border-black text-[11px] leading-tight text-black bg-white">
      <colgroup>
        <col className="w-1/3" />
        <col className="w-1/3" />
        <col className="w-1/3" />
      </colgroup>
      <tbody>
        {/* Row 1: Slim Shaded Top Header Row with Centered Bold Labels */}
        <tr className="bg-neutral-200 h-6">
          <td className="border border-black px-2.5 py-1 text-center font-bold text-black align-middle">
            Measured by:
          </td>
          <td className="border border-black px-2.5 py-1 text-center font-bold text-black align-middle">
            Noted and Approved by:
          </td>
          <td className="border border-black px-2.5 py-1 text-center font-bold text-black align-middle">
            Received by:
          </td>
        </tr>

        {/* Row 2: Signature Space with Drawn Digital Signature & Printed Name / Date */}
        <tr className="bg-white">
          <SignatureCell
            entry={signatories.measuredBy}
            roleLabel="Study Inspector"
            onEdit={() => onOpenSignModal('measuredBy')}
          />
          <SignatureCell
            entry={signatories.approvedBy}
            roleLabel="Learning and Development Manager"
            onEdit={() => onOpenSignModal('approvedBy')}
          />
          <SignatureCell
            entry={signatories.receivedBy}
            roleLabel="Manager on Duty"
            onEdit={() => onOpenSignModal('receivedBy')}
          />
        </tr>

        {/* Row 3: Slim Full-Bordered Signatory Title & "Signature over printed name / Date" Row */}
        <tr className="bg-white">
          <td className="border border-black px-2.5 py-1.5 text-center align-middle text-black leading-tight">
            <div className="font-normal">Study Inspector</div>
            <div className="text-[10.5px] font-normal">Signature over printed name / Date</div>
          </td>
          <td className="border border-black px-2.5 py-1.5 text-center align-middle text-black leading-tight">
            <div className="font-normal">Learning and Development Manager</div>
            <div className="text-[10.5px] font-normal">Signature over printed name / Date</div>
          </td>
          <td className="border border-black px-2.5 py-1.5 text-center align-middle text-black leading-tight">
            <div className="font-normal">Manager on Duty</div>
            <div className="text-[10.5px] font-normal">Signature over printed name / Date</div>
          </td>
        </tr>
      </tbody>
    </table>

    <div className="flex flex-wrap items-end justify-between gap-3 pt-1">
      <div className="text-[11px] font-bold text-black">CC: JHT/ECC</div>
      {completedStudyId && (
        <FormalQrVerificationBlock studyId={completedStudyId} onOpenModal={onOpenQrModal} />
      )}
    </div>
  </div>
);

export const ReportsView: React.FC<ReportsViewProps> = ({
  studies,
  records,
  activeBranch,
  activeStudyId,
  activeInspector,
  initialSelected = 'ALL',
  onGoToTimers,
  onMarkStudyCompleted,
  onSaveStudySignatories,
  onOpenReadOnlyReport,
}) => {
  const [selectedReport, setSelectedReport] = useState<ReportTab>(initialSelected);
  const [branchFilter, setBranchFilter] = useState<string>(activeBranch || 'ALL');
  const [studyFilter, setStudyFilter] = useState<string>(activeStudyId || 'ALL');
  const [shiftFilter, setShiftFilter] = useState<'ALL' | ShiftLabel>('ALL');
  const [signatureModalOpen, setSignatureModalOpen] = useState(false);
  const [signatureModalRole, setSignatureModalRole] = useState<SignatoryRoleKey>('measuredBy');
  const [qrModalOpen, setQrModalOpen] = useState(false);
  const [markingComplete, setMarkingComplete] = useState(false);

  useEffect(() => {
    if (activeBranch) {
      setBranchFilter(activeBranch);
    }
  }, [activeBranch]);

  useEffect(() => {
    setStudyFilter(activeStudyId || 'ALL');
  }, [activeStudyId]);

  const studyIdSet = useMemo(() => new Set(studies.map((s) => s.id)), [studies]);

  const studiesForBranch = useMemo(() => {
    if (branchFilter === 'ALL') return studies;
    return studies.filter((s) => s.branchName === branchFilter);
  }, [studies, branchFilter]);

  const selectedStudyObj = useMemo(() => {
    if (studyFilter === 'ALL' || studyFilter.startsWith('legacy__')) return null;
    return studies.find((s) => s.id === studyFilter) ?? null;
  }, [studies, studyFilter]);

  const filteredRecords = useMemo(() => {
    return records.filter((r) => {
      if (studyFilter.startsWith('legacy__')) {
        const legacyBranch = studyFilter.slice('legacy__'.length);
        if (r.branchName !== legacyBranch) return false;
        if (r.studyId && studyIdSet.has(r.studyId)) return false;
      } else if (studyFilter !== 'ALL') {
        if (r.studyId !== studyFilter) return false;
      } else if (branchFilter !== 'ALL' && r.branchName !== branchFilter) {
        return false;
      }

      if (shiftFilter !== 'ALL' && r.shiftLabel !== shiftFilter) return false;
      return true;
    });
  }, [records, branchFilter, studyFilter, shiftFilter, studyIdSet]);

  const visibleMeasures = useMemo(() => {
    if (selectedReport === 'ALL' || selectedReport === 'SUMMARY') return MEASURES;
    return MEASURES.filter((m) => m.key === selectedReport);
  }, [selectedReport]);

  const focusedMeasure = useMemo(() => {
    if (selectedReport === 'ALL' || selectedReport === 'SUMMARY') return null;
    return MEASURES.find((m) => m.key === selectedReport) ?? null;
  }, [selectedReport]);

  const focusedItems = useMemo(() => {
    if (!focusedMeasure) return filteredRecords;
    return filteredRecords.filter((r) => r.measureKey === focusedMeasure.key);
  }, [filteredRecords, focusedMeasure]);

  const measureSummaries = useMemo(() => {
    return MEASURES.map((m) => {
      const items = filteredRecords.filter((r) => r.measureKey === m.key);
      const validItems = items.filter((i) => i.isValid);
      const validDurations = validItems.map((i) => i.durationMs);
      const count = items.length;
      const validCount = validItems.length;
      const invalidCount = count - validCount;
      const totalValidMs = validDurations.reduce((a, b) => a + b, 0);
      const avgMs = validCount > 0 ? Math.round(totalValidMs / validCount) : 0;
      const medianMs = computeMedianMs(validDurations);
      const minMs = validCount > 0 ? Math.min(...validDurations) : 0;
      const maxMs = validCount > 0 ? Math.max(...validDurations) : 0;

      return {
        measure: m,
        count,
        avgMs,
        medianMs,
        minMs,
        maxMs,
        validCount,
        invalidCount,
      };
    });
  }, [filteredRecords]);

  const overallStats = useMemo(() => {
    const totalCount = filteredRecords.length;
    const validItems = filteredRecords.filter((r) => r.isValid);
    const validCount = validItems.length;
    const invalidCount = totalCount - validCount;
    const totalValidMs = validItems.reduce((acc, r) => acc + r.durationMs, 0);
    const avgMs = validCount > 0 ? Math.round(totalValidMs / validCount) : 0;
    return { totalCount, avgMs, validCount, invalidCount };
  }, [filteredRecords]);

  const todayStr = useMemo(
    () =>
      new Date().toLocaleDateString([], {
        year: 'numeric',
        month: 'short',
        day: 'numeric',
      }),
    []
  );

  const reportDateText = selectedStudyObj?.inspectionDate || todayStr;

  const resolvedInspector = useMemo(() => {
    if (selectedStudyObj?.inspectedBy?.trim()) return selectedStudyObj.inspectedBy.trim();
    if (activeInspector.trim()) return activeInspector.trim();
    const found = filteredRecords.find((r) => r.inspectedBy && r.inspectedBy.trim());
    return found?.inspectedBy || '—';
  }, [selectedStudyObj, activeInspector, filteredRecords]);

  const displayBranchName = selectedStudyObj
    ? selectedStudyObj.branchName
    : studyFilter.startsWith('legacy__')
      ? studyFilter.slice('legacy__'.length)
      : branchFilter === 'ALL'
        ? activeBranch || 'All Branches'
        : branchFilter;

  const storeLocationText = selectedStudyObj
    ? `${selectedStudyObj.branchName} — ${selectedStudyObj.title}`
    : branchFilter === 'ALL'
      ? `${activeBranch} (All Branches View)`
      : branchFilter;

  const shiftText =
    shiftFilter !== 'ALL'
      ? `${shiftFilter} Shift`
      : selectedStudyObj
        ? `${selectedStudyObj.shiftLabel} Shift`
        : 'All Shifts';

  const signatureStorageKey = studyFilter !== 'ALL' ? `study:${studyFilter}` : displayBranchName;

  const [signatories, setSignatories] = useState<ReportSignatories>(() =>
    loadBranchSignatories(signatureStorageKey, resolvedInspector, reportDateText, selectedStudyObj)
  );

  useEffect(() => {
    setSignatories(
      loadBranchSignatories(
        signatureStorageKey,
        resolvedInspector,
        reportDateText,
        selectedStudyObj
      )
    );
  }, [signatureStorageKey, resolvedInspector, reportDateText, selectedStudyObj]);

  const handleSaveSignatories = (updated: ReportSignatories) => {
    setSignatories(updated);
    saveBranchSignatories(signatureStorageKey, updated);
    if (selectedStudyObj && onSaveStudySignatories) {
      void onSaveStudySignatories(selectedStudyObj.id, updated);
    }
  };

  const openSignModal = (role: SignatoryRoleKey) => {
    setSignatureModalRole(role);
    setSignatureModalOpen(true);
  };

  const signedCount = useMemo(() => {
    const entries = [signatories.measuredBy, signatories.approvedBy, signatories.receivedBy];
    return entries.filter((e) => Boolean(e.signatureDataUrl || e.name.trim())).length;
  }, [signatories]);

  const headerInspectorText = signatories.measuredBy.name.trim() || resolvedInspector;

  const completedStudyObj =
    selectedStudyObj && selectedStudyObj.status === 'completed' ? selectedStudyObj : null;

  const completedQrMeta = useMemo(
    () =>
      completedStudyObj
        ? {
            studyId: completedStudyObj.id,
            reportUrl: buildReadOnlyReportUrl(completedStudyObj.id),
          }
        : undefined,
    [completedStudyObj]
  );

  return (
    <div className="space-y-5 text-black">
      {/* Control Bar (Hidden when printing) */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-4 border-b border-black print:hidden">
        <div>
          <p className="text-xs font-bold uppercase tracking-wider text-red-600">
            Speed Of Service Study - {displayBranchName}
          </p>
          <h1 className="text-xl font-bold tracking-tight text-black">
            Speed of Service Formal Report & Summary
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="Filter report by branch"
            value={branchFilter}
            onChange={(e) => {
              setBranchFilter(e.target.value);
              setStudyFilter('ALL');
            }}
            className="px-3 py-1.5 text-xs font-semibold text-black bg-white border border-black rounded focus:outline-none"
          >
            <option value="ALL">All Branches</option>
            {BRANCHES.map((b) => (
              <option key={b} value={b}>
                {b}
              </option>
            ))}
          </select>

          <select
            aria-label="Filter report by study"
            value={studyFilter}
            onChange={(e) => setStudyFilter(e.target.value)}
            className="px-3 py-1.5 text-xs font-semibold text-black bg-white border border-black rounded focus:outline-none max-w-[220px]"
          >
            <option value="ALL">All Reports in Branch</option>
            {studiesForBranch.map((s) => (
              <option key={s.id} value={s.id}>
                {s.title} ({s.inspectionDate})
              </option>
            ))}
            {studyFilter.startsWith('legacy__') && (
              <option value={studyFilter}>Initial Branch Study Report</option>
            )}
          </select>

          <select
            aria-label="Filter report by shift"
            value={shiftFilter}
            onChange={(e) => setShiftFilter(e.target.value as 'ALL' | ShiftLabel)}
            className="px-3 py-1.5 text-xs font-semibold text-black bg-white border border-black rounded focus:outline-none"
          >
            {SHIFTS.map((s) => (
              <option key={s} value={s}>
                {s === 'ALL' ? 'All Shifts' : `${s} Shift`}
              </option>
            ))}
          </select>

          {completedStudyObj ? (
            <button
              type="button"
              onClick={() => setQrModalOpen(true)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold text-white bg-red-600 border border-red-600 rounded hover:bg-red-700 transition-colors cursor-pointer"
            >
              <QrCode className="w-3.5 h-3.5" aria-hidden="true" />
              QR Code
            </button>
          ) : selectedStudyObj && selectedStudyObj.status === 'active' && onMarkStudyCompleted ? (
            <button
              type="button"
              disabled={markingComplete}
              onClick={async () => {
                setMarkingComplete(true);
                try {
                  await onMarkStudyCompleted(selectedStudyObj.id);
                  setQrModalOpen(true);
                } finally {
                  setMarkingComplete(false);
                }
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-black bg-white border border-black rounded hover:bg-black hover:text-white disabled:opacity-50 transition-colors cursor-pointer"
            >
              <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
              {markingComplete ? 'Completing...' : 'Complete & Generate QR'}
            </button>
          ) : null}

          <button
            type="button"
            onClick={() => openSignModal('measuredBy')}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-red-600 bg-white border border-red-600 rounded hover:bg-red-600 hover:text-white transition-colors cursor-pointer"
          >
            <PenLine className="w-3.5 h-3.5" aria-hidden="true" />
            Sign &amp; Add Names ({signedCount}/3)
          </button>

          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-black bg-white border border-black rounded hover:bg-black hover:text-white transition-colors cursor-pointer"
          >
            <Printer className="w-3.5 h-3.5" aria-hidden="true" />
            Print Formal Form
          </button>

          <button
            type="button"
            disabled={focusedItems.length === 0}
            onClick={() => {
              const dateTag = new Date().toISOString().slice(0, 10);
              const branchSlug = displayBranchName.toLowerCase().replace(/\s+/g, '-');
              downloadCsv(`jn-sos-${branchSlug}-${dateTag}.csv`, focusedItems);
            }}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-black bg-white border border-black rounded hover:bg-black hover:text-white disabled:opacity-40 disabled:cursor-not-allowed transition-colors cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" aria-hidden="true" />
            Export CSV
          </button>

          {selectedReport === 'SUMMARY' ? (
            <button
              type="button"
              onClick={() => {
                void exportSummaryOnlyPdf(
                  filteredRecords,
                  shiftFilter,
                  displayBranchName,
                  headerInspectorText,
                  signatories,
                  reportDateText,
                  completedQrMeta
                );
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-white bg-red-600 border border-red-600 hover:bg-red-700 rounded transition-colors cursor-pointer"
            >
              <FileText className="w-3.5 h-3.5" aria-hidden="true" />
              Download Summary PDF
            </button>
          ) : null}

          <button
            type="button"
            onClick={() => {
              if (focusedMeasure) {
                void exportSingleMeasurePdf(
                  focusedMeasure,
                  focusedItems,
                  shiftFilter,
                  displayBranchName,
                  headerInspectorText,
                  signatories,
                  reportDateText,
                  completedQrMeta
                );
              } else {
                void exportAllMeasuresPdf(
                  filteredRecords,
                  shiftFilter,
                  displayBranchName,
                  headerInspectorText,
                  signatories,
                  reportDateText,
                  completedQrMeta
                );
              }
            }}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-white bg-black border border-black hover:bg-red-600 hover:border-red-600 rounded transition-colors cursor-pointer"
          >
            <FileText className="w-3.5 h-3.5" aria-hidden="true" />
            {focusedMeasure
              ? `Download ${focusedMeasure.code} PDF`
              : 'Download Complete Checklist + Summary PDF'}
          </button>
        </div>
      </div>

      {/* Measure & Summary Filter Tabs (Hidden when printing) */}
      <div className="flex flex-wrap items-center gap-1.5 print:hidden">
        <button
          type="button"
          onClick={() => setSelectedReport('ALL')}
          className={`px-2.5 py-1 text-xs font-semibold border rounded transition-colors cursor-pointer ${
            selectedReport === 'ALL'
              ? 'bg-black text-white border-black'
              : 'bg-white text-black border-black hover:bg-red-600 hover:text-white hover:border-red-600'
          }`}
        >
          Complete Checklist ({filteredRecords.length})
        </button>

        <button
          type="button"
          onClick={() => setSelectedReport('SUMMARY')}
          className={`px-2.5 py-1 text-xs font-semibold border rounded transition-colors cursor-pointer ${
            selectedReport === 'SUMMARY'
              ? 'bg-red-600 text-white border-red-600'
              : 'bg-white text-black border-black hover:bg-black hover:text-white'
          }`}
        >
          Summary Page (Average Times)
        </button>

        {MEASURES.map((m) => {
          const count = filteredRecords.filter((r) => r.measureKey === m.key).length;
          const active = selectedReport === m.key;
          return (
            <button
              key={m.key}
              type="button"
              onClick={() => setSelectedReport(m.key)}
              className={`px-2.5 py-1 text-xs font-semibold border rounded transition-colors cursor-pointer ${
                active
                  ? 'bg-red-600 text-white border-red-600'
                  : 'bg-white text-black border-black hover:bg-black hover:text-white'
              }`}
            >
              <span className="mr-1">{m.code}</span>
              {m.key === 'ATC_ACK' ? 'Ack' : m.key === 'ATC_ATT' ? 'Att' : ''}
              <span className="ml-1">({count})</span>
            </button>
          );
        })}
      </div>

      {/* ===================================================================================== */}
      {/* SHEET 1: FORMAL STORE INSPECTION CHECKLIST DOCUMENT                                   */}
      {/* ===================================================================================== */}
      {selectedReport !== 'SUMMARY' && (
        <div className="max-w-[940px] mx-auto bg-white border border-black p-6 sm:p-8 space-y-2 break-after-page print:max-w-none print:border-0 print:p-0">
          {/* Block 1: Document Control & Inspection Metadata Table */}
          <FormalDocumentHeader
            todayStr={reportDateText}
            storeLocationText={storeLocationText}
            shiftText={shiftText}
            inspectorText={headerInspectorText}
          />

          {/* Unboxed Italic Subtitle Label matching reference image_d5396259.png */}
          <div className="pt-0.5 flex items-center justify-between">
            <p className="text-[11px] italic font-normal text-black">How it&apos;s measured?</p>
            <span className="text-[11px] font-medium text-black print:hidden">
              Recorded Samples: {focusedItems.length}
            </span>
          </div>

          {/* Block 2: Main Store Inspection Checklist Table (Aligned to MasterColGroup) */}
          <div className="overflow-x-auto">
            <table className="w-full table-fixed border-collapse border border-black text-[11px] leading-tight text-black bg-white">
              <MasterColGroup />
              <thead>
                {/* Slim Charcoal/Black Table Header matching reference image_d5396259.png */}
                <tr className="bg-[#3a3a3a] text-white h-7">
                  <th className="border-y border-l border-black border-r border-r-neutral-400 py-1 px-2 text-center font-bold align-middle">
                    MEASURE#
                  </th>
                  <th className="border-y border-black border-r border-r-neutral-400 py-1 px-2 text-center font-bold align-middle">
                    TIME
                  </th>
                  <th className="border-y border-black border-r border-r-neutral-400 py-1 px-2 text-center font-bold align-middle">
                    PAX
                  </th>
                  <th
                    colSpan={2}
                    className="border-y border-black border-r border-r-neutral-400 py-1 px-3 text-center font-bold align-middle"
                  >
                    REMARKS
                  </th>
                  <th className="border-y border-r border-black py-1 px-2 text-center font-bold align-middle">
                    VALIDITY
                  </th>
                </tr>
              </thead>
              <tbody>
                {visibleMeasures.map((measure) => {
                  const measureItems = [...filteredRecords]
                    .filter((r) => r.measureKey === measure.key)
                    .reverse();
                  const rowSlots = Math.max(5, measureItems.length);
                  const validMeasureItems = measureItems.filter((r) => r.isValid);
                  const mValidCount = validMeasureItems.length;
                  const mValidTotalMs = validMeasureItems.reduce((acc, r) => acc + r.durationMs, 0);
                  const mAvgMs = mValidCount > 0 ? Math.round(mValidTotalMs / mValidCount) : 0;

                  return (
                    <React.Fragment key={measure.key}>
                      {/* Slim Shaded Section Banner Row matching reference image_d5396259.png */}
                      <tr className="bg-neutral-200 h-6">
                        <td
                          colSpan={6}
                          onClick={() => onGoToTimers(measure.key)}
                          title={`Click to record ${measure.name}`}
                          className="border border-black py-1 px-3 text-center font-bold text-black uppercase align-middle bg-neutral-200 cursor-pointer hover:bg-neutral-300/70 transition-colors"
                        >
                          {measure.name.toUpperCase()}
                          <span className="ml-2 font-bold text-red-600">
                            (AVERAGE TIME: {mValidCount > 0 ? formatDuration(mAvgMs) : '—'})
                          </span>
                        </td>
                      </tr>

                      {/* Minimum 5 slim checklist rows per measure matching formal reference sheet */}
                      {Array.from({ length: rowSlots }).map((_, idx) => {
                        const item = measureItems[idx];
                        const showCodeLabel = idx === 0 || Boolean(item);
                        const measureNoLabel = showCodeLabel ? `${measure.code}#${idx + 1}` : '';

                        return (
                          <tr key={`${measure.key}-slot-${idx}`} className="bg-white h-6">
                            <td className="border border-black py-1 px-2 text-center font-normal text-black align-middle">
                              {measureNoLabel}
                            </td>
                            <td className="border border-black py-1 px-2 text-center font-normal text-black align-middle">
                              {item ? formatDuration(item.durationMs) : ''}
                            </td>
                            <td className="border border-black py-1 px-2 text-center font-normal text-black align-middle">
                              {item ? item.pax || '1' : ''}
                            </td>
                            <td
                              colSpan={2}
                              className="border border-black py-1 px-2.5 text-left font-normal text-black align-middle"
                            >
                              {item ? (
                                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1">
                                  <span className={!item.isValid ? 'font-semibold text-red-600' : ''}>
                                    {item.notes || ''}
                                  </span>
                                  {(item.tableLabel || item.staffLabel) && (
                                    <span className="text-[10px] text-neutral-600 shrink-0">
                                      {[
                                        item.tableLabel && `Table ${item.tableLabel}`,
                                        item.staffLabel,
                                      ]
                                        .filter(Boolean)
                                        .join(' · ')}
                                    </span>
                                  )}
                                </div>
                              ) : (
                                ''
                              )}
                            </td>
                            <td className="border border-black py-1 px-2 text-center align-middle">
                              {item ? (
                                item.isValid ? (
                                  <span className="inline-flex items-center justify-center gap-1 font-normal text-black">
                                    <Check className="w-3 h-3 stroke-[2.5] text-black" />
                                    VALID
                                  </span>
                                ) : (
                                  <span className="inline-flex items-center justify-center gap-1 font-bold text-red-600">
                                    INVALID
                                  </span>
                                )
                              ) : (
                                ''
                              )}
                            </td>
                          </tr>
                        );
                      })}

                      {/* Slim Per-Measure Average Time Footer Row */}
                      <tr className="bg-neutral-50 h-6">
                        <td className="border border-black py-1 px-2 text-center font-bold text-black align-middle">
                          Average Time
                        </td>
                        <td className="border border-black py-1 px-2 text-center font-bold text-red-600 align-middle">
                          {mValidCount > 0 ? formatDuration(mAvgMs) : '—'}
                        </td>
                        <td className="border border-black py-1 px-2 text-center font-normal text-black align-middle">
                          {mValidCount}
                        </td>
                        <td
                          colSpan={2}
                          className="border border-black py-1 px-2.5 text-left text-[10.5px] font-normal text-black align-middle"
                        >
                          Based on {mValidCount} valid{' '}
                          {mValidCount === 1 ? 'measurement' : 'measurements'}
                        </td>
                        <td className="border border-black py-1 px-2 text-center font-normal text-black align-middle">
                          {mValidCount} / {measureItems.length} Valid
                        </td>
                      </tr>
                    </React.Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* Block 3: Formal 3-Column Interactive Sign-Off & Digital Signature Block */}
          <FormalSignatureBlock
            signatories={signatories}
            onOpenSignModal={openSignModal}
            completedStudyId={completedStudyObj?.id ?? null}
            onOpenQrModal={() => setQrModalOpen(true)}
          />

          {/* Formal Document Footer */}
          <div className="pt-2 border-t border-black flex items-center justify-between text-[10.5px] font-normal text-black">
            <span>Speed Of Service Study - {displayBranchName}</span>
            <span>JIANG NAN · Speed of Service Study</span>
          </div>
        </div>
      )}

      {/* ===================================================================================== */}
      {/* SHEET 2: FORMAL EXECUTIVE SUMMARY DOCUMENT                                            */}
      {/* ===================================================================================== */}
      {(selectedReport === 'SUMMARY' || selectedReport === 'ALL') && (
        <div className="max-w-[940px] mx-auto bg-white border border-black p-6 sm:p-8 space-y-2 print:max-w-none print:border-0 print:p-0">
          {/* Block 1: Document Control & Inspection Metadata Table */}
          <FormalDocumentHeader
            todayStr={reportDateText}
            storeLocationText={storeLocationText}
            shiftText={shiftText}
            inspectorText={headerInspectorText}
          />

          {/* Unboxed Italic Subtitle Label */}
          <div className="pt-0.5 flex items-center justify-between">
            <p className="text-[11px] italic font-normal text-black">
              Executive Summary — Average Time per Measure (Valid Submissions Only)
            </p>
            <span className="text-[11px] font-bold text-red-600">
              Overall Valid Average:{' '}
              {overallStats.validCount > 0 ? formatDuration(overallStats.avgMs) : '—'}
            </span>
          </div>

          {/* Block 2: Executive Summary Table (Aligned to MasterColGroup) */}
          <div className="overflow-x-auto">
            <table className="w-full table-fixed border-collapse border border-black text-[11px] leading-tight text-black bg-white">
              <MasterColGroup />
              <thead>
                <tr className="bg-[#3a3a3a] text-white h-7">
                  <th className="border-y border-l border-black border-r border-r-neutral-400 py-1 px-2 text-center font-bold align-middle">
                    CODE
                  </th>
                  <th
                    colSpan={2}
                    className="border-y border-black border-r border-r-neutral-400 py-1 px-2.5 text-left font-bold align-middle"
                  >
                    MEASURE NAME
                  </th>
                  <th className="border-y border-black border-r border-r-neutral-400 py-1 px-2 text-center font-bold align-middle">
                    VALID / INVALID (TOTAL)
                  </th>
                  <th className="border-y border-black border-r border-r-neutral-400 py-1 px-2 text-center font-bold align-middle">
                    FASTEST / SLOWEST (MED)
                  </th>
                  <th className="border-y border-r border-black py-1 px-2 text-center font-bold align-middle">
                    AVERAGE TIME
                  </th>
                </tr>
              </thead>
              <tbody>
                {measureSummaries.map((row) => (
                  <tr
                    key={`summary-${row.measure.key}`}
                    onClick={() => setSelectedReport(row.measure.key)}
                    className="bg-white hover:bg-neutral-100 cursor-pointer transition-colors h-6"
                  >
                    <td className="border border-black py-1 px-2 text-center font-normal text-black align-middle">
                      {String(row.measure.order).padStart(2, '0')}. {row.measure.code}
                    </td>
                    <td
                      colSpan={2}
                      className="border border-black py-1 px-2.5 font-normal text-black align-middle truncate"
                    >
                      {row.measure.name}
                    </td>
                    <td className="border border-black py-1 px-2 text-center font-normal align-middle">
                      <span className="text-black">{row.validCount} Valid</span>
                      <span className="mx-1">/</span>
                      <span
                        className={row.invalidCount > 0 ? 'text-red-600 font-semibold' : 'text-black'}
                      >
                        {row.invalidCount} Invalid
                      </span>
                      <span className="ml-1 text-black">({row.count})</span>
                    </td>
                    <td className="border border-black py-1 px-2 text-center font-normal text-black align-middle">
                      {row.validCount > 0
                        ? `${formatDuration(row.minMs)} / ${formatDuration(row.maxMs)} (${formatDuration(row.medianMs)})`
                        : '—'}
                    </td>
                    <td className="border border-black py-1 px-2 text-center font-bold text-red-600 align-middle">
                      {row.validCount > 0 ? formatDuration(row.avgMs) : '—'}
                    </td>
                  </tr>
                ))}

                {/* Slim Overall Study Summary Footer Row */}
                <tr className="bg-neutral-200 text-black font-bold h-7">
                  <td
                    colSpan={3}
                    className="border border-black py-1 px-2.5 text-right align-middle"
                  >
                    Overall Study Summary (Valid Times Only)
                  </td>
                  <td className="border border-black py-1 px-2 text-center align-middle">
                    {overallStats.validCount} Valid / {overallStats.invalidCount} Invalid (
                    {overallStats.totalCount})
                  </td>
                  <td className="border border-black py-1 px-2 text-center align-middle">
                    —
                  </td>
                  <td className="border border-black py-1 px-2 text-center font-bold text-red-600 align-middle">
                    {overallStats.validCount > 0 ? formatDuration(overallStats.avgMs) : '—'}
                  </td>
                </tr>
              </tbody>
            </table>
          </div>

          {/* Block 3: Formal 3-Column Interactive Sign-Off & Digital Signature Block */}
          <FormalSignatureBlock
            signatories={signatories}
            onOpenSignModal={openSignModal}
            completedStudyId={completedStudyObj?.id ?? null}
            onOpenQrModal={() => setQrModalOpen(true)}
          />

          {/* Formal Document Footer */}
          <div className="pt-2 border-t border-black flex items-center justify-between text-[10.5px] font-normal text-black">
            <span>Speed Of Service Study - {displayBranchName}</span>
            <span>JIANG NAN · Speed of Service Study</span>
          </div>
        </div>
      )}

      {/* Interactive Digital Signature & Signatory Name Modal */}
      <SignatureModal
        isOpen={signatureModalOpen}
        initialRole={signatureModalRole}
        signatories={signatories}
        defaultDate={reportDateText}
        onSave={handleSaveSignatories}
        onClose={() => setSignatureModalOpen(false)}
      />

      {/* Completed Report Unique QR Code Modal */}
      <ReportQrModal
        study={qrModalOpen ? completedStudyObj : null}
        onClose={() => setQrModalOpen(false)}
        onOpenReadOnlyView={onOpenReadOnlyReport}
      />
    </div>
  );
};
