import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  collection,
  deleteDoc,
  doc,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { Download, Menu, Plus, X } from 'lucide-react';
import {
  buildSafeMeasurementPayload,
  buildSafeStudyPayload,
  buildSafeStudySignatoriesPayload,
  buildSafeStudyUpdatePayload,
  clampString,
  db,
  generateSafeDocId,
  getCurrentSourceDomain,
  handleFirestoreError,
  OperationType,
  PUBLIC_REPORT_DOMAIN,
} from './firebase';
import { BRANCHES, MEASURE_MAP, MEASURES, STAGE_GROUPS } from './data/measures';
import {
  formatDuration,
  inferCurrentShift,
  type ActiveTimerInstance,
  type MeasureKey,
  type ReportSignatories,
  type ServiceMeasurement,
  type ShiftLabel,
  type StudyReport,
} from './types/measurement';
import { MeasureInstrument } from './components/MeasureInstrument';
import { MeasurementGuide } from './components/MeasurementGuide';
import { ReportsView } from './components/ReportsView';
import { DashboardView, type StudyFormValues } from './components/DashboardView';
import { ReadOnlyReportView } from './components/ReadOnlyReportView';
import {
  clearReadOnlyReportUrl,
  parseReadOnlyReportIdFromUrl,
  pushReadOnlyReportUrl,
} from './utils/qrReport';

type AppView = 'dashboard' | 'timers' | 'guide' | 'reports';

const SHIFTS: ShiftLabel[] = ['Breakfast', 'Lunch', 'Dinner', 'Late Night', 'All Day'];
const BRANCH_STORAGE_KEY = 'jnsos_branch_name';
const INSPECTOR_STORAGE_KEY = 'jnsos_inspected_by';
const STUDY_STORAGE_KEY = 'jnsos_active_study_id';
const SIGNATURES_STORAGE_KEY = 'jnsos_report_signatories_v1';

