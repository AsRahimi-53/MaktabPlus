import React, { useMemo, useRef, useState } from 'react';
import * as XLSX from 'xlsx';
import {
  AlertCircle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Download,
  FileSpreadsheet,
  Upload,
} from 'lucide-react';
import { useDatabase } from '../../context/DatabaseContext';
import { useI18n } from '../../context/I18nContext';
import { Modal } from './Modal';
import { StatusText } from './StatusText';
import { exportMultiSheetExcel } from '../../utils/exportUtils';
import {
  applyImportToDatabase,
  buildTemplateWorkbookSheets,
  getImportSchema,
  parseAndValidateImportRows,
  type ImportEntityKind,
  type ParsedImportResult,
} from '../../logic/excelImport';

interface ExcelImportModalProps {
  open: boolean;
  onClose: () => void;
  kind: ImportEntityKind;
  onImported?: (count: number) => void;
}

export const ExcelImportModal: React.FC<ExcelImportModalProps> = ({
  open,
  onClose,
  kind,
  onImported,
}) => {
  const { db, activeYearId, updateDb } = useDatabase();
  const { lang, dir, tri } = useI18n();
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [fileName, setFileName] = useState<string>('');
  const [parseError, setParseError] = useState<string>('');
  const [parsed, setParsed] = useState<ParsedImportResult | null>(null);
  const [committedCount, setCommittedCount] = useState<number | null>(null);
  const [showSchema, setShowSchema] = useState<boolean>(true);
  const [isDragging, setIsDragging] = useState<boolean>(false);

  const schema = useMemo(() => getImportSchema(kind), [kind]);

  const resetState = () => {
    setFileName('');
    setParseError('');
    setParsed(null);
    setCommittedCount(null);
    setShowSchema(true);
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  const handleClose = () => {
    resetState();
    onClose();
  };

  const handleDownloadTemplate = () => {
    const tpl = buildTemplateWorkbookSheets(kind, lang);
    exportMultiSheetExcel({
      filename: tpl.filename,
      rtl: dir === 'rtl',
      sheets: tpl.sheets,
    });
  };

  const processFile = async (file: File | undefined) => {
    if (!file || !db) return;
    setParseError('');
    setCommittedCount(null);
    setFileName(file.name);

    try {
      const buffer = await file.arrayBuffer();
      const workbook = XLSX.read(buffer, { type: 'array', cellDates: false });
      const firstSheetName = workbook.SheetNames[0];
      if (!firstSheetName) {
        setParsed(null);
        setParseError(
          tri(
            'په اکسل فایل کې کومه پاڼه (Sheet) ونه موندل شوه.',
            'در فایل اکسل هیچ صفحه‌ای یافت نشد.',
            'No worksheet found inside the Excel file.',
          ),
        );
        return;
      }

      const worksheet = workbook.Sheets[firstSheetName];
      const rawRows = XLSX.utils.sheet_to_json<Record<string, unknown>>(worksheet, {
        defval: '',
      });

      if (rawRows.length === 0) {
        setParsed(null);
        setParseError(
          tri(
            'فایل خالي دی یا د ستونونو سرلیکونه سم نه دي.',
            'فایل خالی است یا عناوین ستون‌ها درست نیست.',
            'The uploaded worksheet is empty or has no data rows.',
          ),
        );
        return;
      }

      const result = parseAndValidateImportRows(kind, rawRows, db, activeYearId, lang);
      if (result.totalRows === 0) {
        setParsed(null);
        setParseError(
          tri(
            'هیڅ د اعتبار وړ ستون ونه پېژندل شو. مهرباني وکړئ نمونه اکسل فایل وکاروئ.',
            'هیچ ستون معتبری شناسایی نشد. لطفا از فایل نمونه استفاده کنید.',
            'No matching columns detected. Please use the downloadable Excel template.',
          ),
        );
        return;
      }

      setParsed(result);
      setShowSchema(false);
    } catch (err) {
      console.error('Excel import parse error:', err);
      setParsed(null);
      setParseError(
        tri(
          'د اکسل فایل په لوستلو کې ستونزه رامنځته شوه. ډاډ ترلاسه کړئ چې فایل معتبر (.xlsx, .xls, .csv) دی.',
          'در خواندن فایل اکسل مشکل پیش آمد. لطفا فایل معتبر (.xlsx, .xls, .csv) انتخاب کنید.',
          'Failed to parse Excel file. Please ensure it is a valid .xlsx, .xls, or .csv file.',
        ),
      );
    }
  };

  const handleCommit = () => {
    if (!parsed || parsed.readyCount === 0) return;
    const count = parsed.readyCount;
    updateDb(
      (prev) => applyImportToDatabase(prev, parsed),
      {
        action: 'IMPORT_EXCEL',
        module: kind,
        recordId: `${kind}-${count}`,
        details: `Imported ${count} ${kind} record(s) from ${fileName || 'Excel'}`,
      },
    );
    setCommittedCount(count);
    setParsed(null);
    if (fileInputRef.current) fileInputRef.current.value = '';
    onImported?.(count);
  };

  if (!db) return null;

  return (
    <Modal
      open={open}
      onClose={handleClose}
      title={schema.title[lang]}
      size="xl"
    >
      <div className="space-y-4">
        {/* Step 1: Download Template + Upload Dropzone */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-3">
          <div className="lg:col-span-5 rounded-xl border border-teal-200/80 bg-teal-50/40 p-4 flex flex-col justify-between gap-3">
            <div className="space-y-1.5">
              <div className="flex items-center gap-2 text-xs font-semibold text-teal-900">
                <FileSpreadsheet className="w-4 h-4 text-teal-700 shrink-0" />
                <span>
                  {tri(
                    '۱. د اکسل نمونه فایل ډاونلوډ کړئ',
                    '۱. فایل نمونه اکسل را دانلود کنید',
                    '1. Download Excel Template',
                  )}
                </span>
              </div>
              <p className="text-[11px] text-slate-600 leading-relaxed">
                {tri(
                  'لومړی نمونه اکسل فایل ډاونلوډ کړئ، خپل معلومات پکې ولیکئ او بېرته یې دلته اپلوډ کړئ. پښتو، دري او انګلیسي سرلیکونه په اتومات ډول پېژندل کېږي.',
                  'ابتدا فایل نمونه را دانلود کرده، معلومات خود را در آن وارد و سپس اینجا آپلود کنید. عناوین پشتو، دری و انگلیسی به صورت خودکار شناسایی می‌شوند.',
                  'Download the formatted template, fill in your records, and upload it here. Pashto, Dari, and English headers are matched automatically.',
                )}
              </p>
            </div>
            <button
              type="button"
              onClick={handleDownloadTemplate}
              data-testid="excel-download-template-btn"
              className="inline-flex items-center justify-center gap-2 rounded-lg bg-teal-700 px-3.5 py-2 text-xs font-medium text-white hover:bg-teal-800 transition-colors cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              <span>
                {tri(
                  'د نمونه اکسل فایل ډاونلوډ',
                  'دانلود فایل نمونه اکسل',
                  'Download Excel Template',
                )}
              </span>
            </button>
          </div>

          <div
            onDragOver={(e) => {
              e.preventDefault();
              setIsDragging(true);
            }}
            onDragLeave={() => setIsDragging(false)}
            onDrop={(e) => {
              e.preventDefault();
              setIsDragging(false);
              const f = e.dataTransfer.files?.[0];
              void processFile(f);
            }}
            className={`lg:col-span-7 rounded-xl border-2 border-dashed p-4 flex flex-col items-center justify-center text-center gap-2.5 transition-colors ${
              isDragging
                ? 'border-teal-600 bg-teal-50/70'
                : 'border-slate-300 bg-slate-50/50 hover:border-teal-400'
            }`}
          >
            <Upload className="w-6 h-6 text-teal-700" />
            <div className="space-y-1">
              <p className="text-xs font-semibold text-slate-800">
                {tri(
                  '۲. چمتو شوی اکسل فایل (.xlsx / .xls / .csv) انتخاب کړئ',
                  '۲. فایل اکسل تکمیل‌شده (.xlsx / .xls / .csv) را انتخاب کنید',
                  '2. Select or drop filled Excel file (.xlsx / .xls / .csv)',
                )}
              </p>
              {fileName ? (
                <p className="text-[11px] font-medium text-teal-800" data-testid="excel-selected-filename">
                  {tri('انتخاب شوی فایل:', 'فایل انتخاب‌شده:', 'Selected file:')} {fileName}
                </p>
              ) : (
                <p className="text-[11px] text-slate-500">
                  {tri(
                    'له واردولو مخکې ټول ریکارډونه کتل کېږي او تکراري کوډونه په نښه کېږي.',
                    'قبل از ثبت نهایی، تمام سطرها بررسی و موارد تکراری مشخص می‌شوند.',
                    'All rows are validated and duplicates highlighted before saving.',
                  )}
                </p>
              )}
            </div>
            <input
              ref={fileInputRef}
              type="file"
              accept=".xlsx,.xls,.csv"
              data-testid="excel-file-input"
              onChange={(e) => void processFile(e.target.files?.[0])}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              data-testid="excel-choose-file-btn"
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-4 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 cursor-pointer"
            >
              <Upload className="w-3.5 h-3.5" />
              <span>{tri('د فایل انتخاب', 'انتخاب فایل', 'Choose File')}</span>
            </button>
          </div>
        </div>

        {/* Success Notice */}
        {committedCount !== null && (
          <div
            data-testid="excel-import-success"
            className="flex items-center justify-between gap-3 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs text-emerald-900"
          >
            <div className="flex items-center gap-2 font-medium">
              <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
              <span>
                {tri(
                  `${committedCount} ریکارډونه په بریالیتوب سره سیسټم ته وارد او ثبت شول.`,
                  `${committedCount} ریکارد با موفقیت در سیستم وارد و ثبت شد.`,
                  `${committedCount} record(s) imported and saved successfully.`,
                )}
              </span>
            </div>
            <button
              type="button"
              onClick={handleClose}
              className="rounded-lg bg-emerald-700 px-3 py-1.5 text-[11px] font-medium text-white hover:bg-emerald-800 cursor-pointer"
            >
              {tri('تایید او تړل', 'تائید و بستن', 'Done')}
            </button>
          </div>
        )}

        {/* Parse Error Notice */}
        {parseError && (
          <div
            data-testid="excel-import-error"
            className="flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-medium text-rose-800"
          >
            <AlertCircle className="w-4 h-4 text-rose-700 shrink-0" />
            <span>{parseError}</span>
          </div>
        )}

        {/* Preview Table when file is parsed */}
        {parsed && (
          <div className="space-y-3" data-testid="excel-preview-section">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
              <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2">
                <p className="text-[11px] text-slate-500">
                  {tri('ټول قطارونه', 'کل سطرها', 'Total Rows')}
                </p>
                <p className="text-base font-bold text-slate-900 font-mono-num" data-testid="import-total-count">
                  {parsed.totalRows}
                </p>
              </div>
              <div className="rounded-lg border border-emerald-200 bg-emerald-50/60 px-3 py-2">
                <p className="text-[11px] text-emerald-800">
                  {tri('د ثبت لپاره چمتو', 'آماده ثبت', 'Ready to Import')}
                </p>
                <p className="text-base font-bold text-emerald-800 font-mono-num" data-testid="import-ready-count">
                  {parsed.readyCount}
                </p>
              </div>
              <div className="rounded-lg border border-amber-200 bg-amber-50/60 px-3 py-2">
                <p className="text-[11px] text-amber-800">
                  {tri('تکراري (رد شوي)', 'تکراری (صرف‌نظر)', 'Duplicates')}
                </p>
                <p className="text-base font-bold text-amber-800 font-mono-num" data-testid="import-dup-count">
                  {parsed.duplicateCount}
                </p>
              </div>
              <div className="rounded-lg border border-rose-200 bg-rose-50/60 px-3 py-2">
                <p className="text-[11px] text-rose-800">
                  {tri('تېروتنې / نیمګړي', 'خطا / ناقص', 'Errors')}
                </p>
                <p className="text-base font-bold text-rose-800 font-mono-num" data-testid="import-err-count">
                  {parsed.errorCount}
                </p>
              </div>
            </div>

            <div className="max-h-60 overflow-auto rounded-xl border border-slate-200">
              <table className="w-full text-start border-collapse">
                <thead className="sticky top-0 bg-slate-100 text-[11px] font-semibold text-slate-700 border-b border-slate-200">
                  <tr>
                    <th className="py-2 px-3 text-start">#</th>
                    <th className="py-2 px-3 text-start">
                      {tri('د معلوماتو لنډیز', 'خلاصه معلومات', 'Record Summary')}
                    </th>
                    <th className="py-2 px-3 text-start">
                      {tri('حالت', 'وضعیت', 'Status')}
                    </th>
                    <th className="py-2 px-3 text-start">
                      {tri('تفصیل / یادونه', 'جزئیات / پیام', 'Message')}
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-xs">
                  {parsed.rows.map((row) => (
                    <tr
                      key={row.rowNumber}
                      className={
                        row.status === 'ready'
                          ? 'bg-white'
                          : row.status === 'duplicate'
                            ? 'bg-amber-50/40'
                            : 'bg-rose-50/40'
                      }
                    >
                      <td className="py-2 px-3 font-mono-num text-slate-600">{row.rowNumber}</td>
                      <td className="py-2 px-3 text-slate-900 font-medium">
                        {row.displaySummary.filter(Boolean).join(' · ')}
                      </td>
                      <td className="py-2 px-3">
                        <StatusText
                          label={
                            row.status === 'ready'
                              ? tri('چمتو', 'آماده', 'Ready')
                              : row.status === 'duplicate'
                                ? tri('تکراري', 'تکراری', 'Duplicate')
                                : tri('تېروتنه', 'خطا', 'Error')
                          }
                          tone={
                            row.status === 'ready'
                              ? 'success'
                              : row.status === 'duplicate'
                                ? 'warning'
                                : 'danger'
                          }
                        />
                      </td>
                      <td className="py-2 px-3 text-[11px] text-slate-600">
                        {row.message || tri('د ثبت لپاره سم دی', 'معتبر و آماده ثبت', 'Valid record')}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* Collapsible Excel Structure Guide Table */}
        <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
          <button
            type="button"
            onClick={() => setShowSchema((s) => !s)}
            className="w-full flex items-center justify-between px-4 py-2.5 bg-slate-50 hover:bg-slate-100 text-xs font-semibold text-slate-800 cursor-pointer"
          >
            <span>
              {tri(
                `د اکسل فایل جوړښت او اړین ستونونه (${schema.columns.length} ستونونه)`,
                `ساختار فایل اکسل و ستون‌های لازم (${schema.columns.length} ستون)`,
                `Excel File Structure (${schema.columns.length} columns)`,
              )}
            </span>
            {showSchema ? (
              <ChevronUp className="w-4 h-4 text-slate-500" />
            ) : (
              <ChevronDown className="w-4 h-4 text-slate-500" />
            )}
          </button>

          {showSchema && (
            <div className="max-h-56 overflow-auto border-t border-slate-200">
              <table className="w-full text-start border-collapse">
                <thead className="sticky top-0 bg-slate-50 text-[11px] font-semibold text-slate-600 border-b border-slate-200">
                  <tr>
                    <th className="py-2 px-3 text-start">
                      {tri('د ستون سرلیک', 'عنوان ستون', 'Column Header')}
                    </th>
                    <th className="py-2 px-3 text-start">
                      {tri('اړتیا', 'الزام', 'Required')}
                    </th>
                    <th className="py-2 px-3 text-start">
                      {tri('نمونه', 'نمونه', 'Sample')}
                    </th>
                    <th className="py-2 px-3 text-start">
                      {tri('بڼه او لارښوونه', 'فرمت و راهنما', 'Format')}
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-[11px]">
                  {schema.columns.map((col) => (
                    <tr key={col.key} className="hover:bg-slate-50/70">
                      <td className="py-1.5 px-3 font-semibold text-slate-900">
                        {col.headers[lang]}
                      </td>
                      <td className="py-1.5 px-3">
                        <StatusText
                          label={
                            col.required
                              ? tri('لازمي', 'الزامی', 'Required')
                              : tri('اختیاري', 'اختیاری', 'Optional')
                          }
                          tone={col.required ? 'danger' : 'neutral'}
                        />
                      </td>
                      <td className="py-1.5 px-3 text-slate-700">
                        {String(col.sample1[lang])}
                      </td>
                      <td className="py-1.5 px-3 text-slate-500">{col.formatHint[lang]}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* Footer Actions */}
        <div className="flex flex-wrap items-center justify-end gap-2 pt-2 border-t border-slate-100">
          <button
            type="button"
            onClick={handleClose}
            className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
          >
            {tri('تړل', 'بستن', 'Close')}
          </button>
          <button
            type="button"
            disabled={!parsed || parsed.readyCount === 0}
            onClick={handleCommit}
            data-testid="excel-commit-import-btn"
            className="inline-flex items-center gap-1.5 rounded-lg bg-teal-700 px-4 py-2 text-xs font-medium text-white hover:bg-teal-800 disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer"
          >
            <Upload className="w-3.5 h-3.5" />
            <span>
              {tri(
                `سیسټم ته واردول (${parsed?.readyCount ?? 0})`,
                `وارد کردن به سیستم (${parsed?.readyCount ?? 0})`,
                `Import Ready Rows (${parsed?.readyCount ?? 0})`,
              )}
            </span>
          </button>
        </div>
      </div>
    </Modal>
  );
};

interface ExcelImportButtonProps {
  kind: ImportEntityKind;
  onImported?: (count: number) => void;
}

export const ExcelImportButton: React.FC<ExcelImportButtonProps> = ({ kind, onImported }) => {
  const { canMutateNow } = useDatabase();
  const { tri } = useI18n();
  const [open, setOpen] = useState(false);

  if (!canMutateNow(undefined, 'create')) {
    return null;
  }

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        data-testid={`excel-import-btn-${kind}`}
        className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-600/40 bg-emerald-50/70 px-3 py-2 text-xs font-medium text-emerald-900 hover:bg-emerald-100/80 transition-colors whitespace-nowrap shrink-0 cursor-pointer no-print"
      >
        <Upload className="w-3.5 h-3.5 text-emerald-700" />
        <span>{tri('له اکسل واردول', 'وارد کردن اکسل', 'Import Excel')}</span>
      </button>
      <ExcelImportModal
        open={open}
        onClose={() => setOpen(false)}
        kind={kind}
        onImported={onImported}
      />
    </>
  );
};
