import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import { MEASURES } from '../data/measures';
import {
  computeMedianMs,
  formatDuration,
  type MeasureDefinition,
  type ReportSignatories,
  type ServiceMeasurement,
  type ShiftLabel,
  type SignatoryEntry,
} from '../types/measurement';
import { generateReportQrDataUrl } from './qrReport';

export interface ReportPdfQrMeta {
  studyId: string;
  reportUrl: string;
}

// Master 6-Column Grid (Total = 182mm on A4 Portrait with 14mm left/right margins)
// Col 0: 30mm (x: 14 -> 44)   | Logo / MEASURE# / CODE
// Col 1: 26mm (x: 44 -> 70)   | Date of Inspection label (Col 0+1 = 56mm) / TIME
// Col 2: 22mm (x: 70 -> 92)   | PAX / MEASURE NAME (Col 1+2 = 48mm)
// Col 3: 42mm (x: 92 -> 134)  | Speed of Service (Col 1+2+3 = 90mm) / SAMPLES
// Col 4: 34mm (x: 134 -> 168) | LND Study Form No. / FASTEST & SLOWEST
// Col 5: 28mm (x: 168 -> 196) | Form Value (1/0) / VALIDITY / AVERAGE TIME
// Note: REMARKS in Checklist spans Col 3 + Col 4 (42 + 34 = 76mm, x: 92 -> 168)

const PAGE_MARGIN = 14;
const TABLE_WIDTH = 182;
const HAIRLINE = 0.2;

const COL_W = [30, 26, 22, 42, 34, 28] as const;
const X0 = PAGE_MARGIN; // 14
const X1 = X0 + COL_W[0]; // 44
const X2 = X1 + COL_W[1]; // 70
const X3 = X2 + COL_W[2]; // 92
const X4 = X3 + COL_W[3]; // 134
const X5 = X4 + COL_W[4]; // 168
const X6 = X5 + COL_W[5]; // 196

async function loadLogoDataUrl(): Promise<string | null> {
  try {
    const res = await fetch(
      `${import.meta.env.BASE_URL}assets/aistudio/JN_LOGO_LANDSCAPE_25408581.png`
    );
    const blob = await res.blob();
    return new Promise((resolve) => {
      const reader = new FileReader();
      reader.onloadend = () => resolve(reader.result as string);
      reader.onerror = () => resolve(null);
      reader.readAsDataURL(blob);
    });
  } catch {
    return null;
  }
}