export default function App() {
  const [readOnlyReportId, setReadOnlyReportId] = useState<string | null>(() =>
    parseReadOnlyReportIdFromUrl()
  );

  useEffect(() => {
    const handlePopState = () => {
      setReadOnlyReportId(parseReadOnlyReportIdFromUrl());
    };
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  const handleOpenReadOnlyReport = useCallback((studyId: string) => {
    pushReadOnlyReportUrl(studyId);
    setReadOnlyReportId(studyId);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  const handleExitReadOnlyReport = useCallback(() => {
    clearReadOnlyReportUrl();
    setReadOnlyReportId(null);
  }, []);

  if (readOnlyReportId) {
    return (
      <ReadOnlyReportView
        studyId={readOnlyReportId}
        onExitReadOnly={handleExitReadOnlyReport}
      />
    );
  }

  return <WorkspaceApp onOpenReadOnlyReport={handleOpenReadOnlyReport} />;
}

interface WorkspaceAppProps {
  onOpenReadOnlyReport: (studyId: string) => void;
}

function WorkspaceApp({ onOpenReadOnlyReport }: WorkspaceAppProps) {
  const [activeView, setActiveView] = useState<AppView>('timers');
  const [selectedMeasureKey, setSelectedMeasureKey] = useState<MeasureKey>('ATC_ACK');
  const [initialReportKey, setInitialReportKey] = useState<'ALL' | MeasureKey>('ALL');
  const [reportStudyId, setReportStudyId] = useState<string | null>(null);
  const [shiftLabel, setShiftLabel] = useState<ShiftLabel>(() => inferCurrentShift());
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [branchName, setBranchName] = useState<string>(() => {
    try {
      const saved = window.localStorage.getItem(BRANCH_STORAGE_KEY);
      if (saved && (BRANCHES as readonly string[]).includes(saved)) {
        return saved;
      }
      return BRANCHES[0];
    } catch {
      return BRANCHES[0];
    }
  });

  const [inspectedBy, setInspectedBy] = useState<string>(() => {
    try {
      return window.localStorage.getItem(INSPECTOR_STORAGE_KEY) || '';
    } catch {
      return '';
    }
  });

  const [activeStudyId, setActiveStudyId] = useState<string | null>(() => {
    try {
      return window.localStorage.getItem(STUDY_STORAGE_KEY) || null;
    } catch {
      return null;
    }
  });

  // Public online Firestore synced studies & measurements
  const [studies, setStudies] = useState<StudyReport[]>([]);
  const [records, setRecords] = useState<ServiceMeasurement[]>([]);
  const [fatalError, setFatalError] = useState<Error | null>(null);

  // Live concurrent timers state (drift-free via Date.now() delta)
  const [activeTimers, setActiveTimers] = useState<ActiveTimerInstance[]>([]);
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const [savingMeasurement, setSavingMeasurement] = useState(false);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  if (fatalError) {
    throw fatalError;
  }

  const showToast = useCallback((msg: string) => {
    setToastMessage(msg);
    window.setTimeout(() => {
      setToastMessage((cur) => (cur === msg ? null : cur));
    }, 3500);
  }, []);

  const persistActiveStudyId = useCallback((nextId: string | null) => {
    setActiveStudyId(nextId);
    try {
      if (nextId) {
        window.localStorage.setItem(STUDY_STORAGE_KEY, nextId);
      } else {
        window.localStorage.removeItem(STUDY_STORAGE_KEY);
      }
    } catch {
      // Ignore storage quota restrictions
    }
  }, []);

  const hasRunningTimers = useMemo(
    () => activeTimers.some((t) => t.stoppedAtMs === undefined),
    [activeTimers]
  );

  useEffect(() => {
    if (!hasRunningTimers) return;
    setNowMs(Date.now());
    const id = window.setInterval(() => {
      setNowMs(Date.now());
    }, 100);
    return () => window.clearInterval(id);
  }, [hasRunningTimers]);

  // Subscribe to public online Firestore studies & measurements immediately on load
  useEffect(() => {
    const studiesQuery = query(
      collection(db, 'studies'),
      where('isPublic', '==', true),
      limit(300)
    );
    const unsubStudies = onSnapshot(
      studiesQuery,
      (snapshot) => {
        const list: StudyReport[] = snapshot.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<StudyReport, 'id'>),
        }));
        list.sort((a, b) => {
          const aTime = a.createdAt ? a.createdAt.toMillis() : 0;
          const bTime = b.createdAt ? b.createdAt.toMillis() : 0;
          return bTime - aTime;
        });
        setStudies(list);
      },
      (err) => {
        try {
          handleFirestoreError(err, OperationType.LIST, 'studies');
        } catch (wrapped) {
          setFatalError(wrapped as Error);
        }
      }
    );

    const measurementsQuery = query(
      collection(db, 'measurements'),
      where('isPublic', '==', true),
      limit(500)
    );
    const unsubMeasurements = onSnapshot(
      measurementsQuery,
      (snapshot) => {
        const list: ServiceMeasurement[] = snapshot.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<ServiceMeasurement, 'id'>),
        }));
        list.sort((a, b) => (b.stoppedAtIso > a.stoppedAtIso ? 1 : -1));
        setRecords(list);
      },
      (err) => {
        try {
          handleFirestoreError(err, OperationType.LIST, 'measurements');
        } catch (wrapped) {
          setFatalError(wrapped as Error);
        }
      }
    );

    return () => {
      unsubStudies();
      unsubMeasurements();
    };
  }, []);

  const activeStudy = useMemo(
    () => (activeStudyId ? studies.find((s) => s.id === activeStudyId) ?? null : null),
    [studies, activeStudyId]
  );

  const studiesForActiveBranch = useMemo(
    () => studies.filter((s) => s.branchName === branchName),
    [studies, branchName]
  );

  const handleSelectBranch = useCallback(
    (nextBranch: string, preserveStudyId?: string | null) => {
      const cleanBranch = clampString(nextBranch, 100) || BRANCHES[0];
      setBranchName(cleanBranch);
      try {
        window.localStorage.setItem(BRANCH_STORAGE_KEY, cleanBranch);
      } catch {
        // Ignore storage quota restrictions
      }
      if (preserveStudyId !== undefined) {
        persistActiveStudyId(preserveStudyId);
      } else {
        const matchingStudy = studies.find((s) => s.branchName === cleanBranch);
        persistActiveStudyId(matchingStudy?.id ?? null);
      }
      showToast(`Store location set to ${cleanBranch}`);
    },
    [persistActiveStudyId, showToast, studies]
  );

  const handleChangeInspectedBy = useCallback((value: string) => {
    const clean = value.slice(0, 80);
    setInspectedBy(clean);
    try {
      window.localStorage.setItem(INSPECTOR_STORAGE_KEY, clean);
    } catch {
      // Ignore storage quota restrictions
    }
  }, []);

  const handleSelectStudy = useCallback(
    (studyId: string) => {
      const target = studies.find((s) => s.id === studyId);
      if (!target) return;
      persistActiveStudyId(target.id);
      setBranchName(target.branchName);
      setShiftLabel(target.shiftLabel);
      if (target.inspectedBy) {
        handleChangeInspectedBy(target.inspectedBy);
      }
      try {
        window.localStorage.setItem(BRANCH_STORAGE_KEY, target.branchName);
      } catch {
        // Ignore storage quota restrictions
      }
      showToast(`Active study: ${target.branchName} · ${target.title}`);
    },
    [handleChangeInspectedBy, persistActiveStudyId, showToast, studies]
  );

  const handleCreateStudy = useCallback(
    async (values: StudyFormValues, launchTimers: boolean) => {
      const studyId = generateSafeDocId('study');
      const path = `studies/${studyId}`;
      try {
        const payload = buildSafeStudyPayload(values);
        await setDoc(doc(db, 'studies', studyId), payload);

        setBranchName(values.branchName);
        setShiftLabel(values.shiftLabel);
        if (values.inspectedBy.trim()) {
          handleChangeInspectedBy(values.inspectedBy.trim());
        }
        try {
          window.localStorage.setItem(BRANCH_STORAGE_KEY, values.branchName);
        } catch {
          // Ignore storage restrictions
        }
        persistActiveStudyId(studyId);
        showToast(`Created report "${values.title}" for ${values.branchName}`);
        if (launchTimers) {
          setActiveView('timers');
        }
      } catch (err) {
        try {
          handleFirestoreError(err, OperationType.CREATE, path);
        } catch (wrapped) {
          setFatalError(wrapped as Error);
        }
      }
    },
    [handleChangeInspectedBy, persistActiveStudyId, showToast]
  );

  const handleUpdateStudy = useCallback(
    async (studyId: string, values: StudyFormValues, legacyBranchName?: string) => {
      const studyIdSet = new Set(studies.map((s) => s.id));

      // If editing a legacy pre-study branch log group, promote it to a real Firestore study
      if (legacyBranchName) {
        const newStudyId = generateSafeDocId('study');
        const createPath = `studies/${newStudyId}`;
        try {
          await setDoc(doc(db, 'studies', newStudyId), buildSafeStudyPayload(values));

          const legacyRecords = records.filter(
            (r) => r.branchName === legacyBranchName && (!r.studyId || !studyIdSet.has(r.studyId))
          );
          for (let i = 0; i < legacyRecords.length; i += 400) {
            const batch = writeBatch(db);
            for (const item of legacyRecords.slice(i, i + 400)) {
              batch.update(doc(db, 'measurements', item.id), {
                studyId: newStudyId,
                branchName: clampString(values.branchName, 100),
                inspectedBy: clampString(values.inspectedBy, 80),
                shiftLabel: values.shiftLabel,
                updatedAt: serverTimestamp(),
              });
            }
            await batch.commit();
          }

          persistActiveStudyId(newStudyId);
          showToast(`Saved report "${values.title}" (${legacyRecords.length} samples linked)`);
        } catch (err) {
          try {
            handleFirestoreError(err, OperationType.UPDATE, createPath);
          } catch (wrapped) {
            setFatalError(wrapped as Error);
          }
        }
        return;
      }

      const path = `studies/${studyId}`;
      try {
        await updateDoc(doc(db, 'studies', studyId), {
          ...buildSafeStudyUpdatePayload(values),
        });

        // Sync linked measurements' branchName / inspectedBy if edited
        const linkedRecords = records.filter((r) => r.studyId === studyId);
        const cleanBranch = clampString(values.branchName, 100);
        const cleanInspector = clampString(values.inspectedBy, 80);
        const toSync = linkedRecords.filter(
          (r) => r.branchName !== cleanBranch || (r.inspectedBy ?? '') !== cleanInspector
        );

        for (let i = 0; i < toSync.length; i += 400) {
          const batch = writeBatch(db);
          for (const item of toSync.slice(i, i + 400)) {
            batch.update(doc(db, 'measurements', item.id), {
              branchName: cleanBranch,
              inspectedBy: cleanInspector,
              updatedAt: serverTimestamp(),
            });
          }
          await batch.commit();
        }

        if (activeStudyId === studyId) {
          setBranchName(values.branchName);
          setShiftLabel(values.shiftLabel);
          if (values.inspectedBy.trim()) {
            handleChangeInspectedBy(values.inspectedBy.trim());
          }
        }
        showToast(`Updated report "${values.title}"`);
      } catch (err) {
        try {
          handleFirestoreError(err, OperationType.UPDATE, path);
        } catch (wrapped) {
          setFatalError(wrapped as Error);
        }
      }
    },
    [activeStudyId, handleChangeInspectedBy, persistActiveStudyId, records, showToast, studies]
  );

  const handleDeleteStudy = useCallback(
    async (studyId: string, legacyBranchName?: string) => {
      const studyIdSet = new Set(studies.map((s) => s.id));
      const targetRecords = legacyBranchName
        ? records.filter(
            (r) => r.branchName === legacyBranchName && (!r.studyId || !studyIdSet.has(r.studyId))
          )
        : records.filter((r) => r.studyId === studyId);

      try {
        for (let i = 0; i < targetRecords.length; i += 400) {
          const batch = writeBatch(db);
          for (const item of targetRecords.slice(i, i + 400)) {
            batch.delete(doc(db, 'measurements', item.id));
          }
          await batch.commit();
        }

        if (!legacyBranchName) {
          await deleteDoc(doc(db, 'studies', studyId));
        }

        // Remove any saved local signature data for this deleted report
        try {
          const raw = window.localStorage.getItem(SIGNATURES_STORAGE_KEY);
          if (raw) {
            const parsed = JSON.parse(raw) as Record<string, unknown>;
            delete parsed[`study:${studyId}`];
            window.localStorage.setItem(SIGNATURES_STORAGE_KEY, JSON.stringify(parsed));
          }
        } catch {
          // Ignore storage cleanup errors
        }

        if (activeStudyId === studyId) {
          persistActiveStudyId(null);
        }
        if (reportStudyId === studyId) {
          setReportStudyId(null);
        }
        showToast(
          `Deleted report and ${targetRecords.length} logged ${
            targetRecords.length === 1 ? 'measurement' : 'measurements'
          }`
        );
      } catch (err) {
        try {
          handleFirestoreError(
            err,
            OperationType.DELETE,
            legacyBranchName ? 'measurements' : `studies/${studyId}`
          );
        } catch (wrapped) {
          setFatalError(wrapped as Error);
        }
      }
    },
    [activeStudyId, persistActiveStudyId, records, reportStudyId, showToast, studies]
  );

  const handleMarkStudyCompleted = useCallback(
    async (studyId: string) => {
      const target = studies.find((s) => s.id === studyId);
      const path = `studies/${studyId}`;
      try {
        await updateDoc(doc(db, 'studies', studyId), {
          status: 'completed',
          sourceDomain: clampString(getCurrentSourceDomain(), 120),
          publishedDomain: PUBLIC_REPORT_DOMAIN,
          updatedAt: serverTimestamp(),
        });
        showToast(
          target
            ? `Completed "${target.title}" — saved to Firestore & QR ready for ${PUBLIC_REPORT_DOMAIN}`
            : `Report marked completed — QR ready for ${PUBLIC_REPORT_DOMAIN}`
        );
      } catch (err) {
        try {
          handleFirestoreError(err, OperationType.UPDATE, path);
        } catch (wrapped) {
          setFatalError(wrapped as Error);
        }
      }
    },
    [showToast, studies]
  );

  const handleSaveStudySignatories = useCallback(
    async (studyId: string, signatories: ReportSignatories) => {
      const path = `studies/${studyId}`;
      try {
        await updateDoc(doc(db, 'studies', studyId), {
          ...buildSafeStudySignatoriesPayload(signatories),
        });
        showToast('Signatory names & dates synced in realtime to Firestore');
      } catch (err) {
        try {
          handleFirestoreError(err, OperationType.UPDATE, path);
        } catch (wrapped) {
          setFatalError(wrapped as Error);
        }
      }
    },
    [showToast]
  );

  const handleOpenReport = useCallback(
    (key: 'ALL' | MeasureKey) => {
      setInitialReportKey(key);
      setReportStudyId(activeStudyId);
      setActiveView('reports');
    },
    [activeStudyId]
  );

  // --- Timer Lifecycle Handlers ---
  const handleStartTimer = useCallback(
    (
      measureKey: MeasureKey,
      initial?: Partial<
        Pick<
          ActiveTimerInstance,
          | 'tableLabel'
          | 'staffLabel'
          | 'secondaryStaffLabel'
          | 'ticketRef'
          | 'categoryLabel'
          | 'pax'
          | 'notes'
        >
      >
    ): string => {
      const def = MEASURE_MAP[measureKey];
      const now = Date.now();
      const id = generateSafeDocId(`tmr_${measureKey.toLowerCase()}`);
      const instance: ActiveTimerInstance = {
        id,
        measureKey,
        startedAtMs: now,
        startedAtIso: new Date(now).toISOString(),
        tableLabel: initial?.tableLabel ?? '',
        staffLabel: initial?.staffLabel ?? '',
        secondaryStaffLabel: initial?.secondaryStaffLabel ?? '',
        ticketRef: initial?.ticketRef ?? '',
        categoryLabel: initial?.categoryLabel ?? def.categoryPresets[0] ?? '',
        pax: initial?.pax ?? '',
        notes: initial?.notes ?? '',
        isValid: true,
        checkpoints: [],
        checkedGates: {},
      };

      setActiveTimers((prev) => {
        if (!def.supportsConcurrent) {
          return [...prev.filter((t) => t.measureKey !== measureKey), instance];
        }
        return [...prev, instance];
      });
      setNowMs(now);
      return id;
    },
    []
  );

  const handleUpdateTimer = useCallback(
    (timerId: string, updater: (t: ActiveTimerInstance) => ActiveTimerInstance) => {
      setActiveTimers((prev) => prev.map((t) => (t.id === timerId ? updater(t) : t)));
    },
    []
  );

  const handleCancelTimer = useCallback((timerId: string) => {
    setActiveTimers((prev) => prev.filter((t) => t.id !== timerId));
  }, []);

  const handleStopTimer = useCallback((timerId: string) => {
    const stopNow = Date.now();
    const stoppedAtIso = new Date(stopNow).toISOString();
    setActiveTimers((prev) =>
      prev.map((t) =>
        t.id === timerId && t.stoppedAtMs === undefined
          ? { ...t, stoppedAtMs: stopNow, stoppedAtIso }
          : t
      )
    );
    setNowMs(stopNow);
  }, []);

  const handleSaveTimer = useCallback(
    async (timer: ActiveTimerInstance, options?: { chainToKey?: MeasureKey }) => {
      if (!timer.isValid && !timer.notes.trim()) {
        setToastMessage('Error: Remarks are required when marking a measurement as Invalid.');
        setTimeout(() => setToastMessage(null), 4000);
        return;
      }

      const stopNow = timer.stoppedAtMs ?? Date.now();
      const durationMs = Math.max(100, stopNow - timer.startedAtMs);
      const stoppedAtIso = timer.stoppedAtIso ?? new Date(stopNow).toISOString();
      const def = MEASURE_MAP[timer.measureKey];

      const combinedStaff =
        timer.measureKey === 'SET' && timer.secondaryStaffLabel
          ? `${timer.staffLabel || 'Host'} → ${timer.secondaryStaffLabel}`
          : timer.staffLabel;

      const formattedCheckpoints = timer.checkpoints
        .slice(0, 6)
        .map((c) => `${c.label} · ${formatDuration(c.elapsedMs)}`);

      setActiveTimers((prev) => prev.filter((t) => t.id !== timer.id));

      if (options?.chainToKey) {
        const nextDef = MEASURE_MAP[options.chainToKey];
        const chainNow = Date.now();
        const nextId = generateSafeDocId(`tmr_${options.chainToKey.toLowerCase()}`);
        const chained: ActiveTimerInstance = {
          id: nextId,
          measureKey: options.chainToKey,
          startedAtMs: chainNow,
          startedAtIso: new Date(chainNow).toISOString(),
          tableLabel: timer.tableLabel === 'Podium' ? '' : timer.tableLabel,
          staffLabel: timer.secondaryStaffLabel || timer.staffLabel,
          secondaryStaffLabel: '',
          ticketRef: timer.ticketRef,
          categoryLabel: nextDef.categoryPresets[0] ?? '',
          pax: timer.pax,
          notes: '',
          isValid: true,
          checkpoints: [],
          checkedGates: {},
        };
        setActiveTimers((prev) => {
          if (!nextDef.supportsConcurrent) {
            return [...prev.filter((t) => t.measureKey !== options.chainToKey), chained];
          }
          return [...prev, chained];
        });
        setSelectedMeasureKey(options.chainToKey);
      }

      setSavingMeasurement(true);
      const docId = generateSafeDocId(def.key.toLowerCase());
      const path = `measurements/${docId}`;
      try {
        // Ensure measurements are always linked to an active study report for this branch
        let resolvedStudyId =
          activeStudy && activeStudy.branchName === branchName ? activeStudy.id : null;

        if (!resolvedStudyId) {
          const existingBranchStudy = studies.find(
            (s) => s.branchName === branchName && s.status === 'active'
          );
          if (existingBranchStudy) {
            resolvedStudyId = existingBranchStudy.id;
            persistActiveStudyId(resolvedStudyId);
          } else {
            const newStudyId = generateSafeDocId('study');
            const branchCount = studies.filter((s) => s.branchName === branchName).length;
            const todayLabel = new Date().toLocaleDateString([], {
              year: 'numeric',
              month: 'short',
              day: 'numeric',
            });
            await setDoc(
              doc(db, 'studies', newStudyId),
              buildSafeStudyPayload({
                title: `Speed of Service Study #${branchCount + 1}`,
                branchName,
                inspectionDate: todayLabel,
                shiftLabel,
                inspectedBy,
                status: 'active',
              })
            );
            resolvedStudyId = newStudyId;
            persistActiveStudyId(newStudyId);
          }
        }

        const payload = buildSafeMeasurementPayload({
          studyId: resolvedStudyId,
          branchName,
          measureKey: def.key,
          measureCode: def.code,
          measureName: def.name,
          methodType: def.methodType,
          durationMs,
          startedAtIso: timer.startedAtIso,
          stoppedAtIso,
          tableLabel: timer.tableLabel,
          staffLabel: combinedStaff,
          ticketRef: timer.ticketRef,
          shiftLabel,
          categoryLabel: timer.categoryLabel,
          checkpoints: formattedCheckpoints,
          notes: timer.notes,
          pax: timer.pax,
          inspectedBy,
          isValid: timer.isValid,
        });

        await setDoc(doc(db, 'measurements', docId), payload);
        showToast(
          options?.chainToKey
            ? `Saved ${def.code} (${formatDuration(durationMs)}) online & started ${MEASURE_MAP[options.chainToKey].code}`
            : `Saved ${def.code} · ${formatDuration(durationMs)} (${branchName}) publicly online`
        );
      } catch (err) {
        try {
          handleFirestoreError(err, OperationType.CREATE, path);
        } catch (wrapped) {
          setFatalError(wrapped as Error);
        }
      } finally {
        setSavingMeasurement(false);
      }
    },
    [activeStudy, branchName, inspectedBy, persistActiveStudyId, shiftLabel, showToast, studies]
  );

  const handleExportCsv = () => {
    if (records.length === 0) return;
    const headers = [
      'Record ID',
      'Store Location (Branch)',
      'Inspected By',
      'Measure Key',
      'Measure Code',
      'Measure Name',
      'Duration (ms)',
      'TIME',
      'PAX',
      'REMARKS',
      'Started At (UTC ISO)',
      'Stopped At (UTC ISO)',
      'Server Timestamp',
      'Table / Zone',
      'Staff',
      'Ticket Ref',
      'Shift',
      'Category',
      'Checkpoints',
    ];

    const escapeCell = (val: string | number) => {
      const str = String(val ?? '');
      if (str.includes(',') || str.includes('"') || str.includes('\n')) {
        return `"${str.replace(/"/g, '""')}"`;
      }
      return str;
    };

    const rows = records.map((r) => [
      r.id,
      r.branchName || '',
      r.inspectedBy || '',
      r.measureKey,
      r.measureCode,
      r.measureName,
      r.durationMs,
      formatDuration(r.durationMs),
      r.pax || '',
      r.notes,
      r.startedAtIso,
      r.stoppedAtIso,
      r.createdAt ? r.createdAt.toDate().toISOString() : '',
      r.tableLabel,
      r.staffLabel,
      r.ticketRef,
      r.shiftLabel,
      r.categoryLabel,
      r.checkpoints.join(' | '),
    ]);

    const csv = [headers, ...rows].map((row) => row.map(escapeCell).join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `jn-sos-study-service-times-${new Date().toISOString().slice(0, 10)}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  const currentMeasure = MEASURE_MAP[selectedMeasureKey];
  const recentForSelected = useMemo(
    () => records.filter((r) => r.measureKey === selectedMeasureKey),
    [records, selectedMeasureKey]
  );

  const countByMeasure = useMemo(() => {
    const map = new Map<MeasureKey, number>();
    for (const r of records) {
      map.set(r.measureKey, (map.get(r.measureKey) ?? 0) + 1);
    }
    return map;
  }, [records]);

  const runningCountByMeasure = useMemo(() => {
    const map = new Map<MeasureKey, number>();
    for (const t of activeTimers) {
      if (t.stoppedAtMs === undefined) {
        map.set(t.measureKey, (map.get(t.measureKey) ?? 0) + 1);
      }
    }
    return map;
  }, [activeTimers]);

  const unsavedCountByMeasure = useMemo(() => {
    const map = new Map<MeasureKey, number>();
    for (const t of activeTimers) {
      if (t.stoppedAtMs !== undefined) {
        map.set(t.measureKey, (map.get(t.measureKey) ?? 0) + 1);
      }
    }
    return map;
  }, [activeTimers]);

  const backgroundTimers = useMemo(
    () =>
      activeTimers.filter(
        (t) => activeView !== 'timers' || t.measureKey !== selectedMeasureKey
      ),
    [activeTimers, activeView, selectedMeasureKey]
  );

  const navItems: { id: AppView; label: string }[] = [
    { id: 'dashboard', label: 'Studies Dashboard' },
    { id: 'timers', label: 'Live Timers' },
    { id: 'guide', label: 'Measurement Guide' },
    { id: 'reports', label: 'Reports' },
  ];

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 text-slate-900">
      {/* Top Bar Contract: 3 clean zones separated by gap-8 */}
      <header className="sticky top-0 z-30 bg-white border-b border-slate-200 print:hidden">
        <div className="max-w-[1440px] mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-8">
          {/* Zone 1: Single-line wordmark with Logo */}
          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen((o) => !o)}
              className="lg:hidden p-2 -ml-2 text-slate-600 hover:text-slate-900 cursor-pointer"
              aria-label="Toggle navigation menu"
            >
              {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
            </button>
            <button
              type="button"
              onClick={() => setActiveView('timers')}
              className="flex items-center gap-2.5 text-left cursor-pointer"
            >
              <img
                src={`${import.meta.env.BASE_URL}assets/aistudio/JN_LOGO_LANDSCAPE_25408581.png`}
                alt="Jiang Nan"
                className="h-8 w-auto object-contain"
              />
              <span className="text-sm font-extrabold tracking-tight text-slate-900 whitespace-nowrap hidden sm:inline">
                Speed of Service Study
              </span>
            </button>
          </div>

          {/* Zone 2: Clean single-line nav links */}
          <nav className="hidden md:flex items-center gap-7 text-sm font-medium">
            {navItems.map((item) => {
              const active = activeView === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    if (item.id === 'reports') setInitialReportKey('ALL');
                    setActiveView(item.id);
                  }}
                  className={`py-5 border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    active
                      ? 'border-red-600 text-slate-900 font-semibold'
                      : 'border-transparent text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </nav>

          {/* Zone 3: 1 primary action */}
          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              disabled={records.length === 0}
              onClick={handleExportCsv}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 disabled:opacity-40 disabled:cursor-not-allowed rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" aria-hidden="true" />
              Export CSV
            </button>
          </div>
        </div>

        {/* Mobile Navigation Drawer */}
        {mobileMenuOpen && (
          <div className="lg:hidden border-t border-slate-200 bg-white px-4 py-3 space-y-2">
            <div className="flex flex-wrap gap-2 pb-2 border-b border-slate-200">
              {navItems.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    if (item.id === 'reports') setInitialReportKey('ALL');
                    setActiveView(item.id);
                    setMobileMenuOpen(false);
                  }}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md cursor-pointer ${
                    activeView === item.id
                      ? 'bg-red-600 text-white'
                      : 'bg-slate-100 text-slate-700'
                  }`}
                >
                  {item.label}
                </button>
              ))}
            </div>

            {activeView === 'timers' && (
              <div className="grid grid-cols-2 gap-1.5 pt-1">
                {MEASURES.map((m) => (
                  <button
                    key={m.key}
                    type="button"
                    onClick={() => {
                      setSelectedMeasureKey(m.key);
                      setMobileMenuOpen(false);
                    }}
                    className={`px-2.5 py-2 text-left text-xs rounded-md cursor-pointer ${
                      selectedMeasureKey === m.key
                        ? 'bg-slate-900 text-white font-semibold'
                        : 'bg-slate-50 text-slate-700'
                    }`}
                  >
                    <span className="font-mono mr-1">{m.code}</span>
                    <span className="truncate">{m.name.split(' ')[0]}</span>
                  </button>
                ))}
              </div>
            )}
          </div>
        )}
      </header>

      {/* Main Workspace */}
      <div className="flex-1 max-w-[1440px] w-full mx-auto px-4 sm:px-6 py-6">
        {/* Background Running / Unsaved Timers Dock */}
        {backgroundTimers.length > 0 && (
          <div className="mb-5 bg-slate-900 text-white rounded-xl px-4 py-3 flex flex-wrap items-center justify-between gap-3 print:hidden">
            <div className="text-xs font-medium text-slate-300">
              Active & Unsaved Timers ({backgroundTimers.length})
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {backgroundTimers.map((t) => {
                const def = MEASURE_MAP[t.measureKey];
                const isStopped = t.stoppedAtMs !== undefined;
                const elapsed = isStopped
                  ? Math.max(100, (t.stoppedAtMs ?? nowMs) - t.startedAtMs)
                  : Math.max(0, nowMs - t.startedAtMs);
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => {
                      setSelectedMeasureKey(t.measureKey);
                      setActiveView('timers');
                    }}
                    className="inline-flex items-center gap-2 px-3 py-1.5 text-xs bg-slate-800 hover:bg-slate-700 rounded-md transition-colors cursor-pointer"
                  >
                    <span className="font-mono font-bold text-red-400">{def.code}</span>
                    <span>{t.tableLabel || t.ticketRef || def.name.split(' ')[0]}</span>
                    <span className="font-mono tabular-nums text-white font-semibold">
                      {formatDuration(elapsed)}
                    </span>
                    {isStopped && (
                      <span className="text-[11px] font-semibold text-amber-400">Unsaved</span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {activeView === 'timers' ? (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            {/* Desktop Sidebar: Shift Context + All 10 Measures */}
            <aside className="hidden lg:block lg:col-span-3 space-y-5">
              {/* Store Location (Branch), Inspector & Shift Panel */}
              <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
                <div className="space-y-1.5">
                  <label htmlFor="branch-select" className="block text-xs text-slate-500">
                    Store Location (Branch)
                  </label>
                  <select
                    id="branch-select"
                    value={branchName}
                    onChange={(e) => handleSelectBranch(e.target.value)}
                    className="w-full px-2.5 py-2 text-xs font-semibold text-slate-900 bg-slate-50 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-red-600/20"
                  >
                    {BRANCHES.map((b) => (
                      <option key={b} value={b}>
                        {b}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="pt-2 border-t border-slate-200 space-y-1.5">
                  <div className="flex items-center justify-between">
                    <label htmlFor="study-select" className="block text-xs text-slate-500">
                      Active Study Report
                    </label>
                    <button
                      type="button"
                      onClick={() => {
                        const todayLabel = new Date().toLocaleDateString([], {
                          year: 'numeric',
                          month: 'short',
                          day: 'numeric',
                        });
                        void handleCreateStudy(
                          {
                            title: `Speed of Service Study #${studiesForActiveBranch.length + 1}`,
                            branchName,
                            inspectionDate: todayLabel,
                            shiftLabel,
                            inspectedBy,
                            status: 'active',
                          },
                          false
                        );
                      }}
                      className="inline-flex items-center gap-0.5 text-[11px] font-bold text-red-600 hover:underline cursor-pointer"
                    >
                      <Plus className="w-3 h-3" />
                      New Report
                    </button>
                  </div>
                  <select
                    id="study-select"
                    value={activeStudy && activeStudy.branchName === branchName ? activeStudy.id : ''}
                    onChange={(e) => {
                      if (e.target.value) handleSelectStudy(e.target.value);
                    }}
                    className="w-full px-2.5 py-1.5 text-xs font-medium text-slate-900 bg-slate-50 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-red-600/20"
                  >
                    {studiesForActiveBranch.length === 0 ? (
                      <option value="">Auto-create Report #1 on first save</option>
                    ) : (
                      studiesForActiveBranch.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.title} ({s.inspectionDate})
                        </option>
                      ))
                    )}
                  </select>
                </div>

                <div className="pt-2 border-t border-slate-200 space-y-1.5">
                  <label htmlFor="inspector-input" className="block text-xs text-slate-500">
                    Inspected By
                  </label>
                  <input
                    id="inspector-input"
                    type="text"
                    maxLength={80}
                    placeholder="Enter inspector name..."
                    value={inspectedBy}
                    onChange={(e) => handleChangeInspectedBy(e.target.value)}
                    className="w-full px-2.5 py-1.5 text-xs text-slate-900 bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-red-600/20"
                  />
                </div>

                <div className="pt-2 border-t border-slate-200 space-y-1.5">
                  <label htmlFor="shift-select" className="block text-xs text-slate-500">
                    Active Service Shift
                  </label>
                  <select
                    id="shift-select"
                    value={shiftLabel}
                    onChange={(e) => setShiftLabel(e.target.value as ShiftLabel)}
                    className="w-full px-2.5 py-1.5 text-xs font-medium text-slate-800 bg-slate-50 border border-slate-300 rounded-lg"
                  >
                    {SHIFTS.map((s) => (
                      <option key={s} value={s}>
                        {s}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* 10 Measures Selector grouped by service stage */}
              <div className="bg-white border border-slate-200 rounded-xl overflow-hidden divide-y divide-slate-200">
                {STAGE_GROUPS.map((group) => {
                  const groupItems = MEASURES.filter((m) => m.stageGroup === group);
                  return (
                    <div key={group} className="py-2">
                      <div className="px-4 py-1.5 text-xs font-semibold text-slate-500">
                        {group}
                      </div>
                      <div className="space-y-0.5 px-2">
                        {groupItems.map((m) => {
                          const selected = selectedMeasureKey === m.key;
                          const runningCount = runningCountByMeasure.get(m.key) ?? 0;
                          const unsavedCount = unsavedCountByMeasure.get(m.key) ?? 0;
                          const savedCount = countByMeasure.get(m.key) ?? 0;
                          return (
                            <button
                              key={m.key}
                              type="button"
                              onClick={() => setSelectedMeasureKey(m.key)}
                              className={`w-full px-2.5 py-2 rounded-lg text-left transition-colors flex items-center justify-between gap-2 cursor-pointer ${
                                selected
                                  ? 'bg-slate-900 text-white'
                                  : 'text-slate-700 hover:bg-slate-100'
                              }`}
                            >
                              <div className="min-w-0">
                                <div className="flex items-baseline gap-1.5 text-xs">
                                  <span
                                    className={`font-mono font-bold ${
                                      selected ? 'text-red-400' : 'text-red-700'
                                    }`}
                                  >
                                    {m.code}
                                  </span>
                                  <span className="font-medium truncate">{m.name}</span>
                                </div>
                              </div>
                              <span
                                className={`font-mono text-[11px] tabular-nums shrink-0 ${
                                  runningCount > 0
                                    ? selected
                                      ? 'text-emerald-400 font-bold'
                                      : 'text-red-600 font-bold'
                                    : unsavedCount > 0
                                      ? selected
                                        ? 'text-amber-300 font-bold'
                                        : 'text-amber-600 font-bold'
                                      : 'text-slate-400'
                                }`}
                              >
                                {runningCount > 0
                                  ? `${runningCount} live`
                                  : unsavedCount > 0
                                    ? `${unsavedCount} unsaved`
                                    : `${savedCount} logs`}
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  );
                })}
              </div>
            </aside>

            {/* Main Instrument Panel */}
            <main className="lg:col-span-9 min-w-0">
              <div className="lg:hidden mb-4 space-y-2">
                <div className="grid grid-cols-2 gap-2">
                  <select
                    aria-label="Select Store Location (Branch)"
                    value={branchName}
                    onChange={(e) => handleSelectBranch(e.target.value)}
                    className="px-3 py-2 text-xs font-semibold bg-white border border-slate-300 rounded-lg"
                  >
                    {BRANCHES.map((b) => (
                      <option key={b} value={b}>
                        {b}
                      </option>
                    ))}
                  </select>
                  <input
                    type="text"
                    maxLength={80}
                    placeholder="Inspected By..."
                    value={inspectedBy}
                    onChange={(e) => handleChangeInspectedBy(e.target.value)}
                    className="px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg"
                  />
                </div>
                <div className="flex items-center gap-2">
                  <select
                    aria-label="Select service measure"
                    value={selectedMeasureKey}
                    onChange={(e) => setSelectedMeasureKey(e.target.value as MeasureKey)}
                    className="flex-1 px-3 py-2 text-sm font-medium bg-white border border-slate-300 rounded-lg"
                  >
                    {MEASURES.map((m) => (
                      <option key={m.key} value={m.key}>
                        {String(m.order).padStart(2, '0')}. {m.code} — {m.name}
                      </option>
                    ))}
                  </select>
                  <select
                    aria-label="Select shift"
                    value={shiftLabel}
                    onChange={(e) => setShiftLabel(e.target.value as ShiftLabel)}
                    className="px-3 py-2 text-xs font-medium bg-white border border-slate-300 rounded-lg"
                  >
                    {SHIFTS.map((s) => (
                      <option key={s} value={s}>
                        {s}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <MeasureInstrument
                measure={currentMeasure}
                nowMs={nowMs}
                branchName={branchName}
                shiftLabel={shiftLabel}
                activeTimers={activeTimers}
                recentForMeasure={recentForSelected}
                saving={savingMeasurement}
                onStartTimer={handleStartTimer}
                onStopTimer={handleStopTimer}
                onUpdateTimer={handleUpdateTimer}
                onCancelTimer={handleCancelTimer}
                onSaveTimer={handleSaveTimer}
                onSelectMeasure={(key) => setSelectedMeasureKey(key)}
                onOpenReport={(key) => handleOpenReport(key)}
              />
            </main>
          </div>
        ) : activeView === 'dashboard' ? (
          <main className="max-w-[1440px] mx-auto px-4 sm:px-6 py-8">
            <DashboardView
              studies={studies}
              records={records}
              activeBranch={branchName}
              activeStudyId={activeStudyId}
              activeInspector={inspectedBy}
              onCreateStudy={handleCreateStudy}
              onUpdateStudy={handleUpdateStudy}
              onDeleteStudy={handleDeleteStudy}
              onMarkStudyCompleted={handleMarkStudyCompleted}
              onContinueStudy={(study) => {
                if (study.id.startsWith('legacy__')) {
                  handleSelectBranch(study.branchName, null);
                } else {
                  handleSelectStudy(study.id);
                }
                setActiveView('timers');
              }}
              onOpenStudyReport={(studyId, targetBranch) => {
                setBranchName(targetBranch);
                setReportStudyId(studyId);
                setInitialReportKey('ALL');
                setActiveView('reports');
              }}
              onOpenReadOnlyReport={onOpenReadOnlyReport}
            />
          </main>
        ) : activeView === 'guide' ? (
          <main className="max-w-[1440px] mx-auto px-4 sm:px-6 py-8">
            <MeasurementGuide
              onLaunchMeasure={(key) => {
                setSelectedMeasureKey(key);
                setActiveView('timers');
              }}
              onOpenReport={(key) => handleOpenReport(key)}
            />
          </main>
        ) : (
          <main className="max-w-[1440px] mx-auto px-4 sm:px-6 py-8">
            <ReportsView
              key={`${initialReportKey}-${reportStudyId ?? 'all'}`}
              studies={studies}
              records={records}
              activeBranch={branchName}
              activeStudyId={reportStudyId}
              activeInspector={inspectedBy}
              initialSelected={initialReportKey}
              onGoToTimers={(key) => {
                if (key) setSelectedMeasureKey(key);
                setActiveView('timers');
              }}
              onMarkStudyCompleted={handleMarkStudyCompleted}
              onSaveStudySignatories={handleSaveStudySignatories}
              onOpenReadOnlyReport={onOpenReadOnlyReport}
            />
          </main>
        )}
      </div>

      {/* Subtle Toast Feedback */}
      {toastMessage && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-5 right-5 z-40 px-4 py-2.5 text-xs font-medium text-white bg-slate-900 rounded-lg shadow-lg border border-slate-800 print:hidden"
        >
          {toastMessage}
        </div>
      )}

      {/* Quiet Footer */}
      <footer className="border-t-2 border-black bg-white mt-auto print:hidden">
        <div className="max-w-[1440px] mx-auto px-4 sm:px-6 py-4 flex flex-col sm:flex-row items-center justify-between gap-2 text-xs font-bold text-black">
          <span>Speed Of Service Study - {branchName}</span>
          <span>JIANG NAN · Public Online Storage · Append-Only Timestamped Logs</span>
        </div>
      </footer>
    </div>
  );
}
