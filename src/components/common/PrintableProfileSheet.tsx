import React from 'react';
import { createPortal } from 'react-dom';
import { FileText, Printer } from 'lucide-react';
import { useI18n } from '../../context/I18nContext';
import { AvatarThumb } from './AvatarThumb';
import { BrandLogo } from './BrandLogo';
import { exportToPdf } from '../../utils/exportUtils';
import { formatShamsiDate, todayShamsiISO } from '../../utils/date';
import type { ProfileFieldItem } from '../../utils/profileSheet';

interface ProfileSheetCardProps {
  sheetTitle: string;
  schoolName: string;
  yearName: string;
  firstName: string;
  fatherName: string;
  code: string;
  subtitle: string;
  statusLabel: string;
  photoSrc?: string;
  fields: ProfileFieldItem[];
  onPrint?: () => void;
  pdfFilename?: string;
  showPrintActions?: boolean;
}

export const ProfileSheetCard: React.FC<ProfileSheetCardProps> = ({
  sheetTitle,
  schoolName,
  yearName,
  firstName,
  fatherName,
  code,
  subtitle,
  statusLabel,
  photoSrc,
  fields,
  onPrint,
  pdfFilename,
  showPrintActions = false,
}) => {
  const { lang, dir, t, tri } = useI18n();
  const todayStr = formatShamsiDate(todayShamsiISO(), lang);

  const handleExportPdf = () => {
    exportToPdf({
      filename: `${pdfFilename || code}-${todayShamsiISO()}`,
      title: `${sheetTitle}: ${firstName} ${fatherName}`,
      subtitle,
      schoolName,
      yearName: yearName ? `${t.activeYear}: ${yearName}` : undefined,
      dateStr: todayStr,
      dir,
      headers: [tri('مشخصه', 'مشخصه', 'Field'), tri('معلومات', 'معلومات', 'Details')],
      rows: fields.map((f) => [f.label, f.value]),
    });
  };

  return (
    <div className="space-y-4">
      <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 bg-[#F3F7F6] px-5 py-4">
          <div className="flex items-center gap-3.5">
            <AvatarThumb
              src={photoSrc}
              firstName={firstName}
              fatherName={fatherName}
              size="lg"
            />
            <div className="space-y-0.5">
              <div className="text-[11px] font-medium text-teal-800">{schoolName}</div>
              <h3 className="text-base font-bold text-slate-900">
                {firstName} {fatherName}
              </h3>
              <p className="text-xs text-slate-600">
                <span className="font-mono-num font-medium">{code}</span>
                {subtitle ? ` · ${subtitle}` : ''}
              </p>
            </div>
          </div>

          <div className="flex flex-col items-end gap-2">
            <span className="text-xs font-semibold text-teal-800">
              {statusLabel}
            </span>
            {showPrintActions && (
              <div className="flex items-center gap-1.5 no-print">
                {onPrint && (
                  <button
                    type="button"
                    onClick={onPrint}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-800 hover:bg-teal-50 hover:border-teal-300 whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <Printer className="w-3.5 h-3.5 text-slate-600" />
                    <span>{t.print}</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={handleExportPdf}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-800 hover:bg-rose-50 hover:border-rose-300 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <FileText className="w-3.5 h-3.5 text-rose-600" />
                  <span>{t.exportPdf}</span>
                </button>
              </div>
            )}
          </div>
        </div>

        <dl className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 divide-y sm:divide-y-0 sm:gap-px bg-slate-100">
          {fields.map((item) => (
            <div key={item.label} className="bg-white px-4 py-3 space-y-1">
              <dt className="text-[11px] font-medium text-slate-500">{item.label}</dt>
              <dd
                className={`text-xs font-semibold text-slate-900 ${
                  item.mono ? 'font-mono-num' : ''
                }`}
              >
                {item.value || '—'}
              </dd>
            </div>
          ))}
        </dl>
      </div>
    </div>
  );
};

interface PrintableSheetPortalProps {
  open: boolean;
  sheetTitle: string;
  schoolName: string;
  yearName: string;
  firstName: string;
  fatherName: string;
  code: string;
  subtitle: string;
  statusLabel: string;
  photoSrc?: string;
  fields: ProfileFieldItem[];
}

export const PrintableSheetPortal: React.FC<PrintableSheetPortalProps> = ({
  open,
  sheetTitle,
  schoolName,
  yearName,
  firstName,
  fatherName,
  code,
  subtitle,
  statusLabel,
  photoSrc,
  fields,
}) => {
  const { lang, dir, t, tri } = useI18n();

  if (!open || typeof document === 'undefined') return null;

  const todayStr = formatShamsiDate(todayShamsiISO(), lang);
  const fieldPairs: [ProfileFieldItem, ProfileFieldItem | null][] = [];
  for (let i = 0; i < fields.length; i += 2) {
    fieldPairs.push([fields[i], fields[i + 1] ?? null]);
  }

  return createPortal(
    <div
      dir={dir}
      data-testid="individual-print-sheet"
      className="print-sheet-portal single-page-sheet hidden print:block bg-white text-slate-900"
      style={{
        width: '100%',
        maxHeight: '280mm',
        overflow: 'hidden',
        padding: '4mm 5mm',
        boxSizing: 'border-box',
        pageBreakInside: 'avoid',
        breakInside: 'avoid',
      }}
    >
      <style>{`@page { size: A4 portrait; margin: 8mm; }`}</style>

      <div className="border-b-2 border-teal-800 pb-2.5 mb-3 flex items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <BrandLogo size={40} variant="full" title={t.appName} className="rounded bg-white" />
          <div>
            <div className="text-xs font-bold text-teal-800">
              {schoolName} <span className="text-slate-400 font-normal">·</span>{' '}
              <span className="text-[11px] font-semibold text-slate-700">{t.appName}</span>
            </div>
            <h1 className="text-base font-bold text-slate-900 mt-0.5">{sheetTitle}</h1>
            <div className="text-[11px] text-slate-600 mt-0.5">
              {t.activeYear}: {yearName || '—'} · {t.date}: {todayStr}
            </div>
          </div>
        </div>
        <AvatarThumb
          src={photoSrc}
          firstName={firstName}
          fatherName={fatherName}
          size="md"
        />
      </div>

      <div className="mb-3 flex items-center justify-between border border-slate-300 rounded-lg px-3.5 py-2 bg-slate-50">
        <div>
          <div className="text-sm font-bold text-slate-900">
            {firstName} {fatherName}
          </div>
          <div className="text-[11px] text-slate-600 mt-0.5">
            {code} {subtitle ? `· ${subtitle}` : ''}
          </div>
        </div>
        <div className="text-xs font-semibold text-teal-800">{statusLabel}</div>
      </div>

      <table className="w-full border-collapse text-[11px] leading-snug">
        <tbody>
          {fieldPairs.map(([left, right]) => (
            <tr key={left.label} className="border-b border-slate-200">
              <th className="w-[18%] bg-slate-50 px-2.5 py-1.5 text-start font-semibold text-slate-700 border border-slate-200">
                {left.label}
              </th>
              <td
                className={`w-[32%] px-2.5 py-1.5 text-slate-900 border border-slate-200 ${
                  left.mono ? 'font-mono-num' : ''
                }`}
              >
                {left.value || '—'}
              </td>
              {right ? (
                <>
                  <th className="w-[18%] bg-slate-50 px-2.5 py-1.5 text-start font-semibold text-slate-700 border border-slate-200">
                    {right.label}
                  </th>
                  <td
                    className={`w-[32%] px-2.5 py-1.5 text-slate-900 border border-slate-200 ${
                      right.mono ? 'font-mono-num' : ''
                    }`}
                  >
                    {right.value || '—'}
                  </td>
                </>
              ) : (
                <td colSpan={2} className="px-2.5 py-1.5 border border-slate-200 bg-white" />
              )}
            </tr>
          ))}
        </tbody>
      </table>

      <div className="mt-6 grid grid-cols-2 gap-8 text-[11px] text-slate-600 pt-3">
        <div className="border-t border-slate-400 pt-1.5 text-center">
          {tri('د مسؤل / مدیر لاسلیک', 'امضای مسئول / مدیر', 'Principal / Admin Signature')}
        </div>
        <div className="border-t border-slate-400 pt-1.5 text-center">
          {tri('د ثبت کوونکي لاسلیک او مهر', 'امضا و مهر ثبت‌کننده', 'Registrar Signature & Stamp')}
        </div>
      </div>
    </div>,
    document.body,
  );
};
