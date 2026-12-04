import QRCode from 'qrcode';

const SAFE_STUDY_ID_REGEX = /^[a-zA-Z0-9_-]{1,128}$/;

export const PUBLIC_GITHUB_PAGES_ORIGIN = 'https://learningdevelopmentstudy.github.io';

export interface BuildReadOnlyUrlOptions {
  /** When true, always use the current browser origin instead of learningdevelopmentstudy.github.io */
  useCurrentOrigin?: boolean;
}

/**
 * Builds the canonical direct URL to the read-only view of a specific study report.
 * Defaults to https://learningdevelopmentstudy.github.io so printed & shared QR codes
 * always resolve to the permanent public domain (while preserving any subpath when
 * already running on learningdevelopmentstudy.github.io).
 */
export function buildReadOnlyReportUrl(
  studyId: string,
  options?: BuildReadOnlyUrlOptions
): string {
  const hasWindow = typeof window !== 'undefined' && Boolean(window.location?.origin);
  const currentHost = hasWindow ? window.location.hostname : '';
  const isOnGithubPages = currentHost === 'learningdevelopmentstudy.github.io';

  let baseOrigin = PUBLIC_GITHUB_PAGES_ORIGIN;
  let basePath = '/';

  if (options?.useCurrentOrigin && hasWindow) {
    baseOrigin = window.location.origin;
    basePath = window.location.pathname || '/';
  } else if (isOnGithubPages && hasWindow) {
    baseOrigin = window.location.origin;
    basePath = window.location.pathname || '/';
  }

  const url = new URL(basePath, baseOrigin);
  url.searchParams.set('view', 'readonly');
  url.searchParams.set('report', studyId);
  return url.toString();
}

/**
 * Extracts and validates the read-only report ID from the current browser URL.
 * Returns null if the current URL is not a direct read-only report link.
 */
export function parseReadOnlyReportIdFromUrl(): string | null {
  if (typeof window === 'undefined') return null;
  try {
    const params = new URLSearchParams(window.location.search);
    const view = params.get('view');
    const reportId = params.get('report')?.trim() ?? '';

    if (view === 'readonly' && SAFE_STUDY_ID_REGEX.test(reportId)) {
      return reportId;
    }

    // Fallback support for hash-based links (#readonly-report=<id>)
    const hash = window.location.hash || '';
    if (hash.startsWith('#readonly-report=')) {
      const hashId = decodeURIComponent(hash.slice('#readonly-report='.length)).trim();
      if (SAFE_STUDY_ID_REGEX.test(hashId)) {
        return hashId;
      }
    }
  } catch {
    return null;
  }
  return null;
}

/**
 * Updates browser address bar to point to the read-only view of a specific report
 * on the current origin (same-origin history pushState requirement).
 */
export function pushReadOnlyReportUrl(studyId: string): void {
  if (typeof window === 'undefined') return;
  try {
    const nextUrl = buildReadOnlyReportUrl(studyId, { useCurrentOrigin: true });
    window.history.pushState({ view: 'readonly', reportId: studyId }, '', nextUrl);
  } catch {
    // Ignore history API restrictions in sandboxed iframes
  }
}

/**
 * Clears read-only report query parameters from the browser address bar.
 */
export function clearReadOnlyReportUrl(): void {
  if (typeof window === 'undefined') return;
  try {
    const url = new URL(window.location.href);
    url.searchParams.delete('view');
    url.searchParams.delete('report');
    if (url.hash.startsWith('#readonly-report=')) {
      url.hash = '';
    }
    window.history.pushState({ view: 'app' }, '', url.toString());
  } catch {
    // Ignore history API restrictions in sandboxed iframes
  }
}

/**
 * Generates a crisp high-contrast PNG data URL for a report's unique QR code.
 */
export async function generateReportQrDataUrl(
  reportUrl: string,
  width = 320
): Promise<string> {
  return QRCode.toDataURL(reportUrl, {
    width,
    margin: 2,
    errorCorrectionLevel: 'M',
    color: {
      dark: '#000000',
      light: '#FFFFFF',
    },
  });
}

/**
 * Generates a high-resolution labeled QR card PNG suitable for branch bulletin boards
 * or attaching to email summaries, and triggers browser download.
 */
export async function downloadLabeledReportQrPng(options: {
  studyId: string;
  branchName: string;
  title: string;
  inspectionDate: string;
  reportUrl: string;
}): Promise<void> {
  const qrDataUrl = await generateReportQrDataUrl(options.reportUrl, 480);

  const canvas = document.createElement('canvas');
  const cardW = 600;
  const cardH = 740;
  canvas.width = cardW;
  canvas.height = cardH;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  // Crisp white card with formal black hairline border
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, cardW, cardH);

  ctx.strokeStyle = '#000000';
  ctx.lineWidth = 3;
  ctx.strokeRect(12, 12, cardW - 24, cardH - 24);

  // Formal top black banner
  ctx.fillStyle = '#000000';
  ctx.fillRect(12, 12, cardW - 24, 68);

  ctx.fillStyle = '#FFFFFF';
  ctx.font = 'bold 20px Helvetica, Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('JIANG NAN · SPEED OF SERVICE STUDY', cardW / 2, 46);

  ctx.fillStyle = '#E5E5E5';
  ctx.font = 'bold 12px Helvetica, Arial, sans-serif';
  ctx.fillText('VERIFIED COMPLETED REPORT · READ-ONLY ACCESS', cardW / 2, 66);

  // Branch & Report Title
  ctx.fillStyle = '#000000';
  ctx.font = 'bold 22px Helvetica, Arial, sans-serif';
  ctx.fillText(options.branchName.slice(0, 42), cardW / 2, 118);

  ctx.fillStyle = '#DC2626';
  ctx.font = 'bold 16px Helvetica, Arial, sans-serif';
  ctx.fillText(options.title.slice(0, 52), cardW / 2, 144);

  ctx.fillStyle = '#404040';
  ctx.font = '13px Helvetica, Arial, sans-serif';
  ctx.fillText(`Inspection Date: ${options.inspectionDate}`, cardW / 2, 168);

  // Draw QR Code centered inside a thin black frame
  const qrSize = 400;
  const qrX = (cardW - qrSize) / 2;
  const qrY = 190;

  await new Promise<void>((resolve) => {
    const img = new Image();
    img.onload = () => {
      ctx.drawImage(img, qrX, qrY, qrSize, qrSize);
      ctx.strokeStyle = '#000000';
      ctx.lineWidth = 1.5;
      ctx.strokeRect(qrX, qrY, qrSize, qrSize);
      resolve();
    };
    img.onerror = () => resolve();
    img.src = qrDataUrl;
  });

  // Footer verification details
  ctx.fillStyle = '#000000';
  ctx.font = 'bold 14px Helvetica, Arial, sans-serif';
  ctx.fillText('Scan QR code to view official read-only report', cardW / 2, 632);

  ctx.fillStyle = '#525252';
  ctx.font = '12px Courier New, monospace';
  ctx.fillText(`Report ID: ${options.studyId}`, cardW / 2, 660);

  ctx.fillStyle = '#737373';
  ctx.font = '11px Helvetica, Arial, sans-serif';
  ctx.fillText('LND Study Form No.: 1 · Revision No.: 0', cardW / 2, 696);

  const link = document.createElement('a');
  const branchSlug = options.branchName.toLowerCase().replace(/[^a-z0-9]+/g, '-');
  link.download = `jn-sos-qr-${branchSlug}-${options.studyId}.png`;
  link.href = canvas.toDataURL('image/png');
  link.click();
}
