import React, { useEffect, useState } from 'react';
import { QrCode } from 'lucide-react';
import { buildReadOnlyReportUrl, generateReportQrDataUrl } from '../utils/qrReport';

interface ReportQrImageProps {
  studyId: string;
  size?: number;
  className?: string;
  useCurrentOrigin?: boolean;
}

export const ReportQrImage: React.FC<ReportQrImageProps> = ({
  studyId,
  size = 180,
  className = '',
  useCurrentOrigin = false,
}) => {
  const [dataUrl, setDataUrl] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let active = true;
    setFailed(false);
    const url = buildReadOnlyReportUrl(studyId, { useCurrentOrigin });
    generateReportQrDataUrl(url, Math.max(240, size * 2))
      .then((src) => {
        if (active) setDataUrl(src);
      })
      .catch(() => {
        if (active) setFailed(true);
      });

    return () => {
      active = false;
    };
  }, [studyId, size, useCurrentOrigin]);

  if (failed) {
    return (
      <div
        style={{ width: size, height: size }}
        className={`flex flex-col items-center justify-center bg-neutral-100 border border-black text-neutral-600 text-[10px] text-center p-2 ${className}`}
      >
        <QrCode className="w-5 h-5 mb-1 text-black" aria-hidden="true" />
        <span>QR Unavailable</span>
      </div>
    );
  }

  if (!dataUrl) {
    return (
      <div
        style={{ width: size, height: size }}
        className={`flex items-center justify-center bg-neutral-50 border border-neutral-300 animate-pulse ${className}`}
        aria-label="Generating QR code"
      >
        <QrCode className="w-6 h-6 text-neutral-400" aria-hidden="true" />
      </div>
    );
  }

  return (
    <img
      src={dataUrl}
      alt={`Unique QR code for read-only report ${studyId}`}
      width={size}
      height={size}
      referrerPolicy="no-referrer"
      className={`block bg-white border border-black ${className}`}
    />
  );
};

interface FormalQrVerificationBlockProps {
  studyId: string;
  onOpenModal?: () => void;
}

/**
 * Compact formal QR verification stamp aligned to the right side of the
 * CC: JHT/ECC row on completed formal reports (screen + print).
 */
export const FormalQrVerificationBlock: React.FC<FormalQrVerificationBlockProps> = ({
  studyId,
  onOpenModal,
}) => {
  const interactive = Boolean(onOpenModal);

  return (
    <div
      onClick={onOpenModal}
      role={interactive ? 'button' : undefined}
      tabIndex={interactive ? 0 : undefined}
      onKeyDown={
        interactive
          ? (e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                onOpenModal?.();
              }
            }
          : undefined
      }
      title={interactive ? 'Click to enlarge, copy link, or download QR code' : undefined}
      className={`inline-flex items-center gap-2.5 border border-black bg-white px-2.5 py-1.5 text-left ${
        interactive ? 'cursor-pointer hover:bg-neutral-50 transition-colors' : ''
      }`}
    >
      <ReportQrImage studyId={studyId} size={56} className="shrink-0" />
      <div className="space-y-0.5 leading-tight">
        <div className="text-[10px] font-bold uppercase tracking-wider text-black">
          Verified Read-Only Report
        </div>
        <div className="text-[9.5px] text-neutral-700">
          Scan QR to open official read-only view
        </div>
        <div className="text-[9px] font-mono text-neutral-600 tabular-nums">
          ID: {studyId}
        </div>
      </div>
    </div>
  );
};
