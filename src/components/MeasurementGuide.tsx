import React, { useState } from 'react';
import { ArrowRight, Image as ImageIcon } from 'lucide-react';
import { MEASURES, STAGE_GROUPS } from '../data/measures';
import type { MeasureKey } from '../types/measurement';

interface MeasurementGuideProps {
  onLaunchMeasure: (key: MeasureKey) => void;
  onOpenReport: (key: MeasureKey) => void;
}

export const MeasurementGuide: React.FC<MeasurementGuideProps> = ({
  onLaunchMeasure,
  onOpenReport,
}) => {
  const [showChart, setShowChart] = useState(false);
  const [chartError, setChartError] = useState(false);

  return (
    <div className="space-y-8">
      {/* Header & Actions */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 pb-6 border-b border-slate-200">
        <div className="space-y-2 max-w-2xl">
          <p className="text-xs font-medium text-red-700">
            Tailored Timing Architecture · 10 Distinct SOP Instruments
          </p>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900">
            Recommended Measurement Method per Stage
          </h1>
          <p className="text-sm text-slate-600 leading-relaxed">
            Each service standard operates at a different pace and concurrency level. Instead of one
            generic stopwatch, JN SOS Study assigns a specialized timing instrument to each measure
            and stores exact start/stop UTC timestamps alongside server-verified timestamps online.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3 shrink-0">
          <button
            type="button"
            onClick={() => setShowChart((prev) => !prev)}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors cursor-pointer whitespace-nowrap"
          >
            <ImageIcon className="w-4 h-4 text-slate-500" aria-hidden="true" />
            {showChart ? 'Hide Original SOP Chart' : 'View Original SOP Chart'}
          </button>
        </div>
      </div>

      {/* Optional Original Reference SOP Chart */}
      {showChart && (
        <div className="bg-white border border-slate-200 rounded-xl p-6 flex flex-col md:flex-row items-start gap-6">
          <div className="w-full md:w-80 shrink-0 border border-slate-200 rounded-lg overflow-hidden bg-slate-50">
            {!chartError ? (
              <img
                src={`${import.meta.env.BASE_URL}assets/aistudio/image_940f5f7a.png`}
                alt="Original SOP table defining ATC, SET, IST, OPT, OPR, FST, SRT, CBT, and TCT start and stop points"
                referrerPolicy="no-referrer"
                onError={() => setChartError(true)}
                className="w-full h-auto block"
              />
            ) : (
              <div className="p-8 text-center text-xs text-slate-500">
                Reference SOP chart image unavailable. All 10 definitions are transcribed below.
              </div>
            )}
          </div>
          <div className="space-y-3 text-sm text-slate-600">
            <h2 className="text-base font-semibold text-slate-900">
              Source SOP Reference & Online Storage Design
            </h2>
            <p className="leading-relaxed">
              Every measure from your reference table is mapped 1-to-1 below. Because the table
              defines two distinct <strong>ATC</strong> measures (<em>Acknowledging the Customer</em>{' '}
              and <em>Attending the Customer</em>), JN SOS Study preserves the original{' '}
              <span className="font-mono text-slate-800">ATC</span> code while storing separate
              database keys (<span className="font-mono text-slate-800">ATC_ACK</span> and{' '}
              <span className="font-mono text-slate-800">ATC_ATT</span>) so reports never mix
              podium greeting speed with full seating handoff time.
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-2 border-t border-slate-200 text-xs">
              <div>
                <p className="font-semibold text-slate-900">Dual Timestamp Integrity</p>
                <p className="text-slate-600 mt-1">
                  Captures exact client UTC start/stop ISO timestamps plus tamper-proof Firestore{' '}
                  <span className="font-mono">serverTimestamp()</span> verified by database rules.
                </p>
              </div>
              <div>
                <p className="font-semibold text-slate-900">Split Checkpoints & Chaining</p>
                <p className="text-slate-600 mt-1">
                  Compound measures record sub-milestones (e.g., Welcome, Menu, Water) and chain
                  directly into the next stage for end-to-end guest journey tracking.
                </p>
              </div>
              <div>
                <p className="font-semibold text-slate-900">Public Append-Only Audit Log</p>
                <p className="text-slate-600 mt-1">
                  Measurements save directly online without login and are locked immutable after
                  creation so historical timestamps cannot be altered or erased.
                </p>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Stage-by-Stage Methodology Blueprint */}
      <div className="space-y-10">
        {STAGE_GROUPS.map((group) => {
          const groupMeasures = MEASURES.filter((m) => m.stageGroup === group);
          return (
            <section key={group} className="space-y-4">
              <div className="flex items-baseline justify-between border-b border-slate-200 pb-2">
                <h2 className="text-lg font-semibold text-slate-900">{group}</h2>
                <span className="text-xs text-slate-500 font-mono tabular-nums">
                  {groupMeasures.length} {groupMeasures.length === 1 ? 'measure' : 'measures'}
                </span>
              </div>

              <div className="bg-white border border-slate-200 rounded-xl divide-y divide-slate-200">
                {groupMeasures.map((m) => (
                  <div
                    key={m.key}
                    className="p-5 sm:p-6 grid grid-cols-1 lg:grid-cols-12 gap-5 items-start"
                  >
                    {/* Column 1: Measure Identity & Start/Stop */}
                    <div className="lg:col-span-4 space-y-2.5">
                      <div className="flex items-baseline gap-2.5">
                        <span className="font-mono text-sm font-bold text-red-700 tabular-nums">
                          {String(m.order).padStart(2, '0')}. {m.code}
                        </span>
                        <span className="text-slate-300" aria-hidden="true">
                          /
                        </span>
                        <h3 className="text-base font-semibold text-slate-900">{m.name}</h3>
                      </div>

                      <div className="text-xs text-slate-600 space-y-1.5 pt-1">
                        <p>
                          <span className="font-semibold text-slate-900">Start:</span>{' '}
                          {m.startPoint}
                        </p>
                        <p>
                          <span className="font-semibold text-slate-900">Stop:</span> {m.stopPoint}
                        </p>
                      </div>
                    </div>

                    {/* Column 2: Tailored Method & Why Different */}
                    <div className="lg:col-span-5 space-y-2">
                      <p className="text-sm font-semibold text-slate-900">{m.methodTitle}</p>
                      <p className="text-xs text-slate-600 leading-relaxed">{m.whyDifferent}</p>
                      <p className="text-xs text-slate-500 pt-1">
                        <span className="font-medium text-slate-700">Floor tip:</span>{' '}
                        {m.bestPracticeTip}
                      </p>
                    </div>

                    {/* Column 3: Mode Details & Launch / Report Actions */}
                    <div className="lg:col-span-3 flex flex-col sm:flex-row lg:flex-col items-start sm:items-center lg:items-end justify-between gap-2.5">
                      <div className="text-xs text-slate-500 text-left lg:text-right">
                        {m.supportsConcurrent ? 'Multi-Timer Queue' : 'Focused Stopwatch'}
                        {m.nextChainKey ? ` · Chains to ${m.nextChainKey.replace('_', ' ')}` : ''}
                      </div>

                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => onOpenReport(m.key)}
                          className="inline-flex items-center gap-1 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
                        >
                          Report
                        </button>
                        <button
                          type="button"
                          onClick={() => onLaunchMeasure(m.key)}
                          className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
                        >
                          Open {m.code}
                          <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                        </button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </section>
          );
        })}
      </div>
    </div>
  );
};
