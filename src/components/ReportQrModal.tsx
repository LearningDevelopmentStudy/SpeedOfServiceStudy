import React, { useMemo, useState } from 'react';
import { Check, Copy, Download, Eye, QrCode, X } from 'lucide-react';
import type { StudyReport } from '../types/measurement';
import {
  buildReadOnlyReportUrl,
  downloadLabeledReportQrPng,
} from '../utils/qrReport';
import { ReportQrImage } from './ReportQrBadge';

interface ReportQrModalProps {
  study: StudyReport | null;
  onClose: () => void;
  onOpenReadOnlyView: (studyId: string) => void;
}

export const ReportQrModal: React.FC<ReportQrModalProps> = ({
  study,
  onClose,
  onOpenReadOnlyView,
}) => {
  const [copied, setCopied] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const [useCurrentOrigin, setUseCurrentOrigin] = useState(false);

  const isOnGithubPages =
    typeof window !== 'undefined' &&
    window.location?.hostname === 'learningdevelopmentstudy.github.io';

  const reportUrl = useMemo(
    () => (study ? buildReadOnlyReportUrl(study.id, { useCurrentOrigin }) : ''),
    [study, useCurrentOrigin]
  );

  if (!study) return null;

  const handleCopyUrl = async () => {
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(reportUrl);
      } else {
        const temp = document.createElement('textarea');
        temp.value = reportUrl;
        temp.setAttribute('readonly', '');
        temp.style.position = 'fixed';
        temp.style.opacity = '0';
        document.body.appendChild(temp);
        temp.select();
        document.execCommand('copy');
        document.body.removeChild(temp);
      }
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2400);
    } catch {
      // Ignore clipboard permission errors
    }
  };

  const handleDownloadPng = async () => {
    setDownloading(true);
    try {
      await downloadLabeledReportQrPng({
        studyId: study.id,
        branchName: study.branchName,
        title: study.title,
        inspectionDate: study.inspectionDate,
        reportUrl,
      });
    } finally {
      setDownloading(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 print:hidden"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-labelledby="report-qr-modal-title"
    >
      <div
        className="w-full max-w-md bg-white border border-black shadow-xl overflow-hidden text-black"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Modal Header */}
        <div className="flex items-center justify-between px-5 py-3.5 bg-black text-white">
          <div className="flex items-center gap-2">
            <QrCode className="w-4 h-4 text-red-500" aria-hidden="true" />
            <h2
              id="report-qr-modal-title"
              className="text-xs font-bold uppercase tracking-wider"
            >
              Completed Report QR Code
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close QR code modal"
            className="p-1 text-white/80 hover:text-white cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Modal Body */}
        <div className="p-5 space-y-4">
          {/* Report Metadata */}
          <div className="border-b border-black pb-3 space-y-1 text-center">
            <div className="text-sm font-extrabold text-black">{study.branchName}</div>
            <div className="text-xs font-bold text-red-600">{study.title}</div>
            <div className="flex flex-wrap items-center justify-center gap-1.5 text-[11px] text-neutral-700">
              <span>{study.inspectionDate}</span>
              <span aria-hidden="true">·</span>
              <span>{study.shiftLabel} Shift</span>
              <span aria-hidden="true">·</span>
              <span className="font-semibold text-black">Completed · Read-Only</span>
            </div>
          </div>

          {/* Centered High-Contrast Scannable QR Code */}
          <div className="flex flex-col items-center gap-2 py-1">
            <div className="p-2.5 bg-white border border-black">
              <ReportQrImage
                studyId={study.id}
                size={208}
                useCurrentOrigin={useCurrentOrigin}
                className="border-0"
              />
            </div>
            <div className="text-[11px] font-mono text-neutral-600 tabular-nums">
              Report ID: {study.id}
            </div>
          </div>

          {!isOnGithubPages && (
            <div className="flex items-center justify-between gap-2 text-[11px]">
              <span className="font-bold uppercase tracking-wider text-black">QR Target Domain</span>
              <div className="inline-flex border border-black bg-white">
                <button
                  type="button"
                  onClick={() => setUseCurrentOrigin(false)}
                  className={`px-2 py-1 text-[11px] font-semibold transition-colors cursor-pointer ${
                    !useCurrentOrigin
                      ? 'bg-black text-white'
                      : 'text-black hover:bg-neutral-100'
                  }`}
                >
                  learningdevelopmentstudy.github.io
                </button>
                <button
                  type="button"
                  onClick={() => setUseCurrentOrigin(true)}
                  className={`px-2 py-1 text-[11px] font-semibold border-l border-black transition-colors cursor-pointer ${
                    useCurrentOrigin
                      ? 'bg-black text-white'
                      : 'text-black hover:bg-neutral-100'
                  }`}
                >
                  Current Preview
                </button>
              </div>
            </div>
          )}

          {/* Direct Read-Only URL Box */}
          <div className="space-y-1">
            <label
              htmlFor="readonly-report-url"
              className="block text-[11px] font-bold uppercase tracking-wider text-black"
            >
              Direct Read-Only Report Link
            </label>
            <div className="flex items-stretch gap-1.5">
              <input
                id="readonly-report-url"
                type="text"
                readOnly
                value={reportUrl}
                onFocus={(e) => e.currentTarget.select()}
                className="flex-1 min-w-0 px-2.5 py-1.5 text-[11px] font-mono text-black bg-neutral-50 border border-black focus:outline-none"
              />
              <button
                type="button"
                onClick={() => void handleCopyUrl()}
                className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-bold text-black bg-white border border-black hover:bg-black hover:text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                {copied ? (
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
            </div>
          </div>
        </div>

        {/* Modal Actions */}
        <div className="flex flex-wrap items-center justify-between gap-2 px-5 py-3 border-t border-black bg-neutral-50">
          <button
            type="button"
            disabled={downloading}
            onClick={() => void handleDownloadPng()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold text-black bg-white border border-black hover:bg-black hover:text-white disabled:opacity-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" aria-hidden="true" />
            {downloading ? 'Preparing...' : 'Download QR PNG'}
          </button>

          <button
            type="button"
            onClick={() => {
              const targetId = study.id;
              onClose();
              onOpenReadOnlyView(targetId);
            }}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-bold text-white bg-red-600 border border-red-600 hover:bg-red-700 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Eye className="w-3.5 h-3.5" aria-hidden="true" />
            Open Read-Only View
          </button>
        </div>
      </div>
    </div>
  );
};
