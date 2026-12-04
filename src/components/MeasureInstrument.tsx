import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowRight,
  Check,
  CheckSquare,
  FileBarChart2,
  Hand,
  Play,
  Plus,
  Save,
  Square,
  Trash2,
} from 'lucide-react';
import { FLOOR_TABLES, MEASURE_MAP } from '../data/measures';
import {
  formatDuration,
  formatLocalTime,
  type ActiveTimerInstance,
  type MeasureDefinition,
  type MeasureKey,
  type ServiceMeasurement,
  type ShiftLabel,
} from '../types/measurement';

interface MeasureInstrumentProps {
  measure: MeasureDefinition;
  nowMs: number;
  branchName: string;
  shiftLabel: ShiftLabel;
  activeTimers: ActiveTimerInstance[];
  recentForMeasure: ServiceMeasurement[];
  saving: boolean;
  onStartTimer: (
    measureKey: MeasureKey,
    initial?: Partial<
      Pick<
        ActiveTimerInstance,
        'tableLabel' | 'staffLabel' | 'secondaryStaffLabel' | 'ticketRef' | 'categoryLabel' | 'pax' | 'notes'
      >
    >
  ) => string;
  onStopTimer: (timerId: string) => void;
  onUpdateTimer: (
    timerId: string,
    updater: (t: ActiveTimerInstance) => ActiveTimerInstance
  ) => void;
  onCancelTimer: (timerId: string) => void;
  onSaveTimer: (
    timer: ActiveTimerInstance,
    options?: { chainToKey?: MeasureKey }
  ) => Promise<void>;
  onSelectMeasure: (key: MeasureKey) => void;
  onOpenReport: (key: MeasureKey) => void;
}