async function drawChecklistHeader(
  doc: jsPDF,
  branchName: string,
  shiftLabel: string,
  inspectedBy: string,
  subtitleText = "How it's measured?",
  inspectionDate?: string
): Promise<number> {
  const todayStr =
    inspectionDate?.trim() ||
    new Date().toLocaleDateString([], {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
    });

  const logoBase64 = await loadLogoDataUrl();

  // Slim, formal proportions matching reference sheet
  const topY = 12;
  const topH = 14;
  const metaY = topY + topH;
  const rowH = 5;
  const metaH = rowH * 4;

  // Subtle light-gray background on the 4 metadata label cells matching image_d5396259.png
  doc.setFillColor(242, 242, 242);
  doc.rect(X0, metaY, X2 - X0, metaH, 'F');

  // Crisp hairline grid lines (0.2mm black)
  doc.setDrawColor(0, 0, 0);
  doc.setLineWidth(HAIRLINE);

  // Outer perimeter of Header + Metadata Block
  doc.rect(X0, topY, TABLE_WIDTH, topH + metaH);

  // Vertical lines in Top Header Box aligned to Master Grid
  doc.line(X1, topY, X1, topY + topH);
  doc.line(X4, topY, X4, topY + topH);
  doc.line(X5, topY, X5, topY + topH);

  // Horizontal divider between LND Study Form No. and Revision No.
  doc.line(X4, topY + topH / 2, X6, topY + topH / 2);

  // Horizontal divider between Top Header Box and Metadata Rows
  doc.line(X0, metaY, X6, metaY);

  // Vertical divider in Metadata Rows at X2 (70mm) — matches right edge of TIME column
  doc.line(X2, metaY, X2, metaY + metaH);

  // Horizontal dividers for the 4 Metadata Rows
  doc.line(X0, metaY + rowH, X6, metaY + rowH);
  doc.line(X0, metaY + rowH * 2, X6, metaY + rowH * 2);
  doc.line(X0, metaY + rowH * 3, X6, metaY + rowH * 3);

  // Cell 1: JIANG NAN Logo (centered in 30mm cell X0..X1)
  if (logoBase64) {
    try {
      doc.addImage(logoBase64, 'PNG', X0 + 2.5, topY + 2.2, 25, 9.6);
    } catch {
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(9);
      doc.setTextColor(0, 0, 0);
      doc.text('JIANG NAN', (X0 + X1) / 2, topY + 8.5, { align: 'center' });
    }
  } else {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    doc.setTextColor(0, 0, 0);
    doc.text('JIANG NAN', (X0 + X1) / 2, topY + 8.5, { align: 'center' });
  }

  // Cell 2: Speed of Service (balanced formal size 11.5pt)
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11.5);
  doc.setTextColor(0, 0, 0);
  doc.text('Speed of Service', (X1 + X4) / 2, topY + 8.8, { align: 'center' });

  // Cell 3 & 4: LND Study Form No. & Revision No. (7.8pt)
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.8);
  doc.setTextColor(0, 0, 0);
  doc.text('LND Study Form No.:', X5 - 2, topY + 4.8, { align: 'right' });
  doc.text('Revision No.:', X5 - 2, topY + 11.8, { align: 'right' });

  doc.setFont('helvetica', 'normal');
  doc.text('1', X5 + 2.5, topY + 4.8);
  doc.text('0', X5 + 2.5, topY + 11.8);

  // Metadata Labels (7.8pt bold) & Values (7.8pt regular)
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.8);
  doc.setTextColor(0, 0, 0);
  doc.text('Date of Inspection:', X0 + 2, metaY + 3.5);
  doc.text('Store Location:', X0 + 2, metaY + rowH + 3.5);
  doc.text('Time of Inspection:', X0 + 2, metaY + rowH * 2 + 3.5);
  doc.text('Inspected By:', X0 + 2, metaY + rowH * 3 + 3.5);

  doc.setFont('helvetica', 'normal');
  doc.setTextColor(0, 0, 0);
  doc.text(todayStr, X2 + 2.5, metaY + 3.5);
  doc.text(branchName || 'All Branches', X2 + 2.5, metaY + rowH + 3.5);
  doc.text(
    shiftLabel === 'ALL' ? 'All Shifts' : `${shiftLabel} Shift`,
    X2 + 2.5,
    metaY + rowH * 2 + 3.5
  );
  doc.text(inspectedBy || '—', X2 + 2.5, metaY + rowH * 3 + 3.5);

  // Clean unboxed italic sub-label on the paper margin (matching image_d5396259.png)
  const subY = metaY + metaH;
  doc.setFont('helvetica', 'italic');
  doc.setFontSize(7.8);
  doc.setTextColor(0, 0, 0);
  doc.text(subtitleText, X0, subY + 4.5);

  return subY + 6.2;
}

function getLastTableY(doc: jsPDF, fallbackY: number): number {
  const withTable = doc as jsPDF & { lastAutoTable?: { finalY?: number } };
  return withTable.lastAutoTable?.finalY ?? fallbackY;
}

function drawSignatoryCellContent(
  doc: jsPDF,
  entry: SignatoryEntry | undefined,
  colLeftX: number,
  colW: number,
  row1Y: number,
  row2Y: number,
  fallbackName?: string,
  defaultDate?: string
) {
  const centerX = colLeftX + colW / 2;
  const resolvedName = (entry?.name?.trim() || fallbackName || '').trim();
  const resolvedDate = (entry?.date?.trim() || (resolvedName ? defaultDate || '' : '')).trim();
  const sigUrl = entry?.signatureDataUrl;

  // Draw digital signature image centered inside Row 2 above the name/date line
  if (sigUrl) {
    try {
      const maxImgW = colW - 10;
      const maxImgH = 11.5;
      // Signature canvas aspect ratio is 520:160 (3.25:1)
      let drawW = maxImgW;
      let drawH = drawW / 3.25;
      if (drawH > maxImgH) {
        drawH = maxImgH;
        drawW = drawH * 3.25;
      }
      const imgX = centerX - drawW / 2;
      const imgY = row1Y + 1.2 + (maxImgH - drawH) / 2;
      doc.addImage(sigUrl, 'PNG', imgX, imgY, drawW, drawH);
    } catch {
      // Ignore invalid image data URLs gracefully
    }
  }

  // Printed Name / Date centered cleanly near the bottom of Row 2
  const displayLine =
    resolvedName && resolvedDate
      ? `${resolvedName} / ${resolvedDate}`
      : resolvedName || resolvedDate;

  if (displayLine) {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.6);
    doc.setTextColor(0, 0, 0);
    doc.text(displayLine, centerX, row2Y - 1.6, { align: 'center' });
  }
}

