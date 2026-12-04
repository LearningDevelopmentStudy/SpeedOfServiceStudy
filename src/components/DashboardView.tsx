import React, { useMemo, useState } from 'react';
import {
  Building2,
  CheckCircle2,
  FileText,
  Filter,
  Lock,
  Pencil,
  Play,
  Plus,
  QrCode,
  Trash2,
  X,
} from 'lucide-react';
import { BRANCHES } from '../data/measures';
import {
  formatDurationCompact,
  inferCurrentShift,
  type ServiceMeasurement,
  type ShiftLabel,
  type StudyReport,
  type StudyStatus,
} from '../types/measurement';
import { ReportQrModal } from './ReportQrModal';

const DELETE_PIN = '2026';
const SHIFTS: ShiftLabel[] = ['Breakfast', 'Lunch', 'Dinner', 'Late Night', 'All Day'];

export interface StudyFormValues {
  title: string;
  branchName: string;
  inspectionDate: string;
  shiftLabel: ShiftLabel;
  inspectedBy: string;
  status: StudyStatus;
}

interface DashboardViewProps {
  studies: StudyReport[];
  records: ServiceMeasurement[];
  activeBranch: string;
  activeStudyId: string | null;
  activeInspector: string;
  onCreateStudy: (values: StudyFormValues, launchTimers: boolean) => Promise<void>;
  onUpdateStudy: (
    studyId: string,
    values: StudyFormValues,
    legacyBranchName?: string
  ) => Promise<void>;
  onDeleteStudy: (studyId: string, legacyBranchName?: string) => Promise<void>;
  onMarkStudyCompleted: (studyId: string) => Promise<void>;
  onContinueStudy: (study: StudyReport) => void;
  onOpenStudyReport: (studyId: string, branchName: string) => void;
  onOpenReadOnlyReport: (studyId: string) => void;
}

interface DisplayStudyRow {
  id: string;
  isLegacy: boolean;
  study: StudyReport;
  sampleCount: number;
  validCount: number;
  invalidCount: number;
  avgMs: number;
}

