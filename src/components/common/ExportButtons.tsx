import React from 'react';
import { FileSpreadsheet, FileText, Printer } from 'lucide-react';
import { useDatabase } from '../../context/DatabaseContext';
import { useI18n } from '../../context/I18nContext';
import { formatShamsiDate, todayShamsiISO } from '../../utils/date';
import {
  exportMultiSheetExcel,
  exportToExcel,
  exportToPdf,
  triggerPrint,
  type CellValue,
} from '../../utils/exportUtils';

interface ExportButtonsProps {
  title: string;
  filename: string;
  headers: string[];
  rows: CellValue[][];
  extraSheets?: {
    sheetName: string;
    headers: string[];
    rows: CellValue[][];
  }[];
  subtitle?: string;
  onPrint?: () => void;
}

export const ExportButtons: React.FC<ExportButtonsProps> = ({
  title,
  filename,
  headers,
  rows,
  extraSheets,
  subtitle,
  onPrint,
}) => {
  const { db, activeYearId, userAccess } = useDatabase();
  const { lang, dir, t } = useI18n();

  if (!userAccess.restrictions.canExport) {
    return null;
  }

  const schoolName = db?.schools[0]?.Name || t.appName;
  const yearName = db?.schoolYears.find((y) => y.Id === activeYearId)?.YearName || '';
  const todayStr = formatShamsiDate(todayShamsiISO(), lang);
  const datedFile = `${filename}-${todayShamsiISO()}`;

  const handleExcel = () => {
    if (extraSheets && extraSheets.length > 0) {
      exportMultiSheetExcel({
        filename: datedFile,
        rtl: dir === 'rtl',
        sheets: [{ sheetName: title, headers, rows }, ...extraSheets],
      });
      return;
    }
    exportToExcel({
      filename: datedFile,
      sheetName: title,
      headers,
      rows,
      rtl: dir === 'rtl',
      title: `${schoolName} — ${title}`,
      subtitle: [yearName ? `${t.activeYear}: ${yearName}` : '', todayStr, subtitle]
        .filter(Boolean)
        .join(' · '),
    });
  };

  const handlePdf = () => {
    exportToPdf({
      filename: datedFile,
      title,
      subtitle,
      schoolName,
      yearName: yearName ? `${t.activeYear}: ${yearName}` : undefined,
      dateStr: todayStr,
      dir,
      headers,
      rows,
    });
  };

  const btnClass =
    'inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-teal-50/70 hover:text-teal-900 hover:border-teal-300 transition-colors whitespace-nowrap shrink-0 cursor-pointer';

  return (
    <div className="inline-flex items-center gap-1.5 no-print" role="group" aria-label={t.exportActions}>
      <button
        type="button"
        onClick={onPrint || triggerPrint}
        data-testid="export-print-btn"
        className={btnClass}
      >
        <Printer className="w-3.5 h-3.5 text-slate-600" />
        <span>{t.print}</span>
      </button>
      <button
        type="button"
        onClick={handlePdf}
        data-testid="export-pdf-btn"
        className={btnClass}
      >
        <FileText className="w-3.5 h-3.5 text-rose-600" />
        <span>{t.exportPdf}</span>
      </button>
      <button
        type="button"
        onClick={handleExcel}
        data-testid="export-excel-btn"
        className={btnClass}
      >
        <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-700" />
        <span>{t.exportExcel}</span>
      </button>
    </div>
  );
};