function drawSignatureBox(
  doc: jsPDF,
  inspectedBy: string,
  signatories?: ReportSignatories,
  qrDataUrl?: string | null,
  qrStudyId?: string
) {
  const pageHeight = doc.internal.pageSize.getHeight();
  const todayStr = new Date().toLocaleDateString([], {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });

  // Slim, formal proportions matching image_b7e389cb.png
  const headerRowH = 5.5;
  const sigSpaceH = 18;
  const roleRowH = 8.5;
  const totalBoxH = headerRowH + sigSpaceH + roleRowH;
  const footerExtraH = qrDataUrl ? 19 : 7;

  let startY = getLastTableY(doc, 180) + 4;
  if (startY + totalBoxH + footerExtraH > pageHeight - 14) {
    doc.addPage();
    startY = 14;
  }

  const colW = TABLE_WIDTH / 3;
  const c1X = X0 + colW;
  const c2X = X0 + colW * 2;

  const row1Y = startY + headerRowH;
  const row2Y = row1Y + sigSpaceH;

  // Row 1 Shaded Header Background matching reference image_b7e389cb.png
  doc.setFillColor(217, 217, 217);
  doc.rect(X0, startY, TABLE_WIDTH, headerRowH, 'F');

  // Crisp hairline grid lines (3 equal columns, 3 rows)
  doc.setDrawColor(0, 0, 0);
  doc.setLineWidth(HAIRLINE);
  doc.rect(X0, startY, TABLE_WIDTH, totalBoxH);
  doc.line(c1X, startY, c1X, startY + totalBoxH);
  doc.line(c2X, startY, c2X, startY + totalBoxH);
  doc.line(X0, row1Y, X6, row1Y);
  doc.line(X0, row2Y, X6, row2Y);

  // Row 1: Centered Bold Headers (7.8pt)
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.8);
  doc.setTextColor(0, 0, 0);
  doc.text('Measured by:', X0 + colW / 2, startY + 3.8, { align: 'center' });
  doc.text('Noted and Approved by:', c1X + colW / 2, startY + 3.8, { align: 'center' });
  doc.text('Received by:', c2X + colW / 2, startY + 3.8, { align: 'center' });

  // Row 2: Digital Signatures + Bottom-Centered Printed Name / Date for all 3 columns
  const fallbackMeasuredName = inspectedBy && inspectedBy !== '—' ? inspectedBy : '';
  drawSignatoryCellContent(
    doc,
    signatories?.measuredBy,
    X0,
    colW,
    row1Y,
    row2Y,
    fallbackMeasuredName,
    todayStr
  );
  drawSignatoryCellContent(
    doc,
    signatories?.approvedBy,
    c1X,
    colW,
    row1Y,
    row2Y,
    '',
    todayStr
  );
  drawSignatoryCellContent(
    doc,
    signatories?.receivedBy,
    c2X,
    colW,
    row1Y,
    row2Y,
    '',
    todayStr
  );

  // Row 3: Full-Bordered Role / Title & "Signature over printed name / Date" Row (7.3pt regular)
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.3);
  doc.setTextColor(0, 0, 0);
  doc.text('Study Inspector', X0 + colW / 2, row2Y + 3.5, { align: 'center' });
  doc.text('Signature over printed name / Date', X0 + colW / 2, row2Y + 6.8, {
    align: 'center',
  });

  doc.text('Learning and Development Manager', c1X + colW / 2, row2Y + 3.5, {
    align: 'center',
  });
  doc.text('Signature over printed name / Date', c1X + colW / 2, row2Y + 6.8, {
    align: 'center',
  });

  doc.text('Manager on Duty', c2X + colW / 2, row2Y + 3.5, { align: 'center' });
  doc.text('Signature over printed name / Date', c2X + colW / 2, row2Y + 6.8, {
    align: 'center',
  });

  // CC: JHT/ECC below bottom-left corner of signature box
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.5);
  doc.setTextColor(0, 0, 0);
  doc.text('CC: JHT/ECC', X0, startY + totalBoxH + 4.5);

  // Unique Verification QR Code block for Completed Reports (bottom-right)
  if (qrDataUrl && qrStudyId) {
    const qrBoxW = 62;
    const qrBoxH = 16;
    const qrBoxX = X6 - qrBoxW;
    const qrBoxY = startY + totalBoxH + 2;
    const qrImgSize = 13.4;

    doc.setFillColor(255, 255, 255);
    doc.setDrawColor(0, 0, 0);
    doc.setLineWidth(HAIRLINE);
    doc.rect(qrBoxX, qrBoxY, qrBoxW, qrBoxH, 'FD');

    try {
      doc.addImage(qrDataUrl, 'PNG', qrBoxX + 1.3, qrBoxY + 1.3, qrImgSize, qrImgSize);
    } catch {
      // Ignore malformed data URLs gracefully
    }

    const textX = qrBoxX + qrImgSize + 3.2;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.6);
    doc.setTextColor(0, 0, 0);
    doc.text('VERIFIED READ-ONLY REPORT', textX, qrBoxY + 5);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.1);
    doc.setTextColor(60, 60, 60);
    doc.text('Scan QR to open official report', textX, qrBoxY + 9);

    doc.setFont('courier', 'normal');
    doc.setFontSize(5.7);
    doc.setTextColor(80, 80, 80);
    const shortId = qrStudyId.length > 26 ? `${qrStudyId.slice(0, 26)}...` : qrStudyId;
    doc.text(`ID: ${shortId}`, textX, qrBoxY + 13);
  }
}