export const MeasureInstrument: React.FC<MeasureInstrumentProps> = ({
  measure,
  nowMs,
  shiftLabel,
  activeTimers,
  recentForMeasure,
  saving,
  onStartTimer,
  onStopTimer,
  onUpdateTimer,
  onCancelTimer,
  onSaveTimer,
  onSelectMeasure,
  onOpenReport,
}) => {
  const measureTimers = activeTimers.filter((t) => t.measureKey === measure.key);
  const singleTimer = measureTimers[0] ?? null;

  const [tableInput, setTableInput] = useState('');
  const [staffInput, setStaffInput] = useState('');
  const [secondaryStaffInput, setSecondaryStaffInput] = useState('');
  const [ticketInput, setTicketInput] = useState('');
  const [categoryInput, setCategoryInput] = useState(measure.categoryPresets[0] ?? '');
  const [paxInput, setPaxInput] = useState('1');
  const [notesInput, setNotesInput] = useState('');
  const [holdMode, setHoldMode] = useState(false);

  useEffect(() => {
    setCategoryInput(measure.categoryPresets[0] ?? '');
    setTableInput('');
    setStaffInput('');
    setSecondaryStaffInput('');
    setTicketInput('');
    setPaxInput('1');
    setNotesInput('');
  }, [measure.key]);

  const singleTimerRef = useRef(singleTimer);
  singleTimerRef.current = singleTimer;
  const savingRef = useRef(saving);
  savingRef.current = saving;
  const remarksInputRef = useRef<HTMLInputElement | null>(null);

  const singleIsStopped = Boolean(singleTimer && singleTimer.stoppedAtMs !== undefined);

  useEffect(() => {
    if (singleIsStopped) {
      remarksInputRef.current?.focus();
    }
  }, [singleIsStopped, singleTimer?.id]);

  useEffect(() => {
    if (measure.methodType !== 'reflex_tap') return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code !== 'Space' || e.repeat) return;
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      e.preventDefault();
      if (savingRef.current) return;
      if (!singleTimerRef.current) {
        onStartTimer('ATC_ACK', {
          tableLabel: 'Podium',
          categoryLabel: categoryInput || 'Main Podium',
          staffLabel: staffInput,
          pax: paxInput || '1',
          notes: notesInput,
        });
      } else if (!holdMode && singleTimerRef.current.stoppedAtMs === undefined) {
        onStopTimer(singleTimerRef.current.id);
      }
    };
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code !== 'Space' || !holdMode) return;
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (
        singleTimerRef.current &&
        singleTimerRef.current.stoppedAtMs === undefined &&
        !savingRef.current
      ) {
        e.preventDefault();
        onStopTimer(singleTimerRef.current.id);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
    };
  }, [measure.methodType, holdMode, categoryInput, staffInput, paxInput, notesInput, onStartTimer, onStopTimer]);

  const getTimerElapsedMs = (timer: ActiveTimerInstance): number => {
    if (timer.stoppedAtMs !== undefined) {
      return Math.max(100, timer.stoppedAtMs - timer.startedAtMs);
    }
    return Math.max(0, nowMs - timer.startedAtMs);
  };

  const saveSingleAndReset = (
    timer: ActiveTimerInstance,
    options?: { chainToKey?: MeasureKey }
  ) => {
    if (!timer.isValid && !timer.notes.trim()) {
      remarksInputRef.current?.focus();
      return;
    }
    setNotesInput('');
    void onSaveTimer(timer, options);
  };

  const cancelSingleAndReset = (timerId: string) => {
    setNotesInput('');
    onCancelTimer(timerId);
  };

  const renderSingleRemarksField = (
    placeholder = 'Add remarks for this measurement (required if marked Not Valid)...'
  ) => {
    const val = singleTimer ? singleTimer.notes : notesInput;
    const paxVal = singleTimer ? singleTimer.pax || '1' : paxInput;
    const isValidVal = singleTimer ? singleTimer.isValid : true;
    const awaitingSave = Boolean(singleTimer && singleTimer.stoppedAtMs !== undefined);
    const requiresRemarks = !isValidVal && !val.trim();

    return (
      <div
        className={`p-4 rounded-lg border-2 space-y-3 ${
          awaitingSave
            ? requiresRemarks
              ? 'bg-red-50 border-red-600'
              : 'bg-white border-black'
            : 'bg-white border-black/30'
        }`}
      >
        <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-end">
          <div className="sm:col-span-3">
            <label className="block text-xs font-bold text-black mb-1">
              PAX (Guest Count)
            </label>
            <input
              type="text"
              maxLength={20}
              placeholder="e.g. 2"
              value={paxVal}
              onChange={(e) => {
                setPaxInput(e.target.value);
                if (singleTimer) {
                  onUpdateTimer(singleTimer.id, (t) => ({ ...t, pax: e.target.value }));
                }
              }}
              className="w-full px-3 py-2 text-xs font-mono font-bold text-black bg-white border border-black rounded-md focus:outline-none focus:ring-2 focus:ring-red-600"
            />
          </div>

          <div className="sm:col-span-9">
            <label className="block text-xs font-bold text-black mb-1">
              VALIDITY CHECK (Put a check if valid, add remarks if invalid)
            </label>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => {
                  if (singleTimer) {
                    onUpdateTimer(singleTimer.id, (t) => ({ ...t, isValid: true }));
                  }
                }}
                className={`inline-flex items-center justify-center gap-2 px-3 py-2 text-xs font-bold rounded-md border transition-colors cursor-pointer ${
                  isValidVal
                    ? 'bg-black text-white border-black'
                    : 'bg-white text-black border-black hover:bg-black/5'
                }`}
              >
                <Check className="w-3.5 h-3.5" aria-hidden="true" />
                Valid Submission (✓)
              </button>
              <button
                type="button"
                onClick={() => {
                  if (singleTimer) {
                    onUpdateTimer(singleTimer.id, (t) => ({ ...t, isValid: false }));
                  }
                  remarksInputRef.current?.focus();
                }}
                className={`inline-flex items-center justify-center gap-2 px-3 py-2 text-xs font-bold rounded-md border transition-colors cursor-pointer ${
                  !isValidVal
                    ? 'bg-red-600 text-white border-red-600'
                    : 'bg-white text-black border-black hover:bg-red-50'
                }`}
              >
                Not Valid — Remarks Required
              </button>
            </div>
          </div>
        </div>

        <div>
          <div className="flex items-center justify-between mb-1">
            <label className="block text-xs font-bold text-black">
              {!isValidVal
                ? 'REMARKS (REQUIRED FOR INVALID SUBMISSION) *'
                : awaitingSave
                  ? 'REMARKS BEFORE SAVING (Timer Stopped)'
                  : 'REMARKS'}
            </label>
            {requiresRemarks && (
              <span className="text-xs font-bold text-red-600">
                * Please explain why this measurement is not valid
              </span>
            )}
          </div>
          <input
            ref={remarksInputRef}
            type="text"
            maxLength={300}
            placeholder={!isValidVal ? 'Required: Enter reason why submission is invalid...' : placeholder}
            value={val}
            onChange={(e) => {
              setNotesInput(e.target.value);
              if (singleTimer) {
                onUpdateTimer(singleTimer.id, (t) => ({ ...t, notes: e.target.value }));
              }
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && awaitingSave && singleTimer && !saving) {
                e.preventDefault();
                saveSingleAndReset(singleTimer);
              }
            }}
            className={`w-full px-3 py-2 text-xs text-black bg-white border rounded-md focus:outline-none focus:ring-2 ${
              requiresRemarks
                ? 'border-red-600 focus:ring-red-600'
                : 'border-black focus:ring-red-600'
            }`}
          />
        </div>
      </div>
    );
  };

  const renderMultiTimerAuditRow = (t: ActiveTimerInstance, isStopped: boolean) => {
    const requiresRemarks = !t.isValid && !t.notes.trim();
    return (
      <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 pt-2 border-t border-black/20 items-center">
        <div className="sm:col-span-2 flex items-center gap-1.5">
          <span className="text-[11px] font-bold text-black">PAX:</span>
          <input
            type="text"
            maxLength={10}
            value={t.pax || '1'}
            onChange={(e) =>
              onUpdateTimer(t.id, (prev) => ({ ...prev, pax: e.target.value }))
            }
            className="w-14 px-2 py-1 text-xs font-mono font-bold text-black bg-white border border-black rounded"
          />
        </div>
        <div className="sm:col-span-4 flex items-center gap-1.5">
          <button
            type="button"
            onClick={() =>
              onUpdateTimer(t.id, (prev) => ({ ...prev, isValid: true }))
            }
            className={`flex-1 inline-flex items-center justify-center gap-1 px-2.5 py-1 text-xs font-bold rounded border cursor-pointer ${
              t.isValid
                ? 'bg-black text-white border-black'
                : 'bg-white text-black border-black'
            }`}
          >
            <Check className="w-3 h-3" />
            Valid (✓)
          </button>
          <button
            type="button"
            onClick={() =>
              onUpdateTimer(t.id, (prev) => ({ ...prev, isValid: false }))
            }
            className={`flex-1 inline-flex items-center justify-center gap-1 px-2.5 py-1 text-xs font-bold rounded border cursor-pointer ${
              !t.isValid
                ? 'bg-red-600 text-white border-red-600'
                : 'bg-white text-black border-black'
            }`}
          >
            Not Valid
          </button>
        </div>
        <div className="sm:col-span-6">
          <input
            type="text"
            maxLength={300}
            placeholder={
              !t.isValid
                ? 'REQUIRED: Enter reason why measurement is not valid...'
                : isStopped
                  ? 'Enter remarks before saving, then click Save Online...'
                  : 'Remarks (optional)...'
            }
            value={t.notes}
            onChange={(e) =>
              onUpdateTimer(t.id, (prev) => ({ ...prev, notes: e.target.value }))
            }
            onKeyDown={(e) => {
              if (e.key === 'Enter' && isStopped && !saving && (t.isValid || t.notes.trim())) {
                e.preventDefault();
                void onSaveTimer(t);
              }
            }}
            className={`w-full px-3 py-1.5 text-xs text-black bg-white rounded border focus:outline-none ${
              requiresRemarks ? 'border-red-600 ring-1 ring-red-600' : 'border-black'
            }`}
          />
        </div>
      </div>
    );
  };

  const nextMeasure = measure.nextChainKey ? MEASURE_MAP[measure.nextChainKey] : null;

  const renderElapsedHeader = (timer: ActiveTimerInstance | null) => {
    const isStopped = Boolean(timer && timer.stoppedAtMs !== undefined);
    const elapsed = timer ? getTimerElapsedMs(timer) : 0;

    return (
      <div className="flex flex-wrap items-baseline justify-between gap-4 pb-2 border-b border-slate-100">
        <div className="font-mono text-5xl sm:text-6xl font-bold tracking-tight tabular-nums text-slate-900">
          {formatDuration(elapsed)}
        </div>
        <div className="text-right space-y-0.5">
          <div
            className={`text-sm font-semibold ${
              isStopped
                ? 'text-amber-700'
                : timer
                  ? 'text-red-700'
                  : 'text-slate-400'
            }`}
          >
            {isStopped
              ? 'Stopped · Add Remarks & Save'
              : timer
                ? 'Timing Live'
                : 'Ready to Start'}
          </div>
          <div className="text-xs font-mono tabular-nums text-slate-500">
            {isStopped && timer?.stoppedAtIso
              ? `${formatLocalTime(timer.startedAtIso)} → ${formatLocalTime(timer.stoppedAtIso)}`
              : timer
                ? `Started ${formatLocalTime(timer.startedAtIso)}`
                : 'Exact UTC timestamps recorded'}
          </div>
        </div>
      </div>
    );
  };

  // --- 1. REFLEX TAP (ATC_ACK) ---
  const renderReflexTap = () => {
    const isRunning = Boolean(singleTimer && singleTimer.stoppedAtMs === undefined);
    const isStopped = Boolean(singleTimer && singleTimer.stoppedAtMs !== undefined);

    return (
      <div className="space-y-6">
        {renderElapsedHeader(singleTimer)}

        {!isStopped ? (
          <>
            <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
              <div className="flex items-center p-1 bg-slate-100 rounded-lg">
                <button
                  type="button"
                  onClick={() => setHoldMode(false)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                    !holdMode
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Tap to Start / Tap to Stop
                </button>
                <button
                  type="button"
                  onClick={() => setHoldMode(true)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                    holdMode
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Press & Hold Reflex
                </button>
              </div>
              <span className="text-xs text-slate-500">
                Keyboard shortcut: <span className="font-mono text-slate-700">Spacebar</span>
              </span>
            </div>

            <button
              type="button"
              disabled={saving}
              onPointerDown={() => {
                if (holdMode && !isRunning) {
                  onStartTimer('ATC_ACK', {
                    tableLabel: 'Podium',
                    categoryLabel: categoryInput || 'Main Podium',
                    staffLabel: staffInput,
                    notes: notesInput,
                  });
                }
              }}
              onPointerUp={() => {
                if (holdMode && singleTimer && singleTimer.stoppedAtMs === undefined) {
                  onStopTimer(singleTimer.id);
                }
              }}
              onClick={() => {
                if (holdMode) return;
                if (!singleTimer) {
                  onStartTimer('ATC_ACK', {
                    tableLabel: 'Podium',
                    categoryLabel: categoryInput || 'Main Podium',
                    staffLabel: staffInput,
                    notes: notesInput,
                  });
                } else if (singleTimer.stoppedAtMs === undefined) {
                  onStopTimer(singleTimer.id);
                }
              }}
              className={`w-full py-10 px-6 rounded-xl border text-center transition-colors cursor-pointer select-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-600 ${
                isRunning
                  ? 'bg-red-600 border-red-700 text-white hover:bg-red-700'
                  : 'bg-slate-900 border-slate-900 text-white hover:bg-slate-800'
              }`}
            >
              <div className="flex flex-col items-center gap-2">
                <span className="text-lg font-bold tracking-tight">
                  {isRunning
                    ? holdMode
                      ? 'Release When Receptionist Greets Guest'
                      : 'Receptionist Greeted Guest — Stop Timer'
                    : holdMode
                      ? 'Press & Hold When Guest Steps Near Podium'
                      : 'Guest Stepped Near Podium — Start Timer'}
                </span>
                <span className="text-xs opacity-80">
                  {isRunning
                    ? 'Freezes exact stop time so you can enter remarks before saving'
                    : 'Zero pre-form delay · Sub-second accuracy'}
                </span>
              </div>
            </button>
          </>
        ) : null}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-slate-200">
          <div>
            <label className="block text-xs text-slate-500 mb-1">Entrance Zone</label>
            <select
              value={singleTimer ? singleTimer.categoryLabel : categoryInput}
              onChange={(e) => {
                setCategoryInput(e.target.value);
                if (singleTimer) {
                  onUpdateTimer(singleTimer.id, (t) => ({ ...t, categoryLabel: e.target.value }));
                }
              }}
              className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg"
            >
              {measure.categoryPresets.map((p) => (
                <option key={p} value={p}>
                  {p}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs text-slate-500 mb-1">Receptionist (Optional)</label>
            <input
              type="text"
              maxLength={80}
              placeholder="e.g. Host Ana"
              value={singleTimer ? singleTimer.staffLabel : staffInput}
              onChange={(e) => {
                setStaffInput(e.target.value);
                if (singleTimer) {
                  onUpdateTimer(singleTimer.id, (t) => ({ ...t, staffLabel: e.target.value }));
                }
              }}
              className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg"
            />
          </div>
        </div>

        {renderSingleRemarksField('Add remarks for this greeting (e.g. peak queue at podium, host busy)...')}

        {singleTimer && (
          <div className="flex flex-wrap items-center gap-3 pt-2 border-t border-slate-200">
            {isStopped ? (
              <>
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => saveSingleAndReset(singleTimer)}
                  className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
                >
                  <Save className="w-4 h-4" aria-hidden="true" />
                  Save Online
                </button>
                {nextMeasure && (
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() =>
                      saveSingleAndReset(singleTimer, { chainToKey: nextMeasure.key })
                    }
                    className="inline-flex items-center gap-1.5 px-4 py-2.5 text-xs font-medium text-slate-900 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
                  >
                    Save & Start Attending
                    <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                )}
              </>
            ) : null}
            <button
              type="button"
              onClick={() => cancelSingleAndReset(singleTimer.id)}
              className="ml-auto px-3 py-2 text-xs text-slate-500 hover:text-red-700 cursor-pointer"
              title="Discard timer"
            >
              Discard
            </button>
          </div>
        )}
      </div>
    );
  };

  // --- 2. TWO-GATE HANDOFF (ATC_ATT) ---
  const renderHandoffChecklist = () => {
    const gates = measure.checkpointLabels ?? ['Server Endorsed', 'Bill-Out Form Handed'];
    const isStopped = Boolean(singleTimer && singleTimer.stoppedAtMs !== undefined);
    const allChecked =
      singleTimer !== null && gates.every((g) => Boolean(singleTimer.checkedGates[g]));

    const toggleGate = (gate: string) => {
      if (!singleTimer || singleTimer.stoppedAtMs !== undefined) return;
      const elapsed = Math.max(0, nowMs - singleTimer.startedAtMs);
      onUpdateTimer(singleTimer.id, (t) => {
        const nextChecked = !t.checkedGates[gate];
        const filtered = t.checkpoints.filter((c) => c.label !== gate);
        return {
          ...t,
          checkedGates: { ...t.checkedGates, [gate]: nextChecked },
          checkpoints: nextChecked ? [...filtered, { label: gate, elapsedMs: elapsed }] : filtered,
        };
      });
    };

    return (
      <div className="space-y-6">
        {renderElapsedHeader(singleTimer)}

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div>
            <label className="block text-xs text-slate-500 mb-1">Table Assigned</label>
            <input
              type="text"
              maxLength={40}
              placeholder="e.g. T4"
              value={singleTimer ? singleTimer.tableLabel : tableInput}
              onChange={(e) => {
                setTableInput(e.target.value);
                if (singleTimer) {
                  onUpdateTimer(singleTimer.id, (t) => ({ ...t, tableLabel: e.target.value }));
                }
              }}
              className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg"
            />
          </div>
          <div>
            <label className="block text-xs text-slate-500 mb-1">Party Size</label>
            <select
              value={singleTimer ? singleTimer.categoryLabel : categoryInput}
              onChange={(e) => {
                setCategoryInput(e.target.value);
                if (singleTimer) {
                  onUpdateTimer(singleTimer.id, (t) => ({ ...t, categoryLabel: e.target.value }));
                }
              }}
              className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg"
            >
              {measure.categoryPresets.map((p) => (
                <option key={p} value={p}>
                  {p}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs text-slate-500 mb-1">Host / Server</label>
            <input
              type="text"
              maxLength={80}
              placeholder="e.g. Host Ana → Marco"
              value={singleTimer ? singleTimer.staffLabel : staffInput}
              onChange={(e) => {
                setStaffInput(e.target.value);
                if (singleTimer) {
                  onUpdateTimer(singleTimer.id, (t) => ({ ...t, staffLabel: e.target.value }));
                }
              }}
              className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg"
            />
          </div>
        </div>

        <div className="space-y-2">
          <p className="text-xs font-medium text-slate-700">
            Stop-Condition Verification Gates (Tap as each finishes)
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {gates.map((gate) => {
              const checked = Boolean(singleTimer?.checkedGates[gate]);
              const cp = singleTimer?.checkpoints.find((c) => c.label === gate);
              return (
                  <button
                    key={gate}
                    type="button"
                    disabled={!singleTimer || isStopped}
                    onClick={() => toggleGate(gate)}
                    className={`flex items-center justify-between gap-3 px-4 py-3.5 rounded-lg border text-left transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${
                      checked
                        ? 'bg-emerald-50 border-emerald-300 text-emerald-900'
                        : 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100'
                    }`}
                  >
                    <span className="flex items-center gap-2.5 text-sm font-medium">
                      <CheckSquare
                        className={`w-4 h-4 ${checked ? 'text-emerald-600' : 'text-slate-400'}`}
                        aria-hidden="true"
                      />
                      {gate}
                    </span>
                    <span className="font-mono text-xs tabular-nums text-slate-500">
                      {cp ? formatDuration(cp.elapsedMs) : 'Pending'}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {renderSingleRemarksField('Add remarks for attending & endorsement (e.g. requested booth, waiting for table setup)...')}

          <div className="flex flex-wrap items-center gap-3 pt-2 border-t border-slate-200">
            {!singleTimer ? (
              <button
                type="button"
                onClick={() =>
                  onStartTimer('ATC_ATT', {
                    tableLabel: tableInput,
                    staffLabel: staffInput,
                    categoryLabel: categoryInput,
                    notes: notesInput,
                  })
                }
                className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800 transition-colors cursor-pointer"
              >
                <Play className="w-4 h-4" aria-hidden="true" />
                Start When Receptionist Greets
              </button>
            ) : !isStopped ? (
              <>
                <button
                  type="button"
                  onClick={() => onStopTimer(singleTimer.id)}
                  className={`inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold text-white rounded-lg transition-colors cursor-pointer ${
                    allChecked
                      ? 'bg-slate-900 hover:bg-slate-800'
                      : 'bg-red-600 hover:bg-red-700'
                  }`}
                >
                  <Square className="w-4 h-4" aria-hidden="true" />
                  {allChecked ? 'Both Gates Verified — Stop Timer' : 'Stop Timer'}
                </button>
                <button
                  type="button"
                  onClick={() => cancelSingleAndReset(singleTimer.id)}
                  className="ml-auto px-3 py-2 text-xs text-slate-500 hover:text-red-700 cursor-pointer"
                >
                  Discard
                </button>
              </>
            ) : (
              <>
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => saveSingleAndReset(singleTimer)}
                  className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
                >
                  <Save className="w-4 h-4" aria-hidden="true" />
                  Save Online
                </button>
                {nextMeasure && (
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() =>
                      saveSingleAndReset(singleTimer, { chainToKey: nextMeasure.key })
                    }
                    className="inline-flex items-center gap-1.5 px-4 py-2.5 text-xs font-medium text-slate-900 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
                  >
                    Save & Start {nextMeasure.code}
                    <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => cancelSingleAndReset(singleTimer.id)}
                  className="ml-auto px-3 py-2 text-xs text-slate-500 hover:text-red-700 cursor-pointer"
                >
                  Discard
                </button>
              </>
            )}
          </div>
        </div>
      );
    };

  // --- 3. STAFF BATON RELAY (SET) ---
  const renderStaffRelay = () => {
    const isStopped = Boolean(singleTimer && singleTimer.stoppedAtMs !== undefined);

    return (
      <div className="space-y-6">
        {renderElapsedHeader(singleTimer)}

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-end">
          <div>
            <label className="block text-xs text-slate-500 mb-1">1. Host / First Staff</label>
            <input
              type="text"
              maxLength={35}
              placeholder="e.g. Host Carla"
              value={singleTimer ? singleTimer.staffLabel : staffInput}
              onChange={(e) => {
                setStaffInput(e.target.value);
                if (singleTimer) {
                  onUpdateTimer(singleTimer.id, (t) => ({ ...t, staffLabel: e.target.value }));
                }
              }}
              className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg"
            />
          </div>
          <div>
            <label className="block text-xs text-slate-500 mb-1">2. Assigned Server</label>
            <input
              type="text"
              maxLength={35}
              placeholder="e.g. Server Marco"
              value={singleTimer ? singleTimer.secondaryStaffLabel ?? '' : secondaryStaffInput}
              onChange={(e) => {
                setSecondaryStaffInput(e.target.value);
                if (singleTimer) {
                  onUpdateTimer(singleTimer.id, (t) => ({
                    ...t,
                    secondaryStaffLabel: e.target.value,
                  }));
                }
              }}
              className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg"
            />
          </div>
          <div>
            <label className="block text-xs text-slate-500 mb-1">Table & Floor Section</label>
            <div className="flex gap-2">
              <input
                type="text"
                maxLength={20}
                placeholder="Table"
                value={singleTimer ? singleTimer.tableLabel : tableInput}
                onChange={(e) => {
                  setTableInput(e.target.value);
                  if (singleTimer) {
                    onUpdateTimer(singleTimer.id, (t) => ({ ...t, tableLabel: e.target.value }));
                  }
                }}
                className="w-24 px-2.5 py-2 text-xs bg-white border border-slate-300 rounded-lg"
              />
              <select
                value={singleTimer ? singleTimer.categoryLabel : categoryInput}
                onChange={(e) => {
                  setCategoryInput(e.target.value);
                  if (singleTimer) {
                    onUpdateTimer(singleTimer.id, (t) => ({ ...t, categoryLabel: e.target.value }));
                  }
                }}
                className="flex-1 px-2.5 py-2 text-xs bg-white border border-slate-300 rounded-lg"
              >
                {measure.categoryPresets.map((p) => (
                  <option key={p} value={p}>
                    {p}
                  </option>
                ))}
              </select>
            </div>
          </div>
        </div>

        {renderSingleRemarksField('Add remarks for server endorsement (e.g. server occupied at another table)...')}

        <div className="flex flex-wrap items-center gap-3 pt-2 border-t border-slate-200">
          {!singleTimer ? (
            <button
              type="button"
              onClick={() =>
                onStartTimer('SET', {
                  tableLabel: tableInput,
                  staffLabel: staffInput,
                  secondaryStaffLabel: secondaryStaffInput,
                  categoryLabel: categoryInput,
                  notes: notesInput,
                })
              }
              className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800 transition-colors cursor-pointer"
            >
              <Play className="w-4 h-4" aria-hidden="true" />
              Start Baton Relay (Guest Greeted)
            </button>
          ) : !isStopped ? (
            <>
              <button
                type="button"
                onClick={() => onStopTimer(singleTimer.id)}
                className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-red-600 rounded-lg hover:bg-red-700 transition-colors cursor-pointer"
              >
                <Square className="w-4 h-4" aria-hidden="true" />
                Assigned Server Took Over — Stop Timer
              </button>
              <button
                type="button"
                onClick={() => cancelSingleAndReset(singleTimer.id)}
                className="ml-auto px-3 py-2 text-xs text-slate-500 hover:text-red-700 cursor-pointer"
              >
                Discard
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                disabled={saving}
                onClick={() => saveSingleAndReset(singleTimer)}
                className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
              >
                <Save className="w-4 h-4" aria-hidden="true" />
                Save Online
              </button>
              {nextMeasure && (
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => saveSingleAndReset(singleTimer, { chainToKey: nextMeasure.key })}
                  className="inline-flex items-center gap-1.5 px-4 py-2.5 text-xs font-medium text-slate-900 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
                >
                  Save & Start IST
                  <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
              )}
              <button
                type="button"
                onClick={() => cancelSingleAndReset(singleTimer.id)}
                className="ml-auto px-3 py-2 text-xs text-slate-500 hover:text-red-700 cursor-pointer"
              >
                Discard
              </button>
            </>
          )}
        </div>
      </div>
    );
  };

  // --- 4. 3-TOUCHPOINT MILESTONE LAPS (IST) ---
  const renderMilestoneLaps = () => {
    const items = measure.checkpointLabels ?? ['Welcome Greeting', 'Menu Presented', 'Water Served'];
    const isStopped = Boolean(singleTimer && singleTimer.stoppedAtMs !== undefined);
    const completedCount = singleTimer
      ? items.filter((item) => Boolean(singleTimer.checkedGates[item])).length
      : 0;

    const handleStampMilestone = (label: string) => {
      if (!singleTimer || singleTimer.stoppedAtMs !== undefined) return;
      const elapsed = Math.max(0, nowMs - singleTimer.startedAtMs);
      if (singleTimer.checkedGates[label]) return;

      const updatedTimer: ActiveTimerInstance = {
        ...singleTimer,
        checkedGates: { ...singleTimer.checkedGates, [label]: true },
        checkpoints: [...singleTimer.checkpoints, { label, elapsedMs: elapsed }],
      };
      onUpdateTimer(singleTimer.id, () => updatedTimer);
    };

    return (
      <div className="space-y-6">
        {renderElapsedHeader(singleTimer)}

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div>
            <label className="block text-xs text-slate-500 mb-1">Table Number</label>
            <input
              type="text"
              maxLength={40}
              placeholder="e.g. T7"
              value={singleTimer ? singleTimer.tableLabel : tableInput}
              onChange={(e) => {
                setTableInput(e.target.value);
                if (singleTimer) {
                  onUpdateTimer(singleTimer.id, (t) => ({ ...t, tableLabel: e.target.value }));
                }
              }}
              className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg"
            />
          </div>
          <div>
            <label className="block text-xs text-slate-500 mb-1">Assigned Server</label>
            <input
              type="text"
              maxLength={80}
              placeholder="e.g. Server Lea"
              value={singleTimer ? singleTimer.staffLabel : staffInput}
              onChange={(e) => {
                setStaffInput(e.target.value);
                if (singleTimer) {
                  onUpdateTimer(singleTimer.id, (t) => ({ ...t, staffLabel: e.target.value }));
                }
              }}
              className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg"
            />
          </div>
          <div>
            <label className="block text-xs text-slate-500 mb-1">Seating Type</label>
            <select
              value={singleTimer ? singleTimer.categoryLabel : categoryInput}
              onChange={(e) => {
                setCategoryInput(e.target.value);
                if (singleTimer) {
                  onUpdateTimer(singleTimer.id, (t) => ({ ...t, categoryLabel: e.target.value }));
                }
              }}
              className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg"
            >
              {measure.categoryPresets.map((p) => (
                <option key={p} value={p}>
                  {p}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <p className="text-xs font-medium text-slate-700">
              Tap Each Initial Service Deliverable as It Reaches the Table
            </p>
            <span className="text-xs font-mono tabular-nums text-slate-500">
              {completedCount} / {items.length} stamped
            </span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            {items.map((label, idx) => {
              const cp = singleTimer?.checkpoints.find((c) => c.label === label);
              const done = Boolean(cp);
              return (
                <button
                  key={label}
                  type="button"
                  disabled={!singleTimer || isStopped || done}
                  onClick={() => handleStampMilestone(label)}
                  className={`p-4 rounded-lg border text-left transition-colors cursor-pointer disabled:cursor-not-allowed ${
                    done
                      ? 'bg-emerald-50 border-emerald-300 text-emerald-900'
                      : singleTimer && !isStopped
                        ? 'bg-white border-slate-300 hover:border-slate-900 text-slate-900'
                        : 'bg-slate-50 border-slate-200 text-slate-400'
                  }`}
                >
                  <div className="flex items-center justify-between text-xs mb-1">
                    <span className="font-mono text-slate-400">0{idx + 1}</span>
                    <span className="font-mono tabular-nums font-semibold">
                      {cp ? formatDuration(cp.elapsedMs) : 'Tap to Stamp'}
                    </span>
                  </div>
                  <div className="text-sm font-semibold">{label}</div>
                </button>
              );
            })}
          </div>
        </div>

        {renderSingleRemarksField('Add remarks for initial service (e.g. extra water glass requested, high chair brought)...')}

        <div className="flex flex-wrap items-center gap-3 pt-2 border-t border-slate-200">
          {!singleTimer ? (
            <button
              type="button"
              onClick={() =>
                onStartTimer('IST', {
                  tableLabel: tableInput,
                  staffLabel: staffInput,
                  categoryLabel: categoryInput,
                  notes: notesInput,
                })
              }
              className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800 transition-colors cursor-pointer"
            >
              <Play className="w-4 h-4" aria-hidden="true" />
              Start When Guest Is Seated
            </button>
          ) : !isStopped ? (
            <>
              <button
                type="button"
                onClick={() => onStopTimer(singleTimer.id)}
                className={`inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold text-white rounded-lg transition-colors cursor-pointer ${
                  completedCount === items.length
                    ? 'bg-slate-900 hover:bg-slate-800'
                    : 'bg-red-600 hover:bg-red-700'
                }`}
              >
                <Square className="w-4 h-4" aria-hidden="true" />
                {completedCount === items.length
                  ? 'All 3 Delivered — Stop Timer'
                  : 'Stop Timer'}
              </button>
              <button
                type="button"
                onClick={() => cancelSingleAndReset(singleTimer.id)}
                className="ml-auto px-3 py-2 text-xs text-slate-500 hover:text-red-700 cursor-pointer"
              >
                Discard
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                disabled={saving}
                onClick={() => saveSingleAndReset(singleTimer)}
                className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
              >
                <Save className="w-4 h-4" aria-hidden="true" />
                Save Online
              </button>
              {nextMeasure && (
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => saveSingleAndReset(singleTimer, { chainToKey: nextMeasure.key })}
                  className="inline-flex items-center gap-1.5 px-4 py-2.5 text-xs font-medium text-slate-900 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
                >
                  Save & Start OPT
                  <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
              )}
              <button
                type="button"
                onClick={() => cancelSingleAndReset(singleTimer.id)}
                className="ml-auto px-3 py-2 text-xs text-slate-500 hover:text-red-700 cursor-pointer"
              >
                Discard
              </button>
            </>
          )}
        </div>
      </div>
    );
  };

  // --- 5. POS SPLIT TIMER (OPT) & 9. BILL CHECKPOINT TIMER (CBT) ---
  const renderTwoStageSplit = (
    midLabel: string,
    startBtnLabel: string,
    stopBtnLabel: string,
    showTicketField: boolean
  ) => {
    const isStopped = Boolean(singleTimer && singleTimer.stoppedAtMs !== undefined);
    const midCheckpoint = singleTimer?.checkpoints.find((c) => c.label === midLabel);
    const elapsed = singleTimer ? getTimerElapsedMs(singleTimer) : 0;
    const leg1Ms = midCheckpoint ? midCheckpoint.elapsedMs : elapsed;
    const leg2Ms = midCheckpoint ? Math.max(0, elapsed - midCheckpoint.elapsedMs) : 0;

    return (
      <div className="space-y-6">
        {renderElapsedHeader(singleTimer)}

        <div className="grid grid-cols-1 sm:grid-cols-2 bg-slate-50 border border-slate-200 rounded-lg divide-y sm:divide-y-0 sm:divide-x divide-slate-200">
          <div className="p-4 flex items-center justify-between">
            <div>
              <p className="text-xs text-slate-500">Segment 1 · Floor Lag</p>
              <p className="text-xs font-medium text-slate-700 mt-0.5">Start → {midLabel}</p>
            </div>
            <span className="font-mono text-lg font-semibold tabular-nums text-slate-900">
              {singleTimer ? formatDuration(leg1Ms) : '00:00.0'}
            </span>
          </div>
          <div className="p-4 flex items-center justify-between">
            <div>
              <p className="text-xs text-slate-500">Segment 2 · Terminal / Delivery</p>
              <p className="text-xs font-medium text-slate-700 mt-0.5">{midLabel} → Stop</p>
            </div>
            <span className="font-mono text-lg font-semibold tabular-nums text-slate-900">
              {midCheckpoint ? formatDuration(leg2Ms) : 'Waiting split'}
            </span>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
          <div>
            <label className="block text-xs text-slate-500 mb-1">Table #</label>
            <input
              type="text"
              maxLength={40}
              placeholder="e.g. T5"
              value={singleTimer ? singleTimer.tableLabel : tableInput}
              onChange={(e) => {
                setTableInput(e.target.value);
                if (singleTimer) {
                  onUpdateTimer(singleTimer.id, (t) => ({ ...t, tableLabel: e.target.value }));
                }
              }}
              className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg"
            />
          </div>
          {showTicketField && (
            <div>
              <label className="block text-xs text-slate-500 mb-1">Ticket / Order #</label>
              <input
                type="text"
                maxLength={40}
                placeholder="e.g. TKT-104"
                value={singleTimer ? singleTimer.ticketRef : ticketInput}
                onChange={(e) => {
                  setTicketInput(e.target.value);
                  if (singleTimer) {
                    onUpdateTimer(singleTimer.id, (t) => ({ ...t, ticketRef: e.target.value }));
                  }
                }}
                className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg font-mono"
              />
            </div>
          )}
          <div>
            <label className="block text-xs text-slate-500 mb-1">Server / Cashier</label>
            <input
              type="text"
              maxLength={80}
              placeholder="Staff name"
              value={singleTimer ? singleTimer.staffLabel : staffInput}
              onChange={(e) => {
                setStaffInput(e.target.value);
                if (singleTimer) {
                  onUpdateTimer(singleTimer.id, (t) => ({ ...t, staffLabel: e.target.value }));
                }
              }}
              className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg"
            />
          </div>
          <div className={showTicketField ? '' : 'sm:col-span-2'}>
            <label className="block text-xs text-slate-500 mb-1">
              {measure.categoryLabelPrompt}
            </label>
            <select
              value={singleTimer ? singleTimer.categoryLabel : categoryInput}
              onChange={(e) => {
                setCategoryInput(e.target.value);
                if (singleTimer) {
                  onUpdateTimer(singleTimer.id, (t) => ({ ...t, categoryLabel: e.target.value }));
                }
              }}
              className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg"
            >
              {measure.categoryPresets.map((p) => (
                <option key={p} value={p}>
                  {p}
                </option>
              ))}
            </select>
          </div>
        </div>

        {renderSingleRemarksField(
          showTicketField
            ? 'Add remarks for order punching (e.g. POS queue, special allergen modifiers)...'
            : 'Add remarks for bill-out (e.g. senior discount verification, split check, card terminal)...'
        )}

        <div className="flex flex-wrap items-center gap-3 pt-2 border-t border-slate-200">
          {!singleTimer ? (
            <button
              type="button"
              onClick={() =>
                onStartTimer(measure.key, {
                  tableLabel: tableInput,
                  staffLabel: staffInput,
                  ticketRef: ticketInput,
                  categoryLabel: categoryInput,
                  notes: notesInput,
                })
              }
              className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800 transition-colors cursor-pointer"
            >
              <Play className="w-4 h-4" aria-hidden="true" />
              {startBtnLabel}
            </button>
          ) : !isStopped ? (
            <>
              {!midCheckpoint && (
                <button
                  type="button"
                  onClick={() => {
                    const splitElapsed = Math.max(0, nowMs - singleTimer.startedAtMs);
                    onUpdateTimer(singleTimer.id, (t) => ({
                      ...t,
                      checkpoints: [...t.checkpoints, { label: midLabel, elapsedMs: splitElapsed }],
                    }));
                  }}
                  className="inline-flex items-center gap-2 px-4 py-2.5 text-xs font-semibold text-slate-900 bg-amber-100 hover:bg-amber-200 border border-amber-300 rounded-lg transition-colors cursor-pointer"
                >
                  Stamp Split: {midLabel}
                </button>
              )}

              <button
                type="button"
                onClick={() => onStopTimer(singleTimer.id)}
                className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-red-600 rounded-lg hover:bg-red-700 transition-colors cursor-pointer"
              >
                <Square className="w-4 h-4" aria-hidden="true" />
                {stopBtnLabel}
              </button>

              <button
                type="button"
                onClick={() => cancelSingleAndReset(singleTimer.id)}
                className="ml-auto px-3 py-2 text-xs text-slate-500 hover:text-red-700 cursor-pointer"
              >
                Discard
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                disabled={saving}
                onClick={() => saveSingleAndReset(singleTimer)}
                className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
              >
                <Save className="w-4 h-4" aria-hidden="true" />
                Save Online
              </button>

              {nextMeasure && (
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => saveSingleAndReset(singleTimer, { chainToKey: nextMeasure.key })}
                  className="inline-flex items-center gap-1.5 px-4 py-2.5 text-xs font-medium text-slate-900 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
                >
                  Save & Start {nextMeasure.code}
                  <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
              )}

              <button
                type="button"
                onClick={() => cancelSingleAndReset(singleTimer.id)}
                className="ml-auto px-3 py-2 text-xs text-slate-500 hover:text-red-700 cursor-pointer"
              >
                Discard
              </button>
            </>
          )}
        </div>
      </div>
    );
  };

  // --- 6. MULTI-TICKET KITCHEN QUEUE (OPR) & 7. RUNNER DISPATCH (FST) ---
  const renderMultiQueueBoard = (mode: 'kitchen' | 'runner') => {
    const sorted = [...measureTimers].sort((a, b) => a.startedAtMs - b.startedAtMs);

    const handleAddItem = (e: React.FormEvent) => {
      e.preventDefault();
      const autoTicket =
        ticketInput.trim() ||
        `${mode === 'kitchen' ? 'TKT' : 'RUN'}-${String(Math.floor(100 + Math.random() * 900))}`;
      onStartTimer(measure.key, {
        ticketRef: autoTicket,
        tableLabel: tableInput.trim() || 'T1',
        staffLabel: staffInput.trim(),
        categoryLabel: categoryInput,
        notes: notesInput.trim(),
      });
      setTicketInput('');
      setTableInput('');
      setNotesInput('');
    };

    return (
      <div className="space-y-6">
        <form onSubmit={handleAddItem} className="space-y-3 pb-5 border-b border-slate-200">
          <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-end">
            <div className="sm:col-span-3">
              <label className="block text-xs text-slate-500 mb-1">
                {mode === 'kitchen' ? 'Kitchen Ticket #' : 'Order / Ticket #'}
              </label>
              <input
                type="text"
                maxLength={40}
                placeholder="Auto or TKT-204"
                value={ticketInput}
                onChange={(e) => setTicketInput(e.target.value)}
                className="w-full px-3 py-2 text-xs font-mono bg-white border border-slate-300 rounded-lg"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs text-slate-500 mb-1">Table #</label>
              <input
                type="text"
                maxLength={40}
                placeholder="e.g. T8"
                value={tableInput}
                onChange={(e) => setTableInput(e.target.value)}
                className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs text-slate-500 mb-1">
                {mode === 'kitchen' ? 'Chef / Station' : 'Food Runner'}
              </label>
              <input
                type="text"
                maxLength={80}
                placeholder={mode === 'kitchen' ? 'Hot Line' : 'Runner name'}
                value={staffInput}
                onChange={(e) => setStaffInput(e.target.value)}
                className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg"
              />
            </div>
            <div className="sm:col-span-3">
              <label className="block text-xs text-slate-500 mb-1">
                {measure.categoryLabelPrompt}
              </label>
              <select
                value={categoryInput}
                onChange={(e) => setCategoryInput(e.target.value)}
                className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg"
              >
                {measure.categoryPresets.map((p) => (
                  <option key={p} value={p}>
                    {p}
                  </option>
                ))}
              </select>
            </div>
            <div className="sm:col-span-2">
              <button
                type="submit"
                className="w-full inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                {mode === 'kitchen' ? 'Fire Ticket' : 'Dispatch'}
              </button>
            </div>
          </div>

          <div>
            <label className="block text-xs text-slate-500 mb-1">Remarks (Optional)</label>
            <input
              type="text"
              maxLength={300}
              placeholder={
                mode === 'kitchen'
                  ? 'Add remarks for this ticket (e.g. well-done steak, refire, large party)...'
                  : 'Add remarks for this dispatch (e.g. patio delivery, multi-tray run)...'
              }
              value={notesInput}
              onChange={(e) => setNotesInput(e.target.value)}
              className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-red-600/20"
            />
          </div>
        </form>

        <div className="space-y-3">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>
              {mode === 'kitchen'
                ? 'Active Kitchen Tickets (Longest waiting first)'
                : 'Active Food Dispatches in Transit'}
            </span>
            <span className="font-mono tabular-nums font-medium text-slate-700">
              {sorted.length} running
            </span>
          </div>

          {sorted.length === 0 ? (
            <div className="py-10 text-center border border-dashed border-slate-300 rounded-xl text-sm text-slate-500">
              {mode === 'kitchen'
                ? 'No active tickets in the kitchen queue. Fire a ticket above when it prints on the pass.'
                : 'No plates currently in transit. Start a dispatch run when a runner leaves the pass.'}
            </div>
          ) : (
            <div className="divide-y divide-slate-200 border border-slate-200 rounded-xl overflow-hidden">
              {sorted.map((t) => {
                const isStopped = t.stoppedAtMs !== undefined;
                const elapsed = getTimerElapsedMs(t);

                return (
                  <div
                    key={t.id}
                    className={`p-4 space-y-3 ${isStopped ? 'bg-amber-50/50' : 'bg-white'}`}
                  >
                    <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                      <div className="space-y-1 flex-1 min-w-0">
                        <div className="flex flex-wrap items-baseline gap-2 text-sm">
                          <span className="font-mono font-bold text-slate-900">
                            {t.ticketRef || 'Ticket'}
                          </span>
                          <span className="text-slate-300" aria-hidden="true">
                            ·
                          </span>
                          <span className="font-medium text-slate-800">
                            Table {t.tableLabel || '—'}
                          </span>
                          <span className="text-slate-300" aria-hidden="true">
                            ·
                          </span>
                          <span className="text-xs text-slate-600">{t.categoryLabel}</span>
                          {t.staffLabel && (
                            <>
                              <span className="text-slate-300" aria-hidden="true">
                                ·
                              </span>
                              <span className="text-xs text-slate-500">{t.staffLabel}</span>
                            </>
                          )}
                        </div>
                        <div className="text-xs font-mono tabular-nums text-slate-500">
                          {isStopped && t.stoppedAtIso ? (
                            <span>
                              <span className="font-sans font-semibold text-amber-700 mr-1.5">
                                Stopped · Ready to Save
                              </span>
                              {formatLocalTime(t.startedAtIso)} → {formatLocalTime(t.stoppedAtIso)}
                            </span>
                          ) : (
                            <span className="text-slate-400">
                              Started {formatLocalTime(t.startedAtIso)}
                            </span>
                          )}
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-3 shrink-0">
                        <div className="font-mono text-2xl font-bold tabular-nums text-slate-900 mr-1">
                          {formatDuration(elapsed)}
                        </div>

                        {!isStopped ? (
                          <button
                            type="button"
                            onClick={() => onStopTimer(t.id)}
                            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-red-600 hover:bg-red-700 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
                          >
                            <Square className="w-3.5 h-3.5" aria-hidden="true" />
                            {mode === 'kitchen' ? 'Stop (Ready)' : 'Stop (Delivered)'}
                          </button>
                        ) : (
                          <>
                            <button
                              type="button"
                              disabled={saving}
                              onClick={() => void onSaveTimer(t)}
                              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
                            >
                              <Save className="w-3.5 h-3.5" aria-hidden="true" />
                              Save Online
                            </button>

                            {mode === 'kitchen' && nextMeasure && (
                              <button
                                type="button"
                                disabled={saving}
                                onClick={() =>
                                  void onSaveTimer(t, { chainToKey: nextMeasure.key })
                                }
                                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-900 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
                              >
                                Save → Start FST
                                <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                              </button>
                            )}
                          </>
                        )}

                        <button
                          type="button"
                          onClick={() => onCancelTimer(t.id)}
                          className="p-2 text-slate-400 hover:text-red-700 rounded cursor-pointer"
                          title="Discard timer"
                          aria-label="Discard timer"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>

                    {renderMultiTimerAuditRow(t, isStopped)}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    );
  };

  // --- 8. SERVICE RESPONSE CALL-BELL QUEUE (SRT) ---
  const renderCallQueue = () => {
    const sorted = [...measureTimers].sort((a, b) => a.startedAtMs - b.startedAtMs);

    return (
      <div className="space-y-6">
        <div className="space-y-3 pb-5 border-b border-slate-200">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs text-slate-500 mb-1">Table Signaling</label>
              <input
                type="text"
                maxLength={40}
                placeholder="e.g. T6"
                value={tableInput}
                onChange={(e) => setTableInput(e.target.value)}
                className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs text-slate-500 mb-1">
                Responding Server (Optional)
              </label>
              <input
                type="text"
                maxLength={80}
                placeholder="e.g. Server Paolo"
                value={staffInput}
                onChange={(e) => setStaffInput(e.target.value)}
                className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs text-slate-500 mb-1">Remarks (Optional)</label>
              <input
                type="text"
                maxLength={300}
                placeholder="e.g. needed extra napkin / spill"
                value={notesInput}
                onChange={(e) => setNotesInput(e.target.value)}
                className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg"
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <p className="text-xs font-medium text-slate-700">
              1-Tap Start: Select Guest Request as Soon as Hand Is Raised
            </p>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
              {measure.categoryPresets.map((concern) => (
                <button
                  key={concern}
                  type="button"
                  onClick={() => {
                    onStartTimer('SRT', {
                      tableLabel: tableInput.trim() || 'Floor',
                      staffLabel: staffInput.trim(),
                      categoryLabel: concern,
                      notes: notesInput.trim(),
                    });
                    setTableInput('');
                    setNotesInput('');
                  }}
                  className="inline-flex items-center justify-center gap-2 px-3 py-3 text-xs font-semibold text-slate-900 bg-slate-100 hover:bg-slate-900 hover:text-white rounded-lg transition-colors cursor-pointer"
                >
                  <Hand className="w-3.5 h-3.5" aria-hidden="true" />
                  {concern}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="space-y-3">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>Open Guest Assistance Calls</span>
            <span className="font-mono tabular-nums font-medium text-slate-700">
              {sorted.length} open
            </span>
          </div>

          {sorted.length === 0 ? (
            <div className="py-10 text-center border border-dashed border-slate-300 rounded-xl text-sm text-slate-500">
              No open guest calls. Tap any concern category above the instant a guest raises a hand.
            </div>
          ) : (
            <div className="divide-y divide-slate-200 border border-slate-200 rounded-xl overflow-hidden">
              {sorted.map((t) => {
                const isStopped = t.stoppedAtMs !== undefined;
                const elapsed = getTimerElapsedMs(t);
                return (
                  <div
                    key={t.id}
                    className={`p-4 space-y-3 ${isStopped ? 'bg-amber-50/50' : 'bg-white'}`}
                  >
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                      <div className="space-y-1">
                        <div className="flex items-baseline gap-2">
                          <span className="text-sm font-bold text-slate-900">
                            Table {t.tableLabel}
                          </span>
                          <span className="text-slate-300" aria-hidden="true">
                            ·
                          </span>
                          <span className="text-sm font-medium text-red-700">{t.categoryLabel}</span>
                        </div>
                        <div className="text-xs text-slate-500">
                          {isStopped && t.stoppedAtIso ? (
                            <>
                              <span className="font-semibold text-amber-700 mr-1.5">
                                Stopped · Ready to Save
                              </span>
                              <span className="font-mono tabular-nums">
                                {formatLocalTime(t.startedAtIso)} → {formatLocalTime(t.stoppedAtIso)}
                              </span>
                            </>
                          ) : (
                            <>
                              Raised at{' '}
                              <span className="font-mono tabular-nums">
                                {formatLocalTime(t.startedAtIso)}
                              </span>
                            </>
                          )}
                          {t.staffLabel ? ` · ${t.staffLabel}` : ''}
                        </div>
                      </div>

                      <div className="flex items-center gap-3 shrink-0">
                        <span className="font-mono text-2xl font-bold tabular-nums text-slate-900">
                          {formatDuration(elapsed)}
                        </span>
                        {!isStopped ? (
                          <button
                            type="button"
                            onClick={() => onStopTimer(t.id)}
                            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-red-600 hover:bg-red-700 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
                          >
                            <Square className="w-3.5 h-3.5" aria-hidden="true" />
                            Stop (Resolved)
                          </button>
                        ) : (
                          <button
                            type="button"
                            disabled={saving}
                            onClick={() => void onSaveTimer(t)}
                            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
                          >
                            <Save className="w-3.5 h-3.5" aria-hidden="true" />
                            Save Online
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => onCancelTimer(t.id)}
                          className="p-2 text-slate-400 hover:text-red-700 rounded cursor-pointer"
                          aria-label="Discard call timer"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>

                    {renderMultiTimerAuditRow(t, isStopped)}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    );
  };

  // --- 10. INTERACTIVE FLOOR TABLE-TURN GRID (TCT) ---
  const renderTableTurnGrid = () => {
    const gates = measure.checkpointLabels ?? [
      'Cleared & Bussed',
      'Sanitized & Spotless',
      'Reset for Next Guest',
    ];
    const activeByTable = new Map(measureTimers.map((t) => [t.tableLabel, t]));

    const handleToggleTable = (tableId: string) => {
      if (activeByTable.has(tableId)) return;
      onStartTimer('TCT', {
        tableLabel: tableId,
        staffLabel: staffInput.trim(),
        categoryLabel: categoryInput,
        notes: notesInput.trim(),
      });
      setNotesInput('');
    };

    const handleCustomTable = (e: React.FormEvent) => {
      e.preventDefault();
      const cleaned = tableInput.trim();
      if (!cleaned) return;
      onStartTimer('TCT', {
        tableLabel: cleaned,
        staffLabel: staffInput.trim(),
        categoryLabel: categoryInput,
        notes: notesInput.trim(),
      });
      setTableInput('');
      setNotesInput('');
    };

    return (
      <div className="space-y-6">
        <div className="space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-end">
            <div>
              <label className="block text-xs text-slate-500 mb-1">Busser / Floor Staff</label>
              <input
                type="text"
                maxLength={80}
                placeholder="e.g. Busser Nico"
                value={staffInput}
                onChange={(e) => setStaffInput(e.target.value)}
                className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs text-slate-500 mb-1">Table Size</label>
              <select
                value={categoryInput}
                onChange={(e) => setCategoryInput(e.target.value)}
                className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg"
              >
                {measure.categoryPresets.map((p) => (
                  <option key={p} value={p}>
                    {p}
                  </option>
                ))}
              </select>
            </div>
            <form onSubmit={handleCustomTable} className="flex gap-2">
              <input
                type="text"
                maxLength={40}
                placeholder="Custom table (e.g. VIP-2)"
                value={tableInput}
                onChange={(e) => setTableInput(e.target.value)}
                className="flex-1 px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg"
              />
              <button
                type="submit"
                className="px-3 py-2 text-xs font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800 cursor-pointer whitespace-nowrap"
              >
                Start
              </button>
            </form>
          </div>

          <div>
            <label className="block text-xs text-slate-500 mb-1">Remarks (Optional)</label>
            <input
              type="text"
              maxLength={300}
              placeholder="Add remarks before starting table turn (e.g. heavy spill, large party reset)..."
              value={notesInput}
              onChange={(e) => setNotesInput(e.target.value)}
              className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-red-600/20"
            />
          </div>
        </div>

        <div className="space-y-2">
          <p className="text-xs font-medium text-slate-700">
            Tap Any Vacated Table the Instant Guests Leave to Start Clean-Up Timer
          </p>
          <div className="grid grid-cols-3 sm:grid-cols-6 gap-2.5">
            {FLOOR_TABLES.map((tbl) => {
              const timer = activeByTable.get(tbl);
              const isStopped = Boolean(timer && timer.stoppedAtMs !== undefined);
              const elapsed = timer ? getTimerElapsedMs(timer) : 0;
              return (
                <button
                  key={tbl}
                  type="button"
                  onClick={() => handleToggleTable(tbl)}
                  className={`p-3 rounded-lg border text-left transition-colors cursor-pointer ${
                    isStopped
                      ? 'bg-amber-50 border-amber-400 text-amber-950'
                      : timer
                        ? 'bg-red-50 border-red-400 text-red-950'
                        : 'bg-white border-slate-200 hover:border-slate-900 text-slate-900'
                  }`}
                >
                  <div className="text-sm font-bold">{tbl}</div>
                  <div className="font-mono text-xs tabular-nums mt-1">
                    {isStopped
                      ? `${formatDuration(elapsed)} · Unsaved`
                      : timer
                        ? formatDuration(elapsed)
                        : 'Tap on exit'}
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {measureTimers.length > 0 && (
          <div className="space-y-3 pt-2 border-t border-slate-200">
            <p className="text-xs font-medium text-slate-700">
              Active Table Turnovers — Stop When Spotless, Add Remarks, Then Save
            </p>
            <div className="divide-y divide-slate-200 border border-slate-200 rounded-xl overflow-hidden">
              {measureTimers.map((t) => {
                const isStopped = t.stoppedAtMs !== undefined;
                const elapsed = getTimerElapsedMs(t);
                const allDone = gates.every((g) => Boolean(t.checkedGates[g]));
                return (
                  <div
                    key={t.id}
                    className={`p-4 space-y-3 ${isStopped ? 'bg-amber-50/50' : 'bg-white'}`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div className="space-y-0.5">
                        <div className="flex items-baseline gap-2">
                          <span className="text-base font-bold text-slate-900">
                            Table {t.tableLabel}
                          </span>
                          <span className="text-xs text-slate-500">
                            {t.categoryLabel}
                            {t.staffLabel ? ` · ${t.staffLabel}` : ''}
                          </span>
                        </div>
                        {isStopped && t.stoppedAtIso && (
                          <div className="text-xs font-mono tabular-nums text-slate-500">
                            <span className="font-sans font-semibold text-amber-700 mr-1.5">
                              Stopped · Ready to Save
                            </span>
                            {formatLocalTime(t.startedAtIso)} → {formatLocalTime(t.stoppedAtIso)}
                          </div>
                        )}
                      </div>
                      <span className="font-mono text-xl font-bold tabular-nums text-slate-900">
                        {formatDuration(elapsed)}
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div className="flex flex-wrap gap-2">
                        {gates.map((gate) => {
                          const checked = Boolean(t.checkedGates[gate]);
                          return (
                            <button
                              key={gate}
                              type="button"
                              disabled={isStopped}
                              onClick={() => {
                                const stamp = Math.max(0, nowMs - t.startedAtMs);
                                onUpdateTimer(t.id, (prev) => {
                                  const next = !prev.checkedGates[gate];
                                  const filtered = prev.checkpoints.filter((c) => c.label !== gate);
                                  return {
                                    ...prev,
                                    checkedGates: { ...prev.checkedGates, [gate]: next },
                                    checkpoints: next
                                      ? [...filtered, { label: gate, elapsedMs: stamp }]
                                      : filtered,
                                  };
                                });
                              }}
                              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md border transition-colors cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed ${
                                checked
                                  ? 'bg-emerald-50 border-emerald-300 text-emerald-900'
                                  : 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100'
                              }`}
                            >
                              <Check className="w-3.5 h-3.5" aria-hidden="true" />
                              {gate}
                            </button>
                          );
                        })}
                      </div>

                      <div className="flex items-center gap-2">
                        {!isStopped ? (
                          <button
                            type="button"
                            onClick={() => onStopTimer(t.id)}
                            className={`inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white rounded-lg transition-colors cursor-pointer whitespace-nowrap ${
                              allDone
                                ? 'bg-slate-900 hover:bg-slate-800'
                                : 'bg-red-600 hover:bg-red-700'
                            }`}
                          >
                            <Square className="w-3.5 h-3.5" aria-hidden="true" />
                            {allDone ? 'Spotless — Stop Timer' : 'Stop Timer'}
                          </button>
                        ) : (
                          <button
                            type="button"
                            disabled={saving}
                            onClick={() => void onSaveTimer(t)}
                            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
                          >
                            <Save className="w-3.5 h-3.5" aria-hidden="true" />
                            Save Online
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => onCancelTimer(t.id)}
                          className="p-2 text-slate-400 hover:text-red-700 rounded cursor-pointer"
                          aria-label="Discard table timer"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>

                    {renderMultiTimerAuditRow(t, isStopped)}
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>
    );
  };

  const renderInstrumentBody = () => {
    switch (measure.methodType) {
      case 'reflex_tap':
        return renderReflexTap();
      case 'handoff_checklist':
        return renderHandoffChecklist();
      case 'staff_relay':
        return renderStaffRelay();
      case 'milestone_laps':
        return renderMilestoneLaps();
      case 'pos_split':
        return renderTwoStageSplit(
          'Arrived at POS',
          'Start When Guest Hands Order',
          'Kitchen Ticket Printed — Stop Timer',
          true
        );
      case 'kitchen_queue':
        return renderMultiQueueBoard('kitchen');
      case 'runner_dispatch':
        return renderMultiQueueBoard('runner');
      case 'call_queue':
        return renderCallQueue();
      case 'bill_checkpoint':
        return renderTwoStageSplit(
          'Receipt Printed at Cashier',
          'Start When Guest Asks for Bill',
          'Bill Handed to Guest — Stop Timer',
          false
        );
      case 'table_turn':
        return renderTableTurnGrid();
    }
  };

  return (
    <div className="space-y-6">
      {/* Measure Header & Exact Start/Stop Criteria */}
      <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
        <div className="flex flex-col md:flex-row md:items-start justify-between gap-4 pb-5 border-b border-slate-200">
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
              <span className="font-mono font-semibold text-red-700">
                {String(measure.order).padStart(2, '0')} · {measure.code}
              </span>
              <span aria-hidden="true">·</span>
              <span>{measure.stageGroup}</span>
              <span aria-hidden="true">·</span>
              <span>{measure.methodTitle}</span>
              <span aria-hidden="true">·</span>
              <span>Shift: {shiftLabel}</span>
            </div>
            <h1 className="text-2xl font-bold tracking-tight text-slate-900">{measure.name}</h1>
          </div>

          <button
            type="button"
            onClick={() => onOpenReport(measure.key)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <FileBarChart2 className="w-3.5 h-3.5" aria-hidden="true" />
            View {measure.code} Report ({recentForMeasure.length})
          </button>
        </div>

        {/* Exact Start & Stop SOP Strip */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs bg-slate-50 border border-slate-200 rounded-lg p-4">
          <div>
            <span className="font-semibold text-slate-900">Start Point: </span>
            <span className="text-slate-600">{measure.startPoint}</span>
          </div>
          <div>
            <span className="font-semibold text-slate-900">Stop Point: </span>
            <span className="text-slate-600">{measure.stopPoint}</span>
          </div>
        </div>

        {/* Specialized Timing Instrument */}
        {renderInstrumentBody()}
      </div>

      {/* Bottom Row: Why Measured Differently + Recent Online Logs for This Measure */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <section className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-5 space-y-3">
          <h2 className="text-sm font-semibold text-slate-900">
            Why {measure.code} Uses {measure.methodTitle}
          </h2>
          <p className="text-xs text-slate-600 leading-relaxed">{measure.whyDifferent}</p>
          <p className="text-xs text-slate-500 pt-2 border-t border-slate-200 leading-relaxed">
            <span className="font-semibold text-slate-700">Audit best practice:</span>{' '}
            {measure.bestPracticeTip}
          </p>
          {nextMeasure && (
            <div className="pt-2">
              <button
                type="button"
                onClick={() => onSelectMeasure(nextMeasure.key)}
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-red-700 hover:text-red-800 cursor-pointer"
              >
                Next in Guest Journey: {nextMeasure.shortName}
                <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            </div>
          )}
        </section>

        <section className="lg:col-span-7 bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
            <h2 className="text-sm font-semibold text-slate-900">
              Recent Online Logs · {measure.shortName}
            </h2>
            <button
              type="button"
              onClick={() => onOpenReport(measure.key)}
              className="text-xs font-medium text-red-700 hover:text-red-800 cursor-pointer"
            >
              Full Report →
            </button>
          </div>

          {recentForMeasure.length === 0 ? (
            <div className="p-6 text-xs text-slate-500">
              No measurements recorded online for {measure.name} yet. Complete a timer above to save
              the first timestamped entry publicly.
            </div>
          ) : (
            <div className="divide-y divide-slate-200">
              {recentForMeasure.slice(0, 5).map((r) => (
                <div
                  key={r.id}
                  className="px-5 py-3 flex items-center justify-between gap-4 text-xs"
                >
                  <div className="min-w-0">
                    <div className="font-medium text-slate-900 truncate">
                      {[
                        r.tableLabel && `Table ${r.tableLabel}`,
                        r.staffLabel,
                        r.ticketRef && `#${r.ticketRef}`,
                        r.categoryLabel,
                      ]
                        .filter(Boolean)
                        .join(' · ') || measure.name}
                    </div>
                    <div className="font-mono text-[11px] text-slate-500 tabular-nums mt-0.5">
                      {formatLocalTime(r.startedAtIso)} → {formatLocalTime(r.stoppedAtIso)}
                      {r.checkpoints.length > 0 ? ` · ${r.checkpoints.join(' · ')}` : ''}
                    </div>
                    {r.notes && (
                      <div className="text-[11px] text-slate-600 mt-1">
                        <span className="font-medium text-slate-700">Remarks:</span> {r.notes}
                      </div>
                    )}
                  </div>
                  <div className="text-right shrink-0">
                    <div className="font-mono text-sm font-bold tabular-nums text-slate-900">
                      {formatDuration(r.durationMs)}
                    </div>
                    <div className="text-[11px] text-slate-500">{r.shiftLabel}</div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
};
