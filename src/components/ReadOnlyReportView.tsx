import React, { useEffect, useMemo, useState } from 'react';
import {
  collection,
  doc,
  limit,
  onSnapshot,
  query,
  where,
} from 'firebase/firestore';
import {
  ArrowLeft,
  Check,
  Copy,
  FileText,
  Lock,
  Printer,
} from 'lucide-react';
import { db, handleFirestoreError, OperationType } from '../firebase';
import { MEASURES } from '../data/measures';
import {
  computeMedianMs,
  formatDuration,
  type ReportSignatories,
  type ServiceMeasurement,
  type SignatoryEntry,
  type StudyReport,
} from '../types/measurement';
import { exportAllMeasuresPdf, exportSummaryOnlyPdf } from '../utils/pdfReport';
import { buildReadOnlyReportUrl } from '../utils/qrReport';
import { FormalQrVerificationBlock } from './ReportQrBadge';

interface ReadOnlyReportViewProps {
  studyId: string;
  onExitReadOnly: () => void;
}

type ReadOnlySheetTab = 'ALL' | 'SUMMARY' | 'CHECKLIST';

const SIGNATURES_STORAGE_KEY = 'jnsos_report_signatories_v1';

const LOGO_SRC = `${import.meta.env.BASE_URL}assets/aistudio/JN_LOGO_LANDSCAPE_25408581.png`;

function loadReadOnlySignatories(study: StudyReport): ReportSignatories {
  const cleanInspector = study.inspectedBy && study.inspectedBy !== '—' ? study.inspectedBy : '';
  const fallback: ReportSignatories = {
    measuredBy: {
      name: study.measuredByName?.trim() || cleanInspector,
      date: study.measuredByDate?.trim() || (cleanInspector ? study.inspectionDate : ''),
      signatureDataUrl: null,
    },
    approvedBy: {
      name: study.approvedByName?.trim() || '',
      date: study.approvedByDate?.trim() || '',
      signatureDataUrl: null,
    },
    receivedBy: {
      name: study.receivedByName?.trim() || '',
      date: study.receivedByDate?.trim() || '',
      signatureDataUrl: null,
    },
  };
  try {
    const raw = window.localStorage.getItem(SIGNATURES_STORAGE_KEY);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as Record<string, Partial<ReportSignatories>>;
    const saved = parsed[`study:${study.id}`];
    if (!saved) return fallback;
    return {
      measuredBy: {
        name: study.measuredByName?.trim() || saved.measuredBy?.name || fallback.measuredBy.name,
        date: study.measuredByDate?.trim() || saved.measuredBy?.date || fallback.measuredBy.date,
        signatureDataUrl: saved.measuredBy?.signatureDataUrl ?? null,
      },
      approvedBy: {
        name: study.approvedByName?.trim() || saved.approvedBy?.name || '',
        date: study.approvedByDate?.trim() || saved.approvedBy?.date || '',
        signatureDataUrl: saved.approvedBy?.signatureDataUrl ?? null,
      },
      receivedBy: {
        name: study.receivedByName?.trim() || saved.receivedBy?.name || '',
        date: study.receivedByDate?.trim() || saved.receivedBy?.date || '',
        signatureDataUrl: saved.receivedBy?.signatureDataUrl ?? null,
      },
    };
  } catch {
    return fallback;
  }
}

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