function addPageFooters(doc: jsPDF, branchName: string) {
  const pageCount = doc.getNumberOfPages();
  const pageHeight = doc.internal.pageSize.getHeight();
  const displayBranch = branchName || 'All Branches';

  for (let i = 1; i <= pageCount; i++) {
    doc.setPage(i);
    doc.setDrawColor(0, 0, 0);
    doc.setLineWidth(HAIRLINE);
    doc.line(X0, pageHeight - 11, X6, pageHeight - 11);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.3);
    doc.setTextColor(0, 0, 0);
    doc.text(`Speed Of Service Study - ${displayBranch}`, X0, pageHeight - 7);
    doc.text(`Page ${i} of ${pageCount}`, X6, pageHeight - 7, {
      align: 'right',
    });
  }
}

function buildMeasureSectionRows(
  measure: MeasureDefinition,
  items: ServiceMeasurement[],
  minBlankRows = 5
): (string | { content: string; colSpan?: number; styles?: Record<string, unknown> })[][] {
  const rows: (string | { content: string; colSpan?: number; styles?: Record<string, unknown> })[][] = [];

  // Only measure VALID times when calculating average
  const validItems = items.filter((r) => r.isValid);
  const validCount = validItems.length;
  const validTotalMs = validItems.reduce((acc, r) => acc + r.durationMs, 0);
  const avgMs = validCount > 0 ? Math.round(validTotalMs / validCount) : 0;
  const avgLabel = validCount > 0 ? `AVERAGE TIME: ${formatDuration(avgMs)}` : 'AVERAGE TIME: —';

  // Slim formal section banner row spanning all 5 checklist columns
  rows.push([
    {
      content: `${measure.name.toUpperCase()}   (${avgLabel})`,
      colSpan: 5,
      styles: {
        fillColor: [235, 235, 235],
        textColor: [0, 0, 0],
        fontStyle: 'bold',
        halign: 'center',
        cellPadding: 1.3,
      },
    },
  ]);

  const ordered = [...items].reverse();
  const totalSlots = Math.max(minBlankRows, ordered.length);

  for (let idx = 0; idx < totalSlots; idx++) {
    const item = ordered[idx];
    const measureNo = idx === 0 || item ? `${measure.code}#${idx + 1}` : '';

    if (item) {
      const validDisplay = item.isValid ? 'VALID' : 'INVALID';
      rows.push([
        measureNo,
        formatDuration(item.durationMs),
        item.pax || '1',
        item.notes || '',
        {
          content: validDisplay,
          styles: {
            textColor: item.isValid ? [0, 0, 0] : [220, 38, 38],
            fontStyle: item.isValid ? 'normal' : 'bold',
            halign: 'center',
          },
        },
      ]);
    } else {
      rows.push([measureNo, '', '', '', '']);
    }
  }

  // Slim Per-Measure Average Row
  rows.push([
    {
      content: 'Average Time',
      styles: {
        fillColor: [250, 250, 250],
        textColor: [0, 0, 0],
        fontStyle: 'bold',
        halign: 'center',
      },
    },
    {
      content: validCount > 0 ? formatDuration(avgMs) : '—',
      styles: {
        fillColor: [250, 250, 250],
        textColor: [220, 38, 38],
        fontStyle: 'bold',
        halign: 'center',
      },
    },
    {
      content: String(validCount),
      styles: {
        fillColor: [250, 250, 250],
        textColor: [0, 0, 0],
        halign: 'center',
      },
    },
    {
      content: `Based on ${validCount} valid ${validCount === 1 ? 'measurement' : 'measurements'}`,
      styles: {
        fillColor: [250, 250, 250],
        textColor: [0, 0, 0],
        halign: 'left',
      },
    },
    {
      content: `${validCount} / ${items.length} Valid`,
      styles: {
        fillColor: [250, 250, 250],
        textColor: [0, 0, 0],
        halign: 'center',
      },
    },
  ]);

  return rows;
}

