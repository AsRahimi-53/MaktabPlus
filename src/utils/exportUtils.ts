import * as XLSX from 'xlsx';
import { jsPDF } from 'jspdf';

export type CellValue = string | number | boolean | undefined | null;

export interface ExcelExportOptions {
  filename: string;
  sheetName: string;
  headers: string[];
  rows: CellValue[][];
  rtl?: boolean;
  title?: string;
  subtitle?: string;
}

export interface MultiSheetExcelOptions {
  filename: string;
  rtl?: boolean;
  sheets: {
    sheetName: string;
    headers: string[];
    rows: CellValue[][];
  }[];
}

export interface PdfExportOptions {
  filename: string;
  title: string;
  subtitle?: string;
  schoolName?: string;
  yearName?: string;
  dateStr?: string;
  dir: 'rtl' | 'ltr';
  headers: string[];
  rows: CellValue[][];
}

function normalizeCell(val: CellValue): string | number {
  if (val === null || val === undefined) return '';
  if (typeof val === 'boolean') return val ? '✓' : '—';
  if (typeof val === 'number') return val;
  return String(val);
}

function buildWorksheet(
  headers: string[],
  rows: CellValue[][],
  title?: string,
  subtitle?: string,
): XLSX.WorkSheet {
  const aoa: (string | number)[][] = [];
  if (title) aoa.push([title]);
  if (subtitle) aoa.push([subtitle]);
  if (title || subtitle) aoa.push([]);
  aoa.push(headers);
  for (const row of rows) {
    aoa.push(row.map(normalizeCell));
  }
  const ws = XLSX.utils.aoa_to_sheet(aoa);
  ws['!cols'] = headers.map((h, colIdx) => {
    let maxLen = h.length;
    for (const r of rows) {
      const len = String(normalizeCell(r[colIdx])).length;
      if (len > maxLen) maxLen = len;
    }
    return { wch: Math.min(48, Math.max(12, maxLen + 4)) };
  });
  return ws;
}

export function exportToExcel(options: ExcelExportOptions): void {
  const wb = XLSX.utils.book_new();
  const safeSheet = options.sheetName.slice(0, 31).replace(/[\\/?*[\]]/g, '-') || 'Report';
  const ws = buildWorksheet(options.headers, options.rows, options.title, options.subtitle);
  XLSX.utils.book_append_sheet(wb, ws, safeSheet);
  wb.Workbook = { Views: [{ RTL: Boolean(options.rtl) }] };
  const fileName = options.filename.endsWith('.xlsx') ? options.filename : `${options.filename}.xlsx`;
  XLSX.writeFile(wb, fileName);
}

export function exportMultiSheetExcel(options: MultiSheetExcelOptions): void {
  const wb = XLSX.utils.book_new();
  options.sheets.forEach((sh, index) => {
    const safeName =
      sh.sheetName.slice(0, 31).replace(/[\\/?*[\]]/g, '-') || `Sheet-${index + 1}`;
    const ws = buildWorksheet(sh.headers, sh.rows);
    XLSX.utils.book_append_sheet(wb, ws, safeName);
  });
  wb.Workbook = { Views: [{ RTL: Boolean(options.rtl) }] };
  const fileName = options.filename.endsWith('.xlsx') ? options.filename : `${options.filename}.xlsx`;
  XLSX.writeFile(wb, fileName);
}

function fitCanvasText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
): string {
  if (ctx.measureText(text).width <= maxWidth) return text;
  let trimmed = text;
  while (trimmed.length > 1 && ctx.measureText(`${trimmed}…`).width > maxWidth) {
    trimmed = trimmed.slice(0, -1);
  }
  return `${trimmed}…`;
}