const ReadOnlyDocumentHeader: React.FC<{
  inspectionDate: string;
  storeLocationText: string;
  shiftText: string;
  inspectorText: string;
}> = ({ inspectionDate, storeLocationText, shiftText, inspectorText }) => (
  <div className="overflow-x-auto">
    <table className="w-full table-fixed border-collapse border border-black text-[11px] leading-tight text-black bg-white">
      <MasterColGroup />
      <tbody>
        <tr className="h-6">
          <td
            rowSpan={2}
            className="border border-black px-2 py-1 text-center align-middle bg-white"
          >
            <img
              src={LOGO_SRC}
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
        <tr className="h-6">
          <td className="border border-black px-2.5 py-1 font-bold text-black text-right align-middle bg-white">
            Revision No.:
          </td>
          <td className="border border-black px-2.5 py-1 font-normal text-black text-left align-middle bg-white">
            0
          </td>
        </tr>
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
            {inspectionDate}
          </td>
        </tr>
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

const ReadOnlySignatureCell: React.FC<{
  entry: SignatoryEntry;
  roleLabel: string;
}> = ({ entry, roleLabel }) => {
  const displayNameDate =
    entry.name.trim() && entry.date.trim()
      ? `${entry.name.trim()} / ${entry.date.trim()}`
      : entry.name.trim() || entry.date.trim();

  return (
    <td className="border border-black px-2.5 py-1.5 text-center align-bottom bg-white">
      <div className="min-h-[62px] flex flex-col items-center justify-end gap-0.5">
        {entry.signatureDataUrl ? (
          <img
            src={entry.signatureDataUrl}
            alt={`${roleLabel} signature`}
            className="max-h-11 max-w-full object-contain mx-auto"
          />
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

const ReadOnlySignatureBlock: React.FC<{
  signatories: ReportSignatories;
  studyId: string;
  showQr: boolean;
}> = ({ signatories, studyId, showQr }) => (
  <div className="pt-2 space-y-2 break-inside-avoid overflow-x-auto">
    <table className="w-full table-fixed border-collapse border border-black text-[11px] leading-tight text-black bg-white">
      <colgroup>
        <col className="w-1/3" />
        <col className="w-1/3" />
        <col className="w-1/3" />
      </colgroup>
      <tbody>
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
        <tr className="bg-white">
          <ReadOnlySignatureCell entry={signatories.measuredBy} roleLabel="Study Inspector" />
          <ReadOnlySignatureCell
            entry={signatories.approvedBy}
            roleLabel="Learning and Development Manager"
          />
          <ReadOnlySignatureCell entry={signatories.receivedBy} roleLabel="Manager on Duty" />
        </tr>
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
      {showQr && <FormalQrVerificationBlock studyId={studyId} />}
    </div>
  </div>
);

export const ReadOnlyReportView: React.FC<ReadOnlyReportViewProps> = ({
  studyId,
  onExitReadOnly,
}) => {
  const [study, setStudy] = useState<StudyReport | null>(null);
  const [records, setRecords] = useState<ServiceMeasurement[]>([]);
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<ReadOnlySheetTab>('ALL');
  const [copiedLink, setCopiedLink] = useState(false);

  useEffect(() => {
    setLoading(true);
    setNotFound(false);
    setErrorMessage(null);

    let studyLoaded = false;
    let measurementsLoaded = false;

    const markReadyIfDone = () => {
      if (studyLoaded && measurementsLoaded) {
        setLoading(false);
      }
    };

    const unsubStudy = onSnapshot(
      doc(db, 'studies', studyId),
      (studySnap) => {
        studyLoaded = true;
        if (!studySnap.exists()) {
          setStudy(null);
          setNotFound(true);
          setLoading(false);
          return;
        }
        setNotFound(false);
        setStudy({
          id: studySnap.id,
          ...(studySnap.data() as Omit<StudyReport, 'id'>),
        });
        markReadyIfDone();
      },
      (err) => {
        try {
          handleFirestoreError(err, OperationType.GET, `studies/${studyId}`);
        } catch (wrapped) {
          setErrorMessage(
            wrapped instanceof Error ? wrapped.message : 'Unable to load report data.'
          );
          setLoading(false);
        }
      }
    );

    // Realtime subscription to public measurements (single-field filter avoids composite index requirement)
    const unsubMeasurements = onSnapshot(
      query(collection(db, 'measurements'), where('isPublic', '==', true), limit(500)),
      (measurementsSnap) => {
        measurementsLoaded = true;
        const linked: ServiceMeasurement[] = measurementsSnap.docs
          .map((d) => ({
            id: d.id,
            ...(d.data() as Omit<ServiceMeasurement, 'id'>),
          }))
          .filter((r) => r.studyId === studyId)
          .sort((a, b) => (b.stoppedAtIso > a.stoppedAtIso ? 1 : -1));
        setRecords(linked);
        markReadyIfDone();
      },
      (err) => {
        try {
          handleFirestoreError(err, OperationType.LIST, 'measurements');
        } catch (wrapped) {
          setErrorMessage(
            wrapped instanceof Error ? wrapped.message : 'Unable to load measurements.'
          );
          setLoading(false);
        }
      }
    );

    return () => {
      unsubStudy();
      unsubMeasurements();
    };
  }, [studyId]);

  const measureSummaries = useMemo(() => {
    return MEASURES.map((m) => {
      const items = records.filter((r) => r.measureKey === m.key);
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
  }, [records]);

  const overallStats = useMemo(() => {
    const totalCount = records.length;
    const validItems = records.filter((r) => r.isValid);
    const validCount = validItems.length;
    const invalidCount = totalCount - validCount;
    const totalValidMs = validItems.reduce((acc, r) => acc + r.durationMs, 0);
    const avgMs = validCount > 0 ? Math.round(totalValidMs / validCount) : 0;
    return { totalCount, avgMs, validCount, invalidCount };
  }, [records]);

  const reportUrl = useMemo(() => buildReadOnlyReportUrl(studyId), [studyId]);

  const signatories = useMemo(() => {
    if (!study) {
      return {
        measuredBy: { name: '', date: '', signatureDataUrl: null },
        approvedBy: { name: '', date: '', signatureDataUrl: null },
        receivedBy: { name: '', date: '', signatureDataUrl: null },
      };
    }
    return loadReadOnlySignatories(study);
  }, [study]);

  const handleCopyLink = async () => {
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(reportUrl);
      }
      setCopiedLink(true);
      window.setTimeout(() => setCopiedLink(false), 2400);
    } catch {
      // Ignore clipboard permission errors
    }
  };

  // Loading Skeleton
  if (loading) {
    return (
      <div className="min-h-screen bg-slate-50 text-black">
        <header className="bg-white border-b border-black px-4 sm:px-6 h-16 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <img
              src={LOGO_SRC}
              alt="Jiang Nan"
              className="h-8 w-auto object-contain"
            />
            <span className="text-sm font-extrabold tracking-tight">
              Read-Only Study Report
            </span>
          </div>
          <div className="h-7 w-28 bg-neutral-200 animate-pulse" />
        </header>
        <main className="max-w-[940px] mx-auto px-4 py-8">
          <div className="bg-white border border-black p-8 space-y-4">
            <div className="h-24 bg-neutral-100 border border-neutral-300 animate-pulse" />
            <div className="h-6 w-48 bg-neutral-100 animate-pulse" />
            <div className="space-y-2">
              {Array.from({ length: 8 }).map((_, i) => (
                <div key={i} className="h-7 bg-neutral-100 animate-pulse" />
              ))}
            </div>
          </div>
        </main>
      </div>
    );
  }

  // Not Found or Error State
  if (notFound || errorMessage || !study) {
    return (
      <div className="min-h-screen bg-slate-50 text-black flex flex-col">
        <header className="bg-white border-b border-black px-4 sm:px-6 h-16 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <img
              src={LOGO_SRC}
              alt="Jiang Nan"
              className="h-8 w-auto object-contain"
            />
            <span className="text-sm font-extrabold tracking-tight">
              Speed of Service Study
            </span>
          </div>
          <button
            type="button"
            onClick={onExitReadOnly}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold text-black bg-white border border-black hover:bg-black hover:text-white transition-colors cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
            Open Full App
          </button>
        </header>

        <main className="flex-1 flex items-center justify-center p-6">
          <div className="max-w-md w-full bg-white border border-black p-6 space-y-4 text-center">
            <div className="text-xs font-bold uppercase tracking-wider text-red-600">
              {errorMessage ? 'Unable to Load Report' : 'Report Not Found'}
            </div>
            <h1 className="text-lg font-extrabold text-black">
              {errorMessage
                ? 'Could not retrieve this study report'
                : 'This read-only study report is unavailable'}
            </h1>
            <p className="text-xs text-neutral-700 leading-relaxed">
              {errorMessage
                ? errorMessage
                : `No report matching ID "${studyId}" exists in the Speed of Service archive. It may have been deleted or the link may be incomplete.`}
            </p>
            <button
              type="button"
              onClick={onExitReadOnly}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-bold text-white bg-black hover:bg-red-600 transition-colors cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
              Go to Studies Dashboard
            </button>
          </div>
        </main>
      </div>
    );
  }

  const headerInspectorText = signatories.measuredBy.name.trim() || study.inspectedBy || '—';
  const storeLocationText = `${study.branchName} — ${study.title}`;
  const shiftText = `${study.shiftLabel} Shift`;
  const isCompleted = study.status === 'completed';

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 text-black">
      {/* Strictly Read-Only Top Bar (Hidden when printing) */}
      <header className="sticky top-0 z-30 bg-white border-b border-black print:hidden">
        <div className="max-w-[1200px] mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-6">
          <div className="flex items-center gap-3 min-w-0">
            <img
              src={LOGO_SRC}
              alt="Jiang Nan"
              className="h-8 w-auto object-contain shrink-0"
            />
            <div className="min-w-0 hidden sm:block">
              <div className="text-sm font-extrabold tracking-tight text-black truncate">
                {study.branchName} — {study.title}
              </div>
              <div className="flex items-center gap-1.5 text-[11px] text-neutral-600">
                <Lock className="w-3 h-3 text-red-600 shrink-0" aria-hidden="true" />
                <span>Read-Only Report View</span>
                <span aria-hidden="true">·</span>
                <span>{study.inspectionDate}</span>
                <span aria-hidden="true">·</span>
                <span>{isCompleted ? 'Completed' : 'In Progress'}</span>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => void handleCopyLink()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-black bg-white border border-black hover:bg-neutral-100 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              {copiedLink ? (
                <>
                  <Check className="w-3.5 h-3.5 text-red-600" aria-hidden="true" />
                  Copied
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                  Copy Link
                </>
              )}
            </button>

            <button
              type="button"
              onClick={() => window.print()}
              className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-black bg-white border border-black hover:bg-black hover:text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Printer className="w-3.5 h-3.5" aria-hidden="true" />
              Print
            </button>

            <button
              type="button"
              onClick={() => {
                const qrMeta = isCompleted ? { studyId: study.id, reportUrl } : undefined;
                if (activeTab === 'SUMMARY') {
                  void exportSummaryOnlyPdf(
                    records,
                    study.shiftLabel,
                    study.branchName,
                    headerInspectorText,
                    signatories,
                    study.inspectionDate,
                    qrMeta
                  );
                } else {
                  void exportAllMeasuresPdf(
                    records,
                    study.shiftLabel,
                    study.branchName,
                    headerInspectorText,
                    signatories,
                    study.inspectionDate,
                    qrMeta
                  );
                }
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-bold text-white bg-black border border-black hover:bg-red-600 hover:border-red-600 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <FileText className="w-3.5 h-3.5" aria-hidden="true" />
              Download PDF
            </button>
          </div>
        </div>
      </header>

      <main className="flex-1 max-w-[1000px] w-full mx-auto px-4 sm:px-6 py-6 space-y-5">
        {/* Read-Only View Toolbar & Sheet Switcher (Hidden when printing) */}
        <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-black print:hidden">
          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                { id: 'ALL', label: 'Complete Report (Summary + Checklist)' },
                { id: 'SUMMARY', label: 'Executive Summary' },
                { id: 'CHECKLIST', label: `Detailed Checklist (${records.length})` },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`px-3 py-1.5 text-xs font-semibold border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  activeTab === tab.id
                    ? 'bg-black text-white border-black'
                    : 'bg-white text-black border-black hover:bg-red-600 hover:text-white hover:border-red-600'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={onExitReadOnly}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-neutral-700 hover:text-red-600 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
            Open Full Workspace
          </button>
        </div>

        {/* Status Note if report is still active */}
        {!isCompleted && (
          <div className="bg-white border border-black px-4 py-2.5 text-xs text-black flex flex-wrap items-center justify-between gap-2 print:hidden">
            <span>
              <strong className="text-red-600">Status: In Progress</strong> — This report is
              being viewed in read-only mode and has not yet been marked Completed.
            </span>
            <span className="font-mono text-[11px] text-neutral-600">ID: {study.id}</span>
          </div>
        )}

        {/* ===================================================================== */}
        {/* SHEET 1: EXECUTIVE SUMMARY (Shown first on read-only view)            */}
        {/* ===================================================================== */}
        {(activeTab === 'ALL' || activeTab === 'SUMMARY') && (
          <div className="max-w-[940px] mx-auto bg-white border border-black p-6 sm:p-8 space-y-2 break-after-page print:max-w-none print:border-0 print:p-0">
            <ReadOnlyDocumentHeader
              inspectionDate={study.inspectionDate}
              storeLocationText={storeLocationText}
              shiftText={shiftText}
              inspectorText={headerInspectorText}
            />

            <div className="pt-0.5 flex items-center justify-between">
              <p className="text-[11px] italic font-normal text-black">
                Executive Summary — Average Time per Measure (Valid Submissions Only)
              </p>
              <span className="text-[11px] font-bold text-red-600 tabular-nums">
                Overall Valid Average:{' '}
                {overallStats.validCount > 0 ? formatDuration(overallStats.avgMs) : '—'}
              </span>
            </div>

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
                    <tr key={`ro-summary-${row.measure.key}`} className="bg-white h-6">
                      <td className="border border-black py-1 px-2 text-center font-normal text-black align-middle tabular-nums">
                        {String(row.measure.order).padStart(2, '0')}. {row.measure.code}
                      </td>
                      <td
                        colSpan={2}
                        className="border border-black py-1 px-2.5 font-normal text-black align-middle truncate"
                      >
                        {row.measure.name}
                      </td>
                      <td className="border border-black py-1 px-2 text-center font-normal align-middle tabular-nums">
                        <span className="text-black">{row.validCount} Valid</span>
                        <span className="mx-1">/</span>
                        <span
                          className={
                            row.invalidCount > 0 ? 'text-red-600 font-semibold' : 'text-black'
                          }
                        >
                          {row.invalidCount} Invalid
                        </span>
                        <span className="ml-1 text-black">({row.count})</span>
                      </td>
                      <td className="border border-black py-1 px-2 text-center font-normal text-black align-middle tabular-nums">
                        {row.validCount > 0
                          ? `${formatDuration(row.minMs)} / ${formatDuration(row.maxMs)} (${formatDuration(row.medianMs)})`
                          : '—'}
                      </td>
                      <td className="border border-black py-1 px-2 text-center font-bold text-red-600 align-middle tabular-nums">
                        {row.validCount > 0 ? formatDuration(row.avgMs) : '—'}
                      </td>
                    </tr>
                  ))}

                  <tr className="bg-neutral-200 text-black font-bold h-7">
                    <td
                      colSpan={3}
                      className="border border-black py-1 px-2.5 text-right align-middle"
                    >
                      Overall Study Summary (Valid Times Only)
                    </td>
                    <td className="border border-black py-1 px-2 text-center align-middle tabular-nums">
                      {overallStats.validCount} Valid / {overallStats.invalidCount} Invalid (
                      {overallStats.totalCount})
                    </td>
                    <td className="border border-black py-1 px-2 text-center align-middle">—</td>
                    <td className="border border-black py-1 px-2 text-center font-bold text-red-600 align-middle tabular-nums">
                      {overallStats.validCount > 0 ? formatDuration(overallStats.avgMs) : '—'}
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>

            <ReadOnlySignatureBlock
              signatories={signatories}
              studyId={study.id}
              showQr={isCompleted}
            />

            <div className="pt-2 border-t border-black flex items-center justify-between text-[10.5px] font-normal text-black">
              <span>Speed Of Service Study - {study.branchName}</span>
              <span>JIANG NAN · Read-Only Verified Report</span>
            </div>
          </div>
        )}

        {/* ===================================================================== */}
        {/* SHEET 2: COMPLETE CHECKLIST (Read-Only)                               */}
        {/* ===================================================================== */}
        {(activeTab === 'ALL' || activeTab === 'CHECKLIST') && (
          <div className="max-w-[940px] mx-auto bg-white border border-black p-6 sm:p-8 space-y-2 print:max-w-none print:border-0 print:p-0">
            <ReadOnlyDocumentHeader
              inspectionDate={study.inspectionDate}
              storeLocationText={storeLocationText}
              shiftText={shiftText}
              inspectorText={headerInspectorText}
            />

            <div className="pt-0.5 flex items-center justify-between">
              <p className="text-[11px] italic font-normal text-black">How it&apos;s measured?</p>
              <span className="text-[11px] font-medium text-black tabular-nums">
                Recorded Samples: {records.length}
              </span>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full table-fixed border-collapse border border-black text-[11px] leading-tight text-black bg-white">
                <MasterColGroup />
                <thead>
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
                  {MEASURES.map((measure) => {
                    const measureItems = [...records]
                      .filter((r) => r.measureKey === measure.key)
                      .reverse();
                    const rowSlots = Math.max(5, measureItems.length);
                    const validMeasureItems = measureItems.filter((r) => r.isValid);
                    const mValidCount = validMeasureItems.length;
                    const mValidTotalMs = validMeasureItems.reduce(
                      (acc, r) => acc + r.durationMs,
                      0
                    );
                    const mAvgMs = mValidCount > 0 ? Math.round(mValidTotalMs / mValidCount) : 0;

                    return (
                      <React.Fragment key={`ro-${measure.key}`}>
                        <tr className="bg-neutral-200 h-6">
                          <td
                            colSpan={6}
                            className="border border-black py-1 px-3 text-center font-bold text-black uppercase align-middle bg-neutral-200"
                          >
                            {measure.name.toUpperCase()}
                            <span className="ml-2 font-bold text-red-600 tabular-nums">
                              (AVERAGE TIME: {mValidCount > 0 ? formatDuration(mAvgMs) : '—'})
                            </span>
                          </td>
                        </tr>

                        {Array.from({ length: rowSlots }).map((_, idx) => {
                          const item = measureItems[idx];
                          const showCodeLabel = idx === 0 || Boolean(item);
                          const measureNoLabel = showCodeLabel
                            ? `${measure.code}#${idx + 1}`
                            : '';

                          return (
                            <tr key={`ro-${measure.key}-slot-${idx}`} className="bg-white h-6">
                              <td className="border border-black py-1 px-2 text-center font-normal text-black align-middle tabular-nums">
                                {measureNoLabel}
                              </td>
                              <td className="border border-black py-1 px-2 text-center font-normal text-black align-middle tabular-nums">
                                {item ? formatDuration(item.durationMs) : ''}
                              </td>
                              <td className="border border-black py-1 px-2 text-center font-normal text-black align-middle tabular-nums">
                                {item ? item.pax || '1' : ''}
                              </td>
                              <td
                                colSpan={2}
                                className="border border-black py-1 px-2.5 text-left font-normal text-black align-middle"
                              >
                                {item ? (
                                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1">
                                    <span
                                      className={!item.isValid ? 'font-semibold text-red-600' : ''}
                                    >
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

                        <tr className="bg-neutral-50 h-6">
                          <td className="border border-black py-1 px-2 text-center font-bold text-black align-middle">
                            Average Time
                          </td>
                          <td className="border border-black py-1 px-2 text-center font-bold text-red-600 align-middle tabular-nums">
                            {mValidCount > 0 ? formatDuration(mAvgMs) : '—'}
                          </td>
                          <td className="border border-black py-1 px-2 text-center font-normal text-black align-middle tabular-nums">
                            {mValidCount}
                          </td>
                          <td
                            colSpan={2}
                            className="border border-black py-1 px-2.5 text-left text-[10.5px] font-normal text-black align-middle"
                          >
                            Based on {mValidCount} valid{' '}
                            {mValidCount === 1 ? 'measurement' : 'measurements'}
                          </td>
                          <td className="border border-black py-1 px-2 text-center font-normal text-black align-middle tabular-nums">
                            {mValidCount} / {measureItems.length} Valid
                          </td>
                        </tr>
                      </React.Fragment>
                    );
                  })}
                </tbody>
              </table>
            </div>

            <ReadOnlySignatureBlock
              signatories={signatories}
              studyId={study.id}
              showQr={isCompleted}
            />

            <div className="pt-2 border-t border-black flex items-center justify-between text-[10.5px] font-normal text-black">
              <span>Speed Of Service Study - {study.branchName}</span>
              <span>JIANG NAN · Read-Only Verified Report</span>
            </div>
          </div>
        )}
      </main>
    </div>
  );
};