/**
 * Draws crisp hairline white vertical cell dividers inside dark-filled header/footer rows
 * so column grid boxes remain visible without heavy lines.
 */
function drawWhiteDividersOnDarkCells(doc: jsPDF, data: any, lastColIndex: number) {
  const fill = data.cell?.styles?.fillColor;
  const isDarkCell =
    Array.isArray(fill) &&
    ((fill[0] <= 65 && fill[1] <= 65 && fill[2] <= 65) ||
      (fill[0] === 220 && fill[1] === 38 && fill[2] === 38));

  if (isDarkCell) {
    const colSpan = data.cell.colSpan || 1;
    const endCol = data.column.index + colSpan - 1;
    const { x, y, width, height } = data.cell;

    if (endCol < lastColIndex) {
      doc.setDrawColor(200, 200, 200);
      doc.setLineWidth(HAIRLINE);
      doc.line(x + width, y, x + width, y + height);
    }

    doc.setDrawColor(0, 0, 0);
    doc.setLineWidth(HAIRLINE);
    if (data.column.index === 0) {
      doc.line(x, y, x, y + height);
    }
    if (endCol === lastColIndex) {
      doc.line(x + width, y, x + width, y + height);
    }
    doc.line(x, y, x + width, y);
    doc.line(x, y + height, x + width, y + height);
  }
}