export const DashboardView: React.FC<DashboardViewProps> = ({
  studies,
  records,
  activeBranch,
  activeStudyId,
  activeInspector,
  onCreateStudy,
  onUpdateStudy,
  onDeleteStudy,
  onMarkStudyCompleted,
  onContinueStudy,
  onOpenStudyReport,
  onOpenReadOnlyReport,
}) => {
  const [branchFilter, setBranchFilter] = useState<string>('ALL');
  const [shiftFilter, setShiftFilter] = useState<'ALL' | ShiftLabel>('ALL');

  // Create / Edit Study Modal State
  const [formModalOpen, setFormModalOpen] = useState(false);
  const [formMode, setFormMode] = useState<'create' | 'edit'>('create');
  const [editingStudyId, setEditingStudyId] = useState<string | null>(null);
  const [editingLegacyBranch, setEditingLegacyBranch] = useState<string | undefined>(undefined);
  const [formValues, setFormValues] = useState<StudyFormValues>(() => ({
    title: '',
    branchName: activeBranch || BRANCHES[0],
    inspectionDate: new Date().toLocaleDateString([], {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
    }),
    shiftLabel: inferCurrentShift(),
    inspectedBy: activeInspector || '',
    status: 'active',
  }));
  const [submittingForm, setSubmittingForm] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  // PIN-Protected Delete Modal State
  const [deleteTarget, setDeleteTarget] = useState<DisplayStudyRow | null>(null);
  const [pinInput, setPinInput] = useState('');
  const [pinError, setPinError] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);

  // Completed Report QR Modal State
  const [qrModalStudy, setQrModalStudy] = useState<StudyReport | null>(null);
  const [completingStudyId, setCompletingStudyId] = useState<string | null>(null);

  const studyIdSet = useMemo(() => new Set(studies.map((s) => s.id)), [studies]);

  // Build unified list of saved studies + any legacy pre-study branch logs
  const allReportRows = useMemo<DisplayStudyRow[]>(() => {
    const rows: DisplayStudyRow[] = studies.map((study) => {
      const linked = records.filter((r) => r.studyId === study.id);
      const valid = linked.filter((r) => r.isValid);
      const totalValidMs = valid.reduce((acc, r) => acc + r.durationMs, 0);
      return {
        id: study.id,
        isLegacy: false,
        study,
        sampleCount: linked.length,
        validCount: valid.length,
        invalidCount: linked.length - valid.length,
        avgMs: valid.length > 0 ? Math.round(totalValidMs / valid.length) : 0,
      };
    });

    // Group unlinked legacy records by branch so existing data is never hidden
    const legacyByBranch = new Map<string, ServiceMeasurement[]>();
    for (const r of records) {
      if (!r.studyId || !studyIdSet.has(r.studyId)) {
        const b = r.branchName || BRANCHES[0];
        const arr = legacyByBranch.get(b) ?? [];
        arr.push(r);
        legacyByBranch.set(b, arr);
      }
    }

    for (const [bName, items] of legacyByBranch.entries()) {
      const valid = items.filter((r) => r.isValid);
      const totalValidMs = valid.reduce((acc, r) => acc + r.durationMs, 0);
      const latestItem = items[0];
      const latestDate = latestItem?.stoppedAtIso
        ? new Date(latestItem.stoppedAtIso).toLocaleDateString([], {
            year: 'numeric',
            month: 'short',
            day: 'numeric',
          })
        : new Date().toLocaleDateString([], {
            year: 'numeric',
            month: 'short',
            day: 'numeric',
          });
      const firstInspector = items.find((r) => r.inspectedBy?.trim())?.inspectedBy || '';
      const legacyId = `legacy__${bName}`;

      rows.push({
        id: legacyId,
        isLegacy: true,
        study: {
          id: legacyId,
          isPublic: true,
          title: 'Initial Branch Study Report',
          branchName: bName,
          inspectionDate: latestDate,
          shiftLabel: latestItem?.shiftLabel || 'All Day',
          inspectedBy: firstInspector,
          status: 'active',
          createdAt: latestItem?.createdAt ?? null,
          updatedAt: latestItem?.updatedAt ?? null,
        },
        sampleCount: items.length,
        validCount: valid.length,
        invalidCount: items.length - valid.length,
        avgMs: valid.length > 0 ? Math.round(totalValidMs / valid.length) : 0,
      });
    }

    return rows;
  }, [studies, records, studyIdSet]);

  const filteredReportRows = useMemo(() => {
    return allReportRows.filter((row) => {
      if (branchFilter !== 'ALL' && row.study.branchName !== branchFilter) return false;
      if (shiftFilter !== 'ALL' && row.study.shiftLabel !== shiftFilter) return false;
      return true;
    });
  }, [allReportRows, branchFilter, shiftFilter]);

  const filteredRecords = useMemo(() => {
    return records.filter((r) => {
      if (branchFilter !== 'ALL' && r.branchName !== branchFilter) return false;
      if (shiftFilter !== 'ALL' && r.shiftLabel !== shiftFilter) return false;
      return true;
    });
  }, [records, branchFilter, shiftFilter]);

  const branchStats = useMemo(() => {
    const map = new Map<
      string,
      {
        branchName: string;
        reportCount: number;
        count: number;
        totalMs: number;
        validCount: number;
        invalidCount: number;
        shifts: Set<string>;
      }
    >();

    for (const b of BRANCHES) {
      map.set(b, {
        branchName: b,
        reportCount: 0,
        count: 0,
        totalMs: 0,
        validCount: 0,
        invalidCount: 0,
        shifts: new Set<string>(),
      });
    }

    for (const row of allReportRows) {
      const bName = row.study.branchName || BRANCHES[0];
      if (!map.has(bName)) {
        map.set(bName, {
          branchName: bName,
          reportCount: 0,
          count: 0,
          totalMs: 0,
          validCount: 0,
          invalidCount: 0,
          shifts: new Set<string>(),
        });
      }
      map.get(bName)!.reportCount += 1;
    }

    for (const r of records) {
      const name = r.branchName || BRANCHES[0];
      if (!map.has(name)) {
        map.set(name, {
          branchName: name,
          reportCount: 0,
          count: 0,
          totalMs: 0,
          validCount: 0,
          invalidCount: 0,
          shifts: new Set<string>(),
        });
      }
      const stats = map.get(name)!;
      stats.count += 1;
      if (r.isValid) {
        stats.validCount += 1;
        stats.totalMs += r.durationMs;
      } else {
        stats.invalidCount += 1;
      }
      if (r.shiftLabel) stats.shifts.add(r.shiftLabel);
    }

    return Array.from(map.values())
      .map((s) => ({
        ...s,
        avgMs: s.validCount > 0 ? Math.round(s.totalMs / s.validCount) : 0,
        shiftsList: Array.from(s.shifts),
      }))
      .sort((a, b) => b.reportCount - a.reportCount || b.count - a.count);
  }, [allReportRows, records]);

  const overallTotals = useMemo(() => {
    const totalCount = filteredRecords.length;
    const validRecords = filteredRecords.filter((r) => r.isValid);
    const validCount = validRecords.length;
    const invalidCount = totalCount - validCount;
    const totalValidMs = validRecords.reduce((acc, r) => acc + r.durationMs, 0);
    const avgMs = validCount > 0 ? Math.round(totalValidMs / validCount) : 0;
    const totalReports = filteredReportRows.length;
    const completedReports = filteredReportRows.filter(
      (r) => !r.isLegacy && r.study.status === 'completed'
    ).length;
    return { totalCount, avgMs, validCount, invalidCount, totalReports, completedReports };
  }, [filteredRecords, filteredReportRows]);

  const openCreateModal = (presetBranch?: string) => {
    const targetBranch = presetBranch || activeBranch || BRANCHES[0];
    const existingForBranch = allReportRows.filter(
      (r) => r.study.branchName === targetBranch
    ).length;
    const todayStr = new Date().toLocaleDateString([], {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
    });

    setFormMode('create');
    setEditingStudyId(null);
    setEditingLegacyBranch(undefined);
    setFormError(null);
    setFormValues({
      title: `Speed of Service Study #${existingForBranch + 1}`,
      branchName: targetBranch,
      inspectionDate: todayStr,
      shiftLabel: inferCurrentShift(),
      inspectedBy: activeInspector || '',
      status: 'active',
    });
    setFormModalOpen(true);
  };

  const openEditModal = (row: DisplayStudyRow) => {
    setFormMode('edit');
    setEditingStudyId(row.id);
    setEditingLegacyBranch(row.isLegacy ? row.study.branchName : undefined);
    setFormError(null);
    setFormValues({
      title: row.study.title,
      branchName: row.study.branchName,
      inspectionDate: row.study.inspectionDate,
      shiftLabel: row.study.shiftLabel,
      inspectedBy: row.study.inspectedBy,
      status: row.study.status,
    });
    setFormModalOpen(true);
  };

  const handleSubmitForm = async (launchTimersAfterCreate: boolean) => {
    const trimmedTitle = formValues.title.trim();
    if (!trimmedTitle) {
      setFormError('Report title is required.');
      return;
    }

    setSubmittingForm(true);
    setFormError(null);
    try {
      if (formMode === 'create') {
        await onCreateStudy(
          { ...formValues, title: trimmedTitle },
          launchTimersAfterCreate
        );
      } else if (editingStudyId) {
        await onUpdateStudy(
          editingStudyId,
          { ...formValues, title: trimmedTitle },
          editingLegacyBranch
        );
      }
      setFormModalOpen(false);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Unable to save report.');
    } finally {
      setSubmittingForm(false);
    }
  };

  const openDeleteModal = (row: DisplayStudyRow) => {
    setDeleteTarget(row);
    setPinInput('');
    setPinError(null);
  };

  const handleConfirmDelete = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!deleteTarget) return;

    if (pinInput.trim() !== DELETE_PIN) {
      setPinError('Incorrect PIN. Enter authorized PIN to delete this report.');
      return;
    }

    setDeleting(true);
    setPinError(null);
    try {
      await onDeleteStudy(
        deleteTarget.id,
        deleteTarget.isLegacy ? deleteTarget.study.branchName : undefined
      );
      setDeleteTarget(null);
      setPinInput('');
    } catch (err) {
      setPinError(err instanceof Error ? err.message : 'Failed to delete report.');
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="space-y-6 pb-12 text-black">
      {/* Top Formal Banner */}
      <div className="bg-white border border-black p-6 flex flex-col md:flex-row md:items-center justify-between gap-5">
        <div className="space-y-1">
          <div className="flex items-center gap-2 text-xs font-bold tracking-wider text-red-600 uppercase">
            <Building2 className="w-4 h-4" />
            Jiang Nan Multi-Branch Study Hub · Speed Of Service Study
          </div>
          <h1 className="text-2xl font-extrabold tracking-tight text-black">
            Speed of Service Reports Dashboard
          </h1>
          <p className="text-xs text-neutral-700 max-w-2xl">
            Create multiple Speed of Service reports per branch, edit study details, track valid
            averages across all 10 SOP measures, and manage saved reports.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={() => openCreateModal()}
            className="inline-flex items-center gap-2 px-4 py-2.5 text-xs font-bold text-white bg-red-600 hover:bg-red-700 border border-red-600 transition-colors cursor-pointer"
          >
            <Plus className="w-4 h-4" aria-hidden="true" />
            Start New Report / Study
          </button>
        </div>
      </div>

      {/* KPI Summary Cards (Black, Red, and White) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 bg-white border border-black divide-y sm:divide-y-0 sm:divide-x divide-black">
        <div className="p-4 space-y-1">
          <p className="text-[11px] font-bold text-black uppercase">Saved Reports</p>
          <div className="text-2xl font-extrabold font-mono text-black tabular-nums">
            {overallTotals.totalReports}
          </div>
          <p className="text-[11px] text-neutral-600">
            {overallTotals.completedReports} completed · QR ready
          </p>
        </div>

        <div className="p-4 space-y-1">
          <p className="text-[11px] font-bold text-black uppercase">Total Samples Logged</p>
          <div className="text-2xl font-extrabold font-mono text-black">
            {overallTotals.totalCount}
          </div>
          <p className="text-[11px] text-neutral-600">Across all 10 SOP measures</p>
        </div>

        <div className="p-4 space-y-1">
          <p className="text-[11px] font-bold text-black uppercase">Overall Valid Average</p>
          <div className="text-2xl font-extrabold font-mono text-red-600">
            {overallTotals.validCount > 0 ? formatDurationCompact(overallTotals.avgMs) : '—'}
          </div>
          <p className="text-[11px] text-neutral-600">Measured from valid times only</p>
        </div>

        <div className="p-4 space-y-1">
          <p className="text-[11px] font-bold text-black uppercase">Valid Submissions</p>
          <div className="text-2xl font-extrabold font-mono text-black">
            {overallTotals.validCount}
          </div>
          <p className="text-[11px] text-neutral-600">Verified valid trials</p>
        </div>

        <div className="p-4 space-y-1">
          <p className="text-[11px] font-bold text-red-600 uppercase">Invalid / Flagged</p>
          <div className="text-2xl font-extrabold font-mono text-red-600">
            {overallTotals.invalidCount}
          </div>
          <p className="text-[11px] text-neutral-600">Excluded from average times</p>
        </div>
      </div>

      {/* Filters Toolbar */}
      <div className="bg-white border border-black px-4 py-3 flex flex-col sm:flex-row items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5 w-full sm:w-auto">
          <div className="flex items-center gap-1.5">
            <Filter className="w-3.5 h-3.5 text-black" />
            <span className="text-xs font-bold text-black">Filter:</span>
          </div>
          <select
            aria-label="Filter reports by branch"
            value={branchFilter}
            onChange={(e) => setBranchFilter(e.target.value)}
            className="px-2.5 py-1.5 text-xs font-semibold bg-white border border-black text-black focus:outline-none"
          >
            <option value="ALL">All 20 Branches</option>
            {BRANCHES.map((b) => (
              <option key={b} value={b}>
                {b}
              </option>
            ))}
          </select>

          <select
            aria-label="Filter reports by shift"
            value={shiftFilter}
            onChange={(e) => setShiftFilter(e.target.value as 'ALL' | ShiftLabel)}
            className="px-2.5 py-1.5 text-xs font-semibold bg-white border border-black text-black focus:outline-none"
          >
            <option value="ALL">All Shifts</option>
            {SHIFTS.map((s) => (
              <option key={s} value={s}>
                {s} Shift
              </option>
            ))}
          </select>

          {(branchFilter !== 'ALL' || shiftFilter !== 'ALL') && (
            <button
              type="button"
              onClick={() => {
                setBranchFilter('ALL');
                setShiftFilter('ALL');
              }}
              className="text-xs font-semibold text-red-600 hover:underline cursor-pointer"
            >
              Reset filters
            </button>
          )}
        </div>

        <div className="text-xs font-semibold text-black">
          Showing <span className="text-red-600 font-bold">{filteredReportRows.length}</span>{' '}
          {filteredReportRows.length === 1 ? 'report' : 'reports'} ({filteredRecords.length}{' '}
          samples)
        </div>
      </div>

      {/* ========================================================================== */}
      {/* SECTION 1: SAVED STUDY REPORTS (Supports Multiple Reports Per Branch)      */}
      {/* ========================================================================== */}
      <div className="bg-white border border-black overflow-hidden">
        <div className="px-5 py-3.5 border-b border-black flex flex-wrap items-center justify-between gap-3 bg-white">
          <div>
            <h2 className="text-sm font-extrabold text-black uppercase tracking-wide">
              Saved Branch Study Reports
            </h2>
            <p className="text-[11px] text-neutral-700">
              Each branch can hold multiple independent reports. Edit metadata, continue recording
              samples, open the formal report, or delete with PIN protection.
            </p>
          </div>
          <button
            type="button"
            onClick={() => openCreateModal(branchFilter !== 'ALL' ? branchFilter : undefined)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold text-black bg-white border border-black hover:bg-black hover:text-white transition-colors cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" aria-hidden="true" />
            New Report
          </button>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs text-black">
            <thead>
              <tr className="bg-[#3a3a3a] text-white text-[11px] font-bold uppercase tracking-wider">
                <th className="py-2.5 px-4 border-r border-neutral-400">Branch &amp; Report Title</th>
                <th className="py-2.5 px-3 border-r border-neutral-400">Date &amp; Shift</th>
                <th className="py-2.5 px-3 border-r border-neutral-400">Inspected By</th>
                <th className="py-2.5 px-3 text-center border-r border-neutral-400">Samples</th>
                <th className="py-2.5 px-3 text-center border-r border-neutral-400">Valid Avg</th>
                <th className="py-2.5 px-3 text-center border-r border-neutral-400">Valid / Invalid</th>
                <th className="py-2.5 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-black">
              {filteredReportRows.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-10 px-6 text-center text-neutral-600">
                    <p className="font-semibold text-black mb-2">
                      No saved study reports match the current filter.
                    </p>
                    <button
                      type="button"
                      onClick={() =>
                        openCreateModal(branchFilter !== 'ALL' ? branchFilter : undefined)
                      }
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold text-white bg-red-600 hover:bg-red-700 cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      Create First Study Report
                    </button>
                  </td>
                </tr>
              ) : (
                filteredReportRows.map((row) => {
                  const isActive = !row.isLegacy && activeStudyId === row.id;
                  return (
                    <tr
                      key={row.id}
                      className="bg-white hover:bg-neutral-50 transition-colors"
                    >
                      <td className="py-2.5 px-4 border-r border-black">
                        <div className="flex items-start gap-2">
                          <Building2 className="w-3.5 h-3.5 text-red-600 shrink-0 mt-0.5" />
                          <div className="min-w-0">
                            <div className="font-bold text-black flex flex-wrap items-center gap-1.5">
                              <span>{row.study.branchName}</span>
                              <span className="text-neutral-400">·</span>
                              <span className="text-red-600">{row.study.title}</span>
                              {isActive && (
                                <span className="text-[10px] font-bold uppercase text-white bg-black px-1.5 py-0.5">
                                  Active
                                </span>
                              )}
                              {row.study.status === 'completed' && (
                                <span className="text-[10px] font-bold uppercase text-black border border-black px-1.5 py-0.5">
                                  Completed
                                </span>
                              )}
                            </div>
                          </div>
                        </div>
                      </td>

                      <td className="py-2.5 px-3 border-r border-black whitespace-nowrap">
                        <div className="font-semibold text-black">{row.study.inspectionDate}</div>
                        <div className="text-[11px] text-neutral-600">
                          {row.study.shiftLabel} Shift
                        </div>
                      </td>

                      <td className="py-2.5 px-3 border-r border-black">
                        {row.study.inspectedBy || '—'}
                      </td>

                      <td className="py-2.5 px-3 text-center font-mono font-bold border-r border-black">
                        {row.sampleCount}
                      </td>

                      <td className="py-2.5 px-3 text-center font-mono font-bold text-red-600 border-r border-black">
                        {row.validCount > 0 ? formatDurationCompact(row.avgMs) : '—'}
                      </td>

                      <td className="py-2.5 px-3 text-center font-mono border-r border-black whitespace-nowrap">
                        <span className="text-black font-semibold">{row.validCount} ✓</span>
                        <span className="mx-1">/</span>
                        <span
                          className={
                            row.invalidCount > 0 ? 'text-red-600 font-bold' : 'text-black'
                          }
                        >
                          {row.invalidCount} ✗
                        </span>
                      </td>

                      <td className="py-2.5 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5 justify-end">
                          {!row.isLegacy && row.study.status === 'completed' ? (
                            <button
                              type="button"
                              onClick={() => setQrModalStudy(row.study)}
                              title="View unique read-only QR code for this completed report"
                              className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-bold text-white bg-red-600 border border-red-600 hover:bg-red-700 transition-colors cursor-pointer"
                            >
                              <QrCode className="w-3 h-3" aria-hidden="true" />
                              QR Code
                            </button>
                          ) : !row.isLegacy ? (
                            <button
                              type="button"
                              disabled={completingStudyId === row.id}
                              onClick={async () => {
                                setCompletingStudyId(row.id);
                                try {
                                  await onMarkStudyCompleted(row.id);
                                  setQrModalStudy({ ...row.study, status: 'completed' });
                                } finally {
                                  setCompletingStudyId(null);
                                }
                              }}
                              title="Mark report completed to generate its unique read-only QR code"
                              className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold text-black bg-white border border-black hover:bg-black hover:text-white disabled:opacity-50 transition-colors cursor-pointer"
                            >
                              <CheckCircle2 className="w-3 h-3" aria-hidden="true" />
                              {completingStudyId === row.id ? 'Completing...' : 'Complete'}
                            </button>
                          ) : null}

                          <button
                            type="button"
                            onClick={() => onContinueStudy(row.study)}
                            title="Record more measurements in this study"
                            className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-bold text-black bg-white border border-black hover:bg-black hover:text-white transition-colors cursor-pointer"
                          >
                            <Play className="w-3 h-3" aria-hidden="true" />
                            Record
                          </button>

                          <button
                            type="button"
                            onClick={() => onOpenStudyReport(row.id, row.study.branchName)}
                            title="Open formal checklist & summary report"
                            className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-bold text-white bg-black border border-black hover:bg-red-600 hover:border-red-600 transition-colors cursor-pointer"
                          >
                            <FileText className="w-3 h-3" aria-hidden="true" />
                            Report
                          </button>

                          <button
                            type="button"
                            onClick={() => openEditModal(row)}
                            title="Edit report details"
                            className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold text-black bg-white border border-black hover:bg-neutral-100 transition-colors cursor-pointer"
                          >
                            <Pencil className="w-3 h-3" aria-hidden="true" />
                            Edit
                          </button>

                          <button
                            type="button"
                            onClick={() => openDeleteModal(row)}
                            title="Delete report (PIN required)"
                            className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold text-red-600 bg-white border border-red-600 hover:bg-red-600 hover:text-white transition-colors cursor-pointer"
                          >
                            <Trash2 className="w-3 h-3" aria-hidden="true" />
                            Delete
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* ========================================================================== */}
      {/* SECTION 2: 20 OFFICIAL BRANCHES OVERVIEW (Quick Multi-Report Launcher)     */}
      {/* ========================================================================== */}
      <div className="bg-white border border-black overflow-hidden">
        <div className="px-5 py-3.5 border-b border-black bg-white">
          <h2 className="text-sm font-extrabold text-black uppercase tracking-wide">
            Branch Directory (20 Official Locations)
          </h2>
          <p className="text-[11px] text-neutral-700">
            Overview of report counts and valid average speeds across all branches. Click{' '}
            <strong>+ New Report</strong> on any branch to start an additional study.
          </p>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs text-black">
            <thead>
              <tr className="bg-[#3a3a3a] text-white text-[11px] font-bold uppercase tracking-wider">
                <th className="py-2.5 px-4 border-r border-neutral-400">Store Location (Branch)</th>
                <th className="py-2.5 px-3 text-center border-r border-neutral-400">Reports</th>
                <th className="py-2.5 px-3 text-center border-r border-neutral-400">
                  Total Samples
                </th>
                <th className="py-2.5 px-3 text-center border-r border-neutral-400">
                  Valid Avg Time
                </th>
                <th className="py-2.5 px-3 text-center border-r border-neutral-400">
                  Valid / Invalid
                </th>
                <th className="py-2.5 px-4 text-right">Branch Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-black">
              {branchStats.map((stat) => (
                <tr
                  key={stat.branchName}
                  className="bg-white hover:bg-neutral-50 transition-colors"
                >
                  <td className="py-2 px-4 font-bold text-black border-r border-black">
                    <div className="flex items-center gap-2">
                      <Building2 className="w-3.5 h-3.5 text-red-600 shrink-0" />
                      <span>{stat.branchName}</span>
                    </div>
                  </td>
                  <td className="py-2 px-3 text-center font-mono font-bold border-r border-black">
                    {stat.reportCount}
                  </td>
                  <td className="py-2 px-3 text-center font-mono border-r border-black">
                    {stat.count}
                  </td>
                  <td className="py-2 px-3 text-center font-mono font-bold text-red-600 border-r border-black">
                    {stat.validCount > 0 ? formatDurationCompact(stat.avgMs) : '—'}
                  </td>
                  <td className="py-2 px-3 text-center font-mono border-r border-black">
                    <span>{stat.validCount} ✓</span>
                    <span className="mx-1">/</span>
                    <span className={stat.invalidCount > 0 ? 'text-red-600 font-bold' : ''}>
                      {stat.invalidCount} ✗
                    </span>
                  </td>
                  <td className="py-2 px-4 text-right whitespace-nowrap">
                    <div className="inline-flex items-center gap-1.5 justify-end">
                      {stat.reportCount > 0 && (
                        <button
                          type="button"
                          onClick={() => {
                            setBranchFilter(stat.branchName);
                            window.scrollTo({ top: 0, behavior: 'smooth' });
                          }}
                          className="px-2.5 py-1 text-[11px] font-semibold text-black bg-white border border-black hover:bg-neutral-100 transition-colors cursor-pointer"
                        >
                          Filter ({stat.reportCount})
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => openCreateModal(stat.branchName)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-bold text-white bg-red-600 border border-red-600 hover:bg-red-700 transition-colors cursor-pointer"
                      >
                        <Plus className="w-3 h-3" aria-hidden="true" />
                        New Report
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* ========================================================================== */}
      {/* CREATE / EDIT STUDY REPORT MODAL                                           */}
      {/* ========================================================================== */}
      {formModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4"
          onClick={() => !submittingForm && setFormModalOpen(false)}
          role="dialog"
          aria-modal="true"
          aria-labelledby="study-form-modal-title"
        >
          <div
            className="w-full max-w-lg bg-white border border-black shadow-xl overflow-hidden text-black"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between px-5 py-3.5 bg-black text-white">
              <h2 id="study-form-modal-title" className="text-xs font-bold uppercase tracking-wider">
                {formMode === 'create'
                  ? 'Start New Branch Study Report'
                  : 'Edit Study Report Details'}
              </h2>
              <button
                type="button"
                disabled={submittingForm}
                onClick={() => setFormModalOpen(false)}
                aria-label="Close report dialog"
                className="p-1 text-white/80 hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-4">
              {formError && (
                <div className="px-3 py-2 text-xs font-semibold text-red-600 bg-red-50 border border-red-600">
                  {formError}
                </div>
              )}

              <div>
                <label
                  htmlFor="study-branch-input"
                  className="block text-[11px] font-bold uppercase tracking-wider text-black mb-1"
                >
                  Store Location (Branch)
                </label>
                <select
                  id="study-branch-input"
                  value={formValues.branchName}
                  onChange={(e) =>
                    setFormValues((prev) => ({ ...prev, branchName: e.target.value }))
                  }
                  className="w-full px-3 py-2 text-xs font-semibold text-black bg-white border border-black focus:outline-none"
                >
                  {BRANCHES.map((b) => (
                    <option key={b} value={b}>
                      {b}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label
                  htmlFor="study-title-input"
                  className="block text-[11px] font-bold uppercase tracking-wider text-black mb-1"
                >
                  Report Title
                </label>
                <input
                  id="study-title-input"
                  type="text"
                  maxLength={100}
                  value={formValues.title}
                  onChange={(e) =>
                    setFormValues((prev) => ({ ...prev, title: e.target.value }))
                  }
                  placeholder="e.g., Weekend Dinner Audit #2"
                  className="w-full px-3 py-2 text-xs text-black bg-white border border-black focus:outline-none focus:ring-1 focus:ring-red-600"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label
                    htmlFor="study-date-input"
                    className="block text-[11px] font-bold uppercase tracking-wider text-black mb-1"
                  >
                    Inspection Date
                  </label>
                  <input
                    id="study-date-input"
                    type="text"
                    maxLength={40}
                    value={formValues.inspectionDate}
                    onChange={(e) =>
                      setFormValues((prev) => ({ ...prev, inspectionDate: e.target.value }))
                    }
                    className="w-full px-3 py-2 text-xs text-black bg-white border border-black focus:outline-none focus:ring-1 focus:ring-red-600"
                  />
                </div>

                <div>
                  <label
                    htmlFor="study-shift-input"
                    className="block text-[11px] font-bold uppercase tracking-wider text-black mb-1"
                  >
                    Service Shift
                  </label>
                  <select
                    id="study-shift-input"
                    value={formValues.shiftLabel}
                    onChange={(e) =>
                      setFormValues((prev) => ({
                        ...prev,
                        shiftLabel: e.target.value as ShiftLabel,
                      }))
                    }
                    className="w-full px-3 py-2 text-xs font-semibold text-black bg-white border border-black focus:outline-none"
                  >
                    {SHIFTS.map((s) => (
                      <option key={s} value={s}>
                        {s}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label
                    htmlFor="study-inspector-input"
                    className="block text-[11px] font-bold uppercase tracking-wider text-black mb-1"
                  >
                    Inspected By
                  </label>
                  <input
                    id="study-inspector-input"
                    type="text"
                    maxLength={80}
                    value={formValues.inspectedBy}
                    onChange={(e) =>
                      setFormValues((prev) => ({ ...prev, inspectedBy: e.target.value }))
                    }
                    placeholder="Inspector full name"
                    className="w-full px-3 py-2 text-xs text-black bg-white border border-black focus:outline-none focus:ring-1 focus:ring-red-600"
                  />
                </div>

                <div>
                  <label
                    htmlFor="study-status-input"
                    className="block text-[11px] font-bold uppercase tracking-wider text-black mb-1"
                  >
                    Report Status
                  </label>
                  <select
                    id="study-status-input"
                    value={formValues.status}
                    onChange={(e) =>
                      setFormValues((prev) => ({
                        ...prev,
                        status: e.target.value as StudyStatus,
                      }))
                    }
                    className="w-full px-3 py-2 text-xs font-semibold text-black bg-white border border-black focus:outline-none"
                  >
                    <option value="active">Active (In Progress)</option>
                    <option value="completed">Completed</option>
                  </select>
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-end gap-2 px-5 py-3 border-t border-black bg-neutral-50">
              <button
                type="button"
                disabled={submittingForm}
                onClick={() => setFormModalOpen(false)}
                className="px-3.5 py-1.5 text-xs font-semibold text-black bg-white border border-black hover:bg-neutral-100 cursor-pointer"
              >
                Cancel
              </button>

              {formMode === 'create' ? (
                <>
                  <button
                    type="button"
                    disabled={submittingForm}
                    onClick={() => void handleSubmitForm(false)}
                    className="px-3.5 py-1.5 text-xs font-bold text-black bg-white border border-black hover:bg-black hover:text-white cursor-pointer disabled:opacity-50"
                  >
                    Create Report Only
                  </button>
                  <button
                    type="button"
                    disabled={submittingForm}
                    onClick={() => void handleSubmitForm(true)}
                    className="px-4 py-1.5 text-xs font-bold text-white bg-red-600 border border-red-600 hover:bg-red-700 cursor-pointer disabled:opacity-50"
                  >
                    {submittingForm ? 'Creating...' : 'Create & Start Timing'}
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  disabled={submittingForm}
                  onClick={() => void handleSubmitForm(false)}
                  className="px-4 py-1.5 text-xs font-bold text-white bg-red-600 border border-red-600 hover:bg-red-700 cursor-pointer disabled:opacity-50"
                >
                  {submittingForm ? 'Saving...' : 'Save Report Changes'}
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ========================================================================== */}
      {/* PIN-PROTECTED DELETE CONFIRMATION MODAL (PIN: 2026)                        */}
      {/* ========================================================================== */}
      {deleteTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4"
          onClick={() => !deleting && setDeleteTarget(null)}
          role="dialog"
          aria-modal="true"
          aria-labelledby="delete-study-modal-title"
        >
          <div
            className="w-full max-w-md bg-white border border-black shadow-xl overflow-hidden text-black"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between px-5 py-3.5 bg-red-600 text-white">
              <div className="flex items-center gap-2">
                <Lock className="w-4 h-4" aria-hidden="true" />
                <h2
                  id="delete-study-modal-title"
                  className="text-xs font-bold uppercase tracking-wider"
                >
                  PIN Required — Delete Study Report
                </h2>
              </div>
              <button
                type="button"
                disabled={deleting}
                onClick={() => setDeleteTarget(null)}
                aria-label="Close delete confirmation"
                className="p-1 text-white/80 hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleConfirmDelete} className="p-5 space-y-4">
              <div className="p-3 bg-neutral-100 border border-black text-xs space-y-1">
                <div className="font-bold text-black">{deleteTarget.study.branchName}</div>
                <div className="text-red-600 font-semibold">{deleteTarget.study.title}</div>
                <div className="text-[11px] text-neutral-700">
                  {deleteTarget.study.inspectionDate} · {deleteTarget.study.shiftLabel} Shift ·{' '}
                  <strong>{deleteTarget.sampleCount}</strong> logged{' '}
                  {deleteTarget.sampleCount === 1 ? 'measurement' : 'measurements'} will be
                  permanently deleted.
                </div>
              </div>

              <div>
                <label
                  htmlFor="delete-pin-input"
                  className="block text-[11px] font-bold uppercase tracking-wider text-black mb-1"
                >
                  Enter Deletion PIN
                </label>
                <input
                  id="delete-pin-input"
                  type="password"
                  inputMode="numeric"
                  autoFocus
                  maxLength={10}
                  value={pinInput}
                  onChange={(e) => {
                    setPinInput(e.target.value);
                    if (pinError) setPinError(null);
                  }}
                  placeholder="Enter 4-digit PIN"
                  className="w-full px-3 py-2 text-sm font-mono tracking-widest text-black bg-white border border-black focus:outline-none focus:ring-1 focus:ring-red-600"
                />
                {pinError && (
                  <p className="mt-1.5 text-xs font-semibold text-red-600">{pinError}</p>
                )}
              </div>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-black">
                <button
                  type="button"
                  disabled={deleting}
                  onClick={() => setDeleteTarget(null)}
                  className="px-3.5 py-1.5 text-xs font-semibold text-black bg-white border border-black hover:bg-neutral-100 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={deleting || !pinInput.trim()}
                  className="inline-flex items-center gap-1.5 px-4 py-1.5 text-xs font-bold text-white bg-red-600 border border-red-600 hover:bg-red-700 disabled:opacity-50 cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                  {deleting ? 'Deleting...' : 'Confirm Delete'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Completed Report Unique QR Code Modal */}
      <ReportQrModal
        study={qrModalStudy}
        onClose={() => setQrModalStudy(null)}
        onOpenReadOnlyView={onOpenReadOnlyReport}
      />
    </div>
  );
};
