import React, { useEffect, useRef, useState } from 'react';
import { Check, Eraser, PenLine, Upload, X } from 'lucide-react';
import type { ReportSignatories, SignatoryRoleKey } from '../types/measurement';

interface SignatureModalProps {
  isOpen: boolean;
  initialRole: SignatoryRoleKey;
  signatories: ReportSignatories;
  defaultDate: string;
  onSave: (updated: ReportSignatories) => void;
  onClose: () => void;
}

const ROLE_META: {
  key: SignatoryRoleKey;
  header: string;
  title: string;
  placeholder: string;
}[] = [
  {
    key: 'measuredBy',
    header: 'Measured by:',
    title: 'Study Inspector',
    placeholder: 'Enter inspector printed name',
  },
  {
    key: 'approvedBy',
    header: 'Noted and Approved by:',
    title: 'Learning and Development Manager',
    placeholder: 'Enter L&D Manager printed name',
  },
  {
    key: 'receivedBy',
    header: 'Received by:',
    title: 'Manager on Duty',
    placeholder: 'Enter Manager on Duty printed name',
  },
];

export const SignatureModal: React.FC<SignatureModalProps> = ({
  isOpen,
  initialRole,
  signatories,
  defaultDate,
  onSave,
  onClose,
}) => {
  const [activeRole, setActiveRole] = useState<SignatoryRoleKey>(initialRole);
  const [draft, setDraft] = useState<ReportSignatories>(signatories);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const isDrawingRef = useRef(false);
  const hasStrokeRef = useRef(false);

  // Sync draft and initial role when modal opens
  useEffect(() => {
    if (isOpen) {
      setActiveRole(initialRole);
      setDraft({
        measuredBy: { ...signatories.measuredBy },
        approvedBy: { ...signatories.approvedBy },
        receivedBy: { ...signatories.receivedBy },
      });
    }
  }, [isOpen, initialRole, signatories]);

  // Close on Escape key
  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  // Hydrate canvas whenever modal opens or activeRole changes
  useEffect(() => {
    if (!isOpen) return;
    const canvas = canvasRef.current;
    if (!canvas) return;

    const dpr = Math.max(window.devicePixelRatio || 1, 2);
    const displayW = 520;
    const displayH = 160;
    canvas.width = displayW * dpr;
    canvas.height = displayH * dpr;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, displayW, displayH);
    ctx.strokeStyle = '#000000';
    ctx.lineWidth = 2.2;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    const existingUrl = draft[activeRole].signatureDataUrl;
    hasStrokeRef.current = Boolean(existingUrl);

    if (existingUrl) {
      const img = new Image();
      img.onload = () => {
        ctx.clearRect(0, 0, displayW, displayH);
        const scale = Math.min(displayW / img.width, displayH / img.height, 1);
        const drawW = img.width * scale;
        const drawH = img.height * scale;
        const offsetX = (displayW - drawW) / 2;
        const offsetY = (displayH - drawH) / 2;
        ctx.drawImage(img, offsetX, offsetY, drawW, drawH);
      };
      img.src = existingUrl;
    }
    // Only re-hydrate when switching tabs or opening modal
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, activeRole]);

  if (!isOpen) return null;

  const currentRoleMeta = ROLE_META.find((r) => r.key === activeRole) ?? ROLE_META[0];
  const currentEntry = draft[activeRole];

  const getPointerPos = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return { x: 0, y: 0 };
    const rect = canvas.getBoundingClientRect();
    const scaleX = 520 / rect.width;
    const scaleY = 160 / rect.height;
    return {
      x: (e.clientX - rect.left) * scaleX,
      y: (e.clientY - rect.top) * scaleY,
    };
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    e.preventDefault();
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    canvas.setPointerCapture(e.pointerId);
    const { x, y } = getPointerPos(e);
    isDrawingRef.current = true;
    hasStrokeRef.current = true;

    ctx.strokeStyle = '#000000';
    ctx.lineWidth = 2.2;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(x, y);
    // Draw a subtle dot for single clicks/taps
    ctx.lineTo(x + 0.1, y + 0.1);
    ctx.stroke();
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!isDrawingRef.current) return;
    e.preventDefault();
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const { x, y } = getPointerPos(e);
    ctx.lineTo(x, y);
    ctx.stroke();
  };

  const commitCanvasToDraft = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const dataUrl = hasStrokeRef.current ? canvas.toDataURL('image/png') : null;
    setDraft((prev) => ({
      ...prev,
      [activeRole]: {
        ...prev[activeRole],
        signatureDataUrl: dataUrl,
        date: prev[activeRole].date || defaultDate,
      },
    }));
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!isDrawingRef.current) return;
    isDrawingRef.current = false;
    const canvas = canvasRef.current;
    if (canvas && canvas.hasPointerCapture(e.pointerId)) {
      canvas.releasePointerCapture(e.pointerId);
    }
    commitCanvasToDraft();
  };

  const handleClearSignature = () => {
    const canvas = canvasRef.current;
    if (canvas) {
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.clearRect(0, 0, 520, 160);
      }
    }
    hasStrokeRef.current = false;
    setDraft((prev) => ({
      ...prev,
      [activeRole]: {
        ...prev[activeRole],
        signatureDataUrl: null,
      },
    }));
  };

  const handleUploadImage = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const rawUrl = reader.result as string;
      const img = new Image();
      img.onload = () => {
        const canvas = canvasRef.current;
        if (!canvas) return;
        const ctx = canvas.getContext('2d');
        if (!ctx) return;

        ctx.clearRect(0, 0, 520, 160);
        const scale = Math.min(500 / img.width, 144 / img.height, 1);
        const drawW = img.width * scale;
        const drawH = img.height * scale;
        const offsetX = (520 - drawW) / 2;
        const offsetY = (160 - drawH) / 2;
        ctx.drawImage(img, offsetX, offsetY, drawW, drawH);

        hasStrokeRef.current = true;
        const normalizedPng = canvas.toDataURL('image/png');
        setDraft((prev) => ({
          ...prev,
          [activeRole]: {
            ...prev[activeRole],
            signatureDataUrl: normalizedPng,
            date: prev[activeRole].date || defaultDate,
          },
        }));
      };
      img.src = rawUrl;
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  const handleSwitchRole = (nextRole: SignatoryRoleKey) => {
    if (nextRole === activeRole) return;
    commitCanvasToDraft();
    setActiveRole(nextRole);
  };

  const handleSaveAll = () => {
    const canvas = canvasRef.current;
    const currentUrl =
      canvas && hasStrokeRef.current ? canvas.toDataURL('image/png') : draft[activeRole].signatureDataUrl;

    const finalSignatories: ReportSignatories = {
      ...draft,
      [activeRole]: {
        ...draft[activeRole],
        signatureDataUrl: currentUrl,
      },
    };
    onSave(finalSignatories);
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 print:hidden"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-labelledby="signature-modal-title"
    >
      <div
        className="w-full max-w-xl bg-white border border-black shadow-xl overflow-hidden text-black"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Modal Header */}
        <div className="flex items-center justify-between px-5 py-3.5 bg-black text-white">
          <div className="flex items-center gap-2">
            <PenLine className="w-4 h-4 text-red-500" aria-hidden="true" />
            <h2 id="signature-modal-title" className="text-sm font-bold tracking-wide uppercase">
              Report Signatories & Digital Signature
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close signature dialog"
            className="p-1 text-white/80 hover:text-white cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* 3 Role Tabs */}
        <div className="grid grid-cols-3 border-b border-black bg-neutral-100">
          {ROLE_META.map((role) => {
            const isSelected = activeRole === role.key;
            const entry = draft[role.key];
            const isSigned = Boolean(entry.signatureDataUrl || entry.name.trim());
            return (
              <button
                key={role.key}
                type="button"
                onClick={() => handleSwitchRole(role.key)}
                className={`px-3 py-2.5 text-left border-r last:border-r-0 border-black transition-colors cursor-pointer ${
                  isSelected
                    ? 'bg-white text-black font-bold border-b-2 border-b-red-600'
                    : 'bg-neutral-100 text-neutral-700 hover:bg-neutral-200'
                }`}
              >
                <div className="flex items-center justify-between gap-1 text-[11px] font-bold">
                  <span className="truncate">{role.header}</span>
                  {isSigned && <Check className="w-3.5 h-3.5 text-red-600 shrink-0" />}
                </div>
                <div className="text-[10px] text-neutral-600 truncate mt-0.5">{role.title}</div>
              </button>
            );
          })}
        </div>

        {/* Active Role Form */}
        <div className="p-5 space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="sm:col-span-2">
              <label
                htmlFor="signatory-name-input"
                className="block text-[11px] font-bold uppercase tracking-wider text-black mb-1"
              >
                Printed Name ({currentRoleMeta.title})
              </label>
              <input
                id="signatory-name-input"
                type="text"
                maxLength={80}
                value={currentEntry.name}
                onChange={(e) =>
                  setDraft((prev) => ({
                    ...prev,
                    [activeRole]: { ...prev[activeRole], name: e.target.value },
                  }))
                }
                placeholder={currentRoleMeta.placeholder}
                className="w-full px-3 py-2 text-xs text-black bg-white border border-black focus:outline-none focus:ring-1 focus:ring-red-600"
              />
            </div>

            <div>
              <label
                htmlFor="signatory-date-input"
                className="block text-[11px] font-bold uppercase tracking-wider text-black mb-1"
              >
                Date Signed
              </label>
              <input
                id="signatory-date-input"
                type="text"
                maxLength={32}
                value={currentEntry.date}
                onChange={(e) =>
                  setDraft((prev) => ({
                    ...prev,
                    [activeRole]: { ...prev[activeRole], date: e.target.value },
                  }))
                }
                placeholder={defaultDate}
                className="w-full px-3 py-2 text-xs text-black bg-white border border-black focus:outline-none focus:ring-1 focus:ring-red-600"
              />
            </div>
          </div>

          {/* Digital Signature Pad */}
          <div>
            <div className="flex items-center justify-between mb-1">
              <span className="text-[11px] font-bold uppercase tracking-wider text-black">
                Draw Digital Signature
              </span>
              <div className="flex items-center gap-2">
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  onChange={handleUploadImage}
                  className="hidden"
                />
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold text-black bg-white border border-black hover:bg-neutral-100 cursor-pointer"
                >
                  <Upload className="w-3 h-3" aria-hidden="true" />
                  Upload Image
                </button>
                <button
                  type="button"
                  onClick={handleClearSignature}
                  className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold text-red-600 bg-white border border-red-600 hover:bg-red-50 cursor-pointer"
                >
                  <Eraser className="w-3 h-3" aria-hidden="true" />
                  Clear
                </button>
              </div>
            </div>

            <div className="relative border border-black bg-white select-none">
              <canvas
                ref={canvasRef}
                onPointerDown={handlePointerDown}
                onPointerMove={handlePointerMove}
                onPointerUp={handlePointerUp}
                onPointerCancel={handlePointerUp}
                className="w-full h-40 block touch-none cursor-crosshair"
              />
              {/* Subtle guide line (CSS only, never exported in PNG) */}
              <div className="pointer-events-none absolute inset-x-8 bottom-6 border-b border-dashed border-neutral-300" />
              {!currentEntry.signatureDataUrl && (
                <div className="pointer-events-none absolute inset-0 flex items-center justify-center text-[11px] text-neutral-400">
                  Sign here with mouse, stylus, or finger
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Footer Actions */}
        <div className="flex items-center justify-between px-5 py-3 border-t border-black bg-neutral-50">
          <span className="text-[11px] text-neutral-600">
            Saved automatically for this branch&apos;s web &amp; PDF reports.
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-3.5 py-1.5 text-xs font-semibold text-black bg-white border border-black hover:bg-neutral-100 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={handleSaveAll}
              className="px-4 py-1.5 text-xs font-bold text-white bg-red-600 border border-red-600 hover:bg-red-700 cursor-pointer"
            >
              Save Names &amp; Signatures
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