function drawSummaryTable(doc: jsPDF, records: ServiceMeasurement[], startY: number) {
  const summaryRows: (string | { content: string; colSpan?: number; styles?: Record<string, unknown> })[][] =
    MEASURES.map((m) => {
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

      return [
        `${String(m.order).padStart(2, '0')}. ${m.code}`,
        m.name,
        `${validCount} Valid / ${invalidCount} Invalid (${count})`,
        validCount > 0
          ? `${formatDuration(minMs)} / ${formatDuration(maxMs)} (Med: ${formatDuration(medianMs)})`
          : '—',
        {
          content: validCount > 0 ? formatDuration(avgMs) : '—',
          styles: {
            textColor: validCount > 0 ? [220, 38, 38] : [0, 0, 0],
            fontStyle: 'bold',
            halign: 'center',
          },
        },
      ];
    });

  const totalCount = records.length;
  const validRecords = records.filter((r) => r.isValid);
  const totalValid = validRecords.length;
  const totalInvalid = totalCount - totalValid;
  const totalValidDurationMs = validRecords.reduce((acc, r) => acc + r.durationMs, 0);
  const overallAvgMs = totalValid > 0 ? Math.round(totalValidDurationMs / totalValid) : 0;

  summaryRows.push([
    {
      content: 'Overall Study Summary (Valid Times Only)',
      colSpan: 2,
      styles: {
        fillColor: [235, 235, 235],
        textColor: [0, 0, 0],
        fontStyle: 'bold',
        halign: 'right',
      },
    },
    {
      content: `${totalValid} Valid / ${totalInvalid} Invalid (${totalCount})`,
      styles: {
        fillColor: [235, 235, 235],
        textColor: [0, 0, 0],
        fontStyle: 'bold',
        halign: 'center',
      },
    },
    {
      content: '—',
      styles: {
        fillColor: [235, 235, 235],
        textColor: [0, 0, 0],
        halign: 'center',
      },
    },
    {
      content: totalValid > 0 ? formatDuration(overallAvgMs) : '—',
      styles: {
        fillColor: [235, 235, 235],
        textColor: [220, 38, 38],
        fontStyle: 'bold',
        halign: 'center',
      },
    },
  ]);

  autoTable(doc, {
    startY,
    margin: { left: PAGE_MARGIN, right: PAGE_MARGIN },
    tableWidth: TABLE_WIDTH,
    theme: 'grid',
    styles: {
      fontSize: 7.6,
      cellPadding: 1.4,
      textColor: [0, 0, 0],
      lineColor: [0, 0, 0],
      lineWidth: HAIRLINE,
      valign: 'middle',
    },
    headStyles: {
      fillColor: [58, 58, 58],
      textColor: [255, 255, 255],
      fontStyle: 'bold',
      halign: 'center',
      cellPadding: 1.5,
      lineColor: [0, 0, 0],
      lineWidth: HAIRLINE,
    },
    head: [
      [
        'CODE',
        'MEASURE NAME',
        'VALID / INVALID (TOTAL)',
        'FASTEST / SLOWEST (MEDIAN)',
        'AVERAGE TIME',
      ],
    ],
    body: summaryRows as any,
    columnStyles: {
      0: { cellWidth: 30, halign: 'center' },
      1: { cellWidth: 48 },
      2: { cellWidth: 42, halign: 'center' },
      3: { cellWidth: 34, halign: 'center' },
      4: { cellWidth: 28, halign: 'center', fontStyle: 'bold' },
    },
    didDrawCell: (data) => {
      drawWhiteDividersOnDarkCells(doc, data, 4);
    },
  });
}

function drawChecklistTable(
  doc: jsPDF,
  tableRows: (string | { content: string; colSpan?: number; styles?: Record<string, unknown> })[][],
  startY: number
) {
  autoTable(doc, {
    startY,
    margin: { left: PAGE_MARGIN, right: PAGE_MARGIN },
    tableWidth: TABLE_WIDTH,
    theme: 'grid',
    styles: {
      fontSize: 7.6,
      cellPadding: 1.35,
      textColor: [0, 0, 0],
      lineColor: [0, 0, 0],
      lineWidth: HAIRLINE,
      valign: 'middle',
    },
    headStyles: {
      fillColor: [58, 58, 58],
      textColor: [255, 255, 255],
      fontStyle: 'bold',
      halign: 'center',
      cellPadding: 1.5,
      lineColor: [0, 0, 0],
      lineWidth: HAIRLINE,
    },
    head: [['MEASURE#', 'TIME', 'PAX', 'REMARKS', 'VALIDITY']],
    body: tableRows as any,
    columnStyles: {
      0: { cellWidth: 30, halign: 'center' },
      1: { cellWidth: 26, halign: 'center' },
      2: { cellWidth: 22, halign: 'center' },
      3: { cellWidth: 76 },
      4: { cellWidth: 28, halign: 'center' },
    },
    didDrawCell: (data) => {
      drawWhiteDividersOnDarkCells(doc, data, 4);
    },
  });
}

async function resolveQrDataUrl(qrMeta?: ReportPdfQrMeta): Promise<string | null> {
  if (!qrMeta?.reportUrl) return null;
  try {
    return await generateReportQrDataUrl(qrMeta.reportUrl, 240);
  } catch {
    return null;
  }
}