export function exportToPdf(options: PdfExportOptions): void {
  const isLandscape = options.headers.length > 5;
  const pageWidthPx = isLandscape ? 1122 : 794;
  const pageHeightPx = isLandscape ? 794 : 1122;
  const margin = 40;
  const contentWidth = pageWidthPx - margin * 2;
  const headerHeight = 96;
  const tableHeaderHeight = 34;
  const rowHeight = 28;
  const footerHeight = 32;
  const maxBodyBottom = pageHeightPx - margin - footerHeight;

  const colCount = Math.max(1, options.headers.length);
  const colWidth = contentWidth / colCount;

  // Prepare rows (guarantee at least 1 placeholder row if empty)
  const safeRows: string[][] =
    options.rows.length > 0
      ? options.rows.map((r) => options.headers.map((_, idx) => String(normalizeCell(r[idx]))))
      : [options.headers.map((_, idx) => (idx === 0 ? '—' : ''))];

  const rowsPerPage = Math.max(
    1,
    Math.floor((maxBodyBottom - (margin + headerHeight + tableHeaderHeight)) / rowHeight),
  );
  const totalPages = Math.max(1, Math.ceil(safeRows.length / rowsPerPage));

  const doc = new jsPDF({
    orientation: isLandscape ? 'landscape' : 'portrait',
    unit: 'pt',
    format: 'a4',
  });
  const pdfW = doc.internal.pageSize.getWidth();
  const pdfH = doc.internal.pageSize.getHeight();

  const fontStack = "'Vazirmatn', 'Plus Jakarta Sans', system-ui, sans-serif";
  const isRtl = options.dir === 'rtl';

  for (let pageIdx = 0; pageIdx < totalPages; pageIdx += 1) {
    const canvas = document.createElement('canvas');
    const scale = 2;
    canvas.width = pageWidthPx * scale;
    canvas.height = pageHeightPx * scale;
    const ctx = canvas.getContext('2d');
    if (!ctx) continue;

    ctx.scale(scale, scale);
    ctx.direction = options.dir;

    // White page background
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, pageWidthPx, pageHeightPx);

    // Header band
    ctx.fillStyle = '#F0FDFA';
    ctx.fillRect(margin, margin, contentWidth, 74);
    ctx.strokeStyle = '#99F6E4';
    ctx.lineWidth = 1;
    ctx.strokeRect(margin, margin, contentWidth, 74);

    const anchorX = isRtl ? pageWidthPx - margin - 16 : margin + 16;
    const oppositeX = isRtl ? margin + 16 : pageWidthPx - margin - 16;

    ctx.fillStyle = '#0F766E';
    ctx.font = `600 12px ${fontStack}`;
    ctx.textAlign = isRtl ? 'right' : 'left';
    ctx.textBaseline = 'top';
    ctx.fillText(options.schoolName || 'MaktabPlus', anchorX, margin + 12);

    ctx.fillStyle = '#0F172A';
    ctx.font = `700 17px ${fontStack}`;
    ctx.fillText(options.title, anchorX, margin + 32);

    const metaParts = [options.yearName, options.dateStr, options.subtitle].filter(Boolean);
    if (metaParts.length > 0) {
      ctx.fillStyle = '#475569';
      ctx.font = `500 11px ${fontStack}`;
      ctx.textAlign = isRtl ? 'left' : 'right';
      ctx.fillText(metaParts.join('  ·  '), oppositeX, margin + 14);
    }

    // Table header
    const tableTop = margin + headerHeight;
    ctx.fillStyle = '#0F766E';
    ctx.fillRect(margin, tableTop, contentWidth, tableHeaderHeight);

    ctx.fillStyle = '#FFFFFF';
    ctx.font = `600 11px ${fontStack}`;
    ctx.textBaseline = 'middle';

    for (let c = 0; c < colCount; c += 1) {
      const visualIdx = isRtl ? colCount - 1 - c : c;
      const cellX = margin + visualIdx * colWidth;
      ctx.textAlign = isRtl ? 'right' : 'left';
      const textX = isRtl ? cellX + colWidth - 8 : cellX + 8;
      const label = fitCanvasText(ctx, options.headers[c], colWidth - 16);
      ctx.fillText(label, textX, tableTop + tableHeaderHeight / 2);
    }

    // Table rows for current page
    const pageRows = safeRows.slice(pageIdx * rowsPerPage, (pageIdx + 1) * rowsPerPage);
    pageRows.forEach((row, rIdx) => {
      const rowY = tableTop + tableHeaderHeight + rIdx * rowHeight;
      ctx.fillStyle = rIdx % 2 === 1 ? '#F8FAFC' : '#FFFFFF';
      ctx.fillRect(margin, rowY, contentWidth, rowHeight);

      ctx.strokeStyle = '#E2E8F0';
      ctx.lineWidth = 0.75;
      ctx.beginPath();
      ctx.moveTo(margin, rowY + rowHeight);
      ctx.lineTo(margin + contentWidth, rowY + rowHeight);
      ctx.stroke();

      ctx.fillStyle = '#1E293B';
      ctx.font = `400 11px ${fontStack}`;
      ctx.textBaseline = 'middle';

      for (let c = 0; c < colCount; c += 1) {
        const visualIdx = isRtl ? colCount - 1 - c : c;
        const cellX = margin + visualIdx * colWidth;
        ctx.textAlign = isRtl ? 'right' : 'left';
        const textX = isRtl ? cellX + colWidth - 8 : cellX + 8;
        const cellText = fitCanvasText(ctx, row[c] || '', colWidth - 16);
        ctx.fillText(cellText, textX, rowY + rowHeight / 2);
      }
    });

    // Outer table border
    const drawnTableHeight = tableHeaderHeight + pageRows.length * rowHeight;
    ctx.strokeStyle = '#CBD5E1';
    ctx.lineWidth = 1;
    ctx.strokeRect(margin, tableTop, contentWidth, drawnTableHeight);

    // Footer page number
    ctx.fillStyle = '#64748B';
    ctx.font = `500 10px ${fontStack}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'bottom';
    ctx.fillText(`${pageIdx + 1} / ${totalPages}`, pageWidthPx / 2, pageHeightPx - 16);

    const imgData = canvas.toDataURL('image/png');
    if (pageIdx > 0) doc.addPage();
    doc.addImage(imgData, 'PNG', 0, 0, pdfW, pdfH, undefined, 'FAST');
  }

  const fileName = options.filename.endsWith('.pdf') ? options.filename : `${options.filename}.pdf`;
  doc.save(fileName);
}

export function triggerPrint(): void {
  if (typeof window !== 'undefined' && typeof window.print === 'function') {
    window.print();
  }
}