export async function exportSummaryOnlyPdf(
  records: ServiceMeasurement[],
  shiftFilter: 'ALL' | ShiftLabel,
  branchName: string,
  inspectedBy: string,
  signatories?: ReportSignatories,
  inspectionDate?: string,
  qrMeta?: ReportPdfQrMeta
) {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const headerInspector = signatories?.measuredBy.name.trim() || inspectedBy;
  const qrDataUrl = await resolveQrDataUrl(qrMeta);
  const tableStartY = await drawChecklistHeader(
    doc,
    branchName,
    shiftFilter,
    headerInspector,
    'Executive Summary — Average Time per Measure (Valid Submissions Only)',
    inspectionDate
  );

  drawSummaryTable(doc, records, tableStartY);
  drawSignatureBox(doc, headerInspector, signatories, qrDataUrl, qrMeta?.studyId);

  addPageFooters(doc, branchName);
  const dateTag = new Date().toISOString().slice(0, 10);
  const branchSlug = (branchName || 'all-branches').toLowerCase().replace(/\s+/g, '-');
  doc.save(`jn-sos-summary-${branchSlug}-${dateTag}.pdf`);
}

export async function exportSingleMeasurePdf(
  measure: MeasureDefinition,
  items: ServiceMeasurement[],
  shiftFilter: 'ALL' | ShiftLabel,
  branchName: string,
  inspectedBy: string,
  signatories?: ReportSignatories,
  inspectionDate?: string,
  qrMeta?: ReportPdfQrMeta
) {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const headerInspector = signatories?.measuredBy.name.trim() || inspectedBy;
  const qrDataUrl = await resolveQrDataUrl(qrMeta);
  const tableStartY = await drawChecklistHeader(
    doc,
    branchName,
    shiftFilter,
    headerInspector,
    "How it's measured?",
    inspectionDate
  );

  const tableRows = buildMeasureSectionRows(measure, items, 5);
  drawChecklistTable(doc, tableRows, tableStartY);

  drawSignatureBox(doc, headerInspector, signatories, qrDataUrl, qrMeta?.studyId);
  addPageFooters(doc, branchName);
  const dateTag = new Date().toISOString().slice(0, 10);
  const branchSlug = (branchName || 'all-branches').toLowerCase().replace(/\s+/g, '-');
  doc.save(`jn-sos-checklist-${branchSlug}-${measure.key.toLowerCase()}-${dateTag}.pdf`);
}

export async function exportAllMeasuresPdf(
  records: ServiceMeasurement[],
  shiftFilter: 'ALL' | ShiftLabel,
  branchName: string,
  inspectedBy: string,
  signatories?: ReportSignatories,
  inspectionDate?: string,
  qrMeta?: ReportPdfQrMeta
) {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const headerInspector = signatories?.measuredBy.name.trim() || inspectedBy;
  const qrDataUrl = await resolveQrDataUrl(qrMeta);

  // Page 1: Dedicated Summary Page with Average Time for each measure (Valid times only)
  const summaryStartY = await drawChecklistHeader(
    doc,
    branchName,
    shiftFilter,
    headerInspector,
    'Executive Summary — Average Time per Measure (Valid Submissions Only)',
    inspectionDate
  );
  drawSummaryTable(doc, records, summaryStartY);
  drawSignatureBox(doc, headerInspector, signatories, qrDataUrl, qrMeta?.studyId);

  // Page 2+: Detailed Checklist Table
  doc.addPage();
  const checklistStartY = await drawChecklistHeader(
    doc,
    branchName,
    shiftFilter,
    headerInspector,
    "How it's measured?",
    inspectionDate
  );

  const tableRows: (string | { content: string; colSpan?: number; styles?: Record<string, unknown> })[][] = [];

  for (const measure of MEASURES) {
    const measureItems = records.filter((r) => r.measureKey === measure.key);
    const sectionRows = buildMeasureSectionRows(measure, measureItems, 5);
    tableRows.push(...sectionRows);
  }

  drawChecklistTable(doc, tableRows, checklistStartY);
  drawSignatureBox(doc, headerInspector, signatories, qrDataUrl, qrMeta?.studyId);

  addPageFooters(doc, branchName);
  const dateTag = new Date().toISOString().slice(0, 10);
  const branchSlug = (branchName || 'all-branches').toLowerCase().replace(/\s+/g, '-');
  doc.save(`jn-sos-complete-checklist-${branchSlug}-${dateTag}.pdf`);
}
