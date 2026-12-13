import React, { useEffect, useMemo, useState } from 'react';
import { FileText, Printer, Search } from 'lucide-react';
import { useDatabase } from '../../context/DatabaseContext';
import { useI18n } from '../../context/I18nContext';
import { inputClassName, selectInlineClassName } from '../common/FormField';
import { ExportButtons } from '../common/ExportButtons';
import { Modal } from '../common/Modal';
import { EmptyState, StatusText } from '../common/StatusText';
import { StudentReportCardPrintPortal } from '../students/StudentReportCardPrintPortal';
import {
  buildClassFinalResults,
  buildStudentAcademicDossier,
  type FinalVerdict,
  type StudentFinalResultRow,
} from '../../logic/grades';
import { formatClassSectionLabel } from '../../logic/classLabels';
import { formatShamsiDate, todayShamsiISO } from '../../utils/date';
import { exportToPdf } from '../../utils/exportUtils';
import { getFinalVerdictLabel } from '../../utils/labels';

export const FinalResultsTab: React.FC = () => {
  const { db, activeYearId } = useDatabase();
  const { lang, dir, t, tri } = useI18n();

  const yearClassSections = useMemo(
    () => db?.classSections.filter((cs) => cs.SchoolYearId === activeYearId) || [],
    [db, activeYearId],
  );

  const [selectedClassSectionId, setSelectedClassSectionId] = useState(
    yearClassSections[0]?.Id || '',
  );
  const [search, setSearch] = useState('');
  const [verdictFilter, setVerdictFilter] = useState<'ALL' | FinalVerdict>('ALL');
  const [reportCardStudentId, setReportCardStudentId] = useState<string | null>(null);
  const [printingReportCardStudentId, setPrintingReportCardStudentId] = useState<string | null>(null);

  useEffect(() => {
    if (!printingReportCardStudentId || typeof window === 'undefined') return;
    document.body.dataset.printReportCard = 'true';
    const clear = () => {
      delete document.body.dataset.printReportCard;
      setPrintingReportCardStudentId(null);
    };
    let timer: ReturnType<typeof setTimeout> | undefined;
    const raf = window.requestAnimationFrame(() => {
      window.requestAnimationFrame(() => {
        if (typeof window.print === 'function') window.print();
        timer = setTimeout(clear, 1400);
      });
    });
    window.addEventListener('afterprint', clear);
    return () => {
      window.cancelAnimationFrame(raf);
      if (timer) clearTimeout(timer);
      window.removeEventListener('afterprint', clear);
      delete document.body.dataset.printReportCard;
    };
  }, [printingReportCardStudentId]);

  const effectiveClassSectionId =
    yearClassSections.some((cs) => cs.Id === selectedClassSectionId)
      ? selectedClassSectionId
      : yearClassSections[0]?.Id || '';

  const matrix = useMemo(() => {
    if (!db || !effectiveClassSectionId) {
      return { subjects: [], rows: [] as StudentFinalResultRow[] };
    }
    return buildClassFinalResults(db, activeYearId, effectiveClassSectionId);
  }, [db, activeYearId, effectiveClassSectionId]);

  if (!db) return null;

  const school = db.schools[0];
  const activeYearName = db.schoolYears.find((y) => y.Id === activeYearId)?.YearName || '';

  const getCsLabel = (csId: string) => {
    const cs = db.classSections.find((c) => c.Id === csId);
    return formatClassSectionLabel(cs, db.classes, db.sections);
  };

  const q = search.trim().toLowerCase();
  const filteredRows = matrix.rows.filter((row) => {
    const matchVerdict = verdictFilter === 'ALL' || row.verdict === verdictFilter;
    const matchSearch =
      !q ||
      row.fullName.toLowerCase().includes(q) ||
      row.studentCode.toLowerCase().includes(q);
    return matchVerdict && matchSearch;
  });

  const passCount = matrix.rows.filter((r) => r.verdict === 'Pass').length;
  const conditionalCount = matrix.rows.filter((r) => r.verdict === 'Conditional').length;
  const repeatCount = matrix.rows.filter((r) => r.verdict === 'Repeat').length;

  const verdictTone = (v: FinalVerdict) => {
    if (v === 'Pass') return 'success';
    if (v === 'Conditional') return 'warning';
    if (v === 'Repeat') return 'danger';
    return 'neutral';
  };

  const reportCardRow = reportCardStudentId
    ? matrix.rows.find((r) => r.studentId === reportCardStudentId) || null
    : null;

  const printingStudent = printingReportCardStudentId
    ? db.students.find((s) => s.Id === printingReportCardStudentId) || null
    : null;
  const printingDossier = printingStudent
    ? buildStudentAcademicDossier(db, printingStudent.Id, activeYearId)
    : null;

  const handleDownloadReportCardPdf = (row: StudentFinalResultRow) => {
    exportToPdf({
      filename: `report-card-${row.studentCode}-${todayShamsiISO()}`,
      title: `${tri('د زده‌کوونکي رسمي اطلاع‌نامه', 'اطلاع‌نامه رسمی شاگرد', 'Official Student Report Card')}: ${row.fullName}`,
      subtitle: `${row.studentCode} · ${row.className} · ${getFinalVerdictLabel(row.verdict, lang)} (${row.averagePercentage}%)`,
      schoolName: school?.Name || t.appName,
      yearName: activeYearName ? `${t.activeYear}: ${activeYearName}` : undefined,
      dateStr: formatShamsiDate(todayShamsiISO(), lang),
      dir,
      headers: [
        tri('مضمون', 'مضمون', 'Subject'),
        tri('څلورنیم (۴۰)', 'چهارونیم (۴۰)', 'Midterm (40)'),
        tri('کلنۍ (۶۰)', 'سالانه (۶۰)', 'Final (60)'),
        tri('مجموعه (۱۰۰)', 'مجموع (۱۰۰)', 'Combined (100)'),
        tri('نتیجه', 'نتیجه', 'Status'),
      ],
      rows: [
        ...row.subjectResults.map((sr) => [
          sr.subjectName,
          sr.hasMidterm ? sr.midtermTotal : '—',
          sr.hasFinal ? sr.finalTotal : '—',
          sr.hasMidterm || sr.hasFinal ? sr.combinedTotal : '—',
          sr.status === 'Pass'
            ? tri('کامیاب', 'کامیاب', 'Pass')
            : sr.status === 'Fail'
              ? tri('تر ۴۰ کم', 'زیر ۴۰', 'Below 40')
              : tri('بې نمرې', 'بدون نمره', 'Pending'),
        ]),
        [
          tri('عمومي مجموعه / اوسط', 'مجموع عمومی / اوسط', 'Grand Total / Avg'),
          row.midtermSum,
          row.finalSum,
          `${row.grandTotal} / ${row.maxGrandTotal}`,
          `${row.averagePercentage}% · ${getFinalVerdictLabel(row.verdict, lang)}`,
        ],
      ],
    });
  };

  const exportHeaders = [
    t.code,
    t.name,
    ...matrix.subjects.map((sub) => `${sub.Name} (۴۰+۶۰=۱۰۰)`),
    tri('د څلورنیم مجموعه', 'مجموع چهارونیم ماهه', 'Midterm Sum'),
    tri('د کلنۍ مجموعه', 'مجموع سالانه', 'Final Sum'),
    tri('عمومي مجموعه', 'مجموع عمومی', 'Grand Total'),
    tri('اوسط٪', 'اوسط٪', 'Avg %'),
    tri('تر ۴۰ کم', 'زیر ۴۰', 'Failed (<40)'),
    tri('وروستۍ پایله', 'نتیجه نهایی', 'Final Result'),
  ];

  const exportRows = filteredRows.map((row) => [
    row.studentCode,
    row.fullName,
    ...row.subjectResults.map((sr) =>
      sr.hasMidterm || sr.hasFinal
        ? `${sr.midtermTotal}+${sr.finalTotal}=${sr.combinedTotal}`
        : '—',
    ),
    row.midtermSum,
    row.finalSum,
    row.grandTotal,
    row.gradedSubjectCount > 0 ? `${row.averagePercentage}%` : '—',
    row.failedSubjectCount,
    getFinalVerdictLabel(row.verdict, lang),
  ]);

  return (
    <div className="space-y-4" data-testid="final-results-tab">
      {/* Toolbar: Class selection + search + verdict filter + export */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-4">
        <div className="flex flex-wrap items-center gap-3 flex-1 min-w-0">
          <div className="flex flex-col gap-1 w-full sm:w-auto sm:min-w-[180px]">
            <label
              htmlFor="final-result-class-select"
              className="text-[11px] font-medium text-slate-500"
            >
              {tri('ټولګی او شعبه', 'صنف و شعبه', 'Class Section')}
            </label>
            <select
              id="final-result-class-select"
              value={effectiveClassSectionId}
              onChange={(e) => setSelectedClassSectionId(e.target.value)}
              className={`${selectInlineClassName} w-full`}
            >
              {yearClassSections.map((cs) => (
                <option key={cs.Id} value={cs.Id}>
                  {getCsLabel(cs.Id)}
                </option>
              ))}
            </select>
          </div>

          <div className="flex flex-col gap-1 w-full sm:w-auto sm:flex-1 sm:min-w-[180px] sm:max-w-xs">
            <label
              htmlFor="final-result-search"
              className="text-[11px] font-medium text-slate-500"
            >
              {tri('د زده کوونکي لټون', 'جستجوی شاگرد', 'Search Student')}
            </label>
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute top-1/2 -translate-y-1/2 start-3 pointer-events-none" />
              <input
                id="final-result-search"
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={t.searchPlaceholder}
                className={`${inputClassName} ps-9`}
              />
            </div>
          </div>

          <div className="flex flex-col gap-1 w-full sm:w-auto sm:min-w-[160px]">
            <label
              htmlFor="final-result-verdict-filter"
              className="text-[11px] font-medium text-slate-500"
            >
              {tri('د پایلې حالت', 'حالت نتیجه', 'Verdict Filter')}
            </label>
            <select
              id="final-result-verdict-filter"
              value={verdictFilter}
              onChange={(e) => setVerdictFilter(e.target.value as 'ALL' | FinalVerdict)}
              className={`${selectInlineClassName} w-full`}
            >
              <option value="ALL">{t.all}</option>
              <option value="Pass">{getFinalVerdictLabel('Pass', lang)}</option>
              <option value="Conditional">{getFinalVerdictLabel('Conditional', lang)}</option>
              <option value="Repeat">{getFinalVerdictLabel('Repeat', lang)}</option>
              <option value="Pending">{getFinalVerdictLabel('Pending', lang)}</option>
            </select>
          </div>
        </div>

        <ExportButtons
          title={`${tri('وروستۍ پایله', 'نتیجه نهایی', 'Final Result')} — ${getCsLabel(effectiveClassSectionId)} (${activeYearName})`}
          filename={`final-results-${effectiveClassSectionId || 'all'}`}
          headers={exportHeaders}
          rows={exportRows}
        />
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="rounded-xl border border-slate-200 bg-white p-3.5">
          <div className="text-[11px] text-slate-500">
            {tri('د ټولګي زده کوونکي', 'شاگردان صنف', 'Class Students')}
          </div>
          <div className="mt-1 text-xl font-bold font-mono-num text-slate-900 tabular-nums">
            {matrix.rows.length}
          </div>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-3.5">
          <div className="text-[11px] text-slate-500">
            {tri('بریالي (ټول مضامین ۴۰ او پورته)', 'کامیاب (تمام مضامین ۴۰ و بالاتر)', 'Passed (All >= 40)')}
          </div>
          <div className="mt-1 text-xl font-bold font-mono-num text-emerald-700 tabular-nums">
            {passCount}
          </div>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-3.5">
          <div className="text-[11px] text-slate-500">
            {tri('مشروط (۱–۳ مضامین تر ۴۰ کم)', 'مشروط (۱–۳ مضمون زیر ۴۰)', 'Conditional (1–3 < 40)')}
          </div>
          <div className="mt-1 text-xl font-bold font-mono-num text-amber-700 tabular-nums">
            {conditionalCount}
          </div>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-3.5">
          <div className="text-[11px] text-slate-500">
            {tri('ټولګي تکرار (تر ۳ زیات تر ۴۰ کم)', 'تکرار صنف (بیش از ۳ زیر ۴۰)', 'Repeat (> 3 < 40)')}
          </div>
          <div className="mt-1 text-xl font-bold font-mono-num text-red-700 tabular-nums">
            {repeatCount}
          </div>
        </div>
      </div>

      {/* Rule Clarification Strip */}
      <div className="rounded-xl border border-slate-200 bg-slate-50/80 px-4 py-2.5 text-xs text-slate-600 flex flex-wrap items-center gap-x-4 gap-y-1">
        <span className="font-semibold text-slate-800">
          {tri('د وروستۍ پایلې معیار (۱۰۰ نمرې):', 'معیار نتیجه نهایی (۱۰۰ نمره):', 'Annual Rule (100 Marks):')}
        </span>
        <span>
          {tri('څلورنیم میاشتنۍ (۴۰) او کلنۍ (۶۰) = ۱۰۰', 'چهارونیم ماهه (۴۰) و سالانه (۶۰) = ۱۰۰', 'Midterm (40) + Final (60) = 100')}
        </span>
        <span aria-hidden="true">·</span>
        <span className="text-emerald-800">{tri('ټول مضامین ۴۰ او پورته: بریالی', 'تمام مضامین ۴۰ و بالاتر: کامیاب', 'All >= 40: Passed')}</span>
        <span aria-hidden="true">·</span>
        <span className="text-amber-800">{tri('۱–۳ مضامین تر ۴۰ کم: مشروط', '۱–۳ مضمون زیر ۴۰: مشروط', '1–3 < 40: Conditional')}</span>
        <span aria-hidden="true">·</span>
        <span className="text-red-700">{tri('تر ۳ زیات مضامین تر ۴۰ کم: ټولګي تکرار', 'بیش از ۳ مضمون زیر ۴۰: تکرار صنف', '> 3 < 40: Repeat Class')}</span>
      </div>

      {/* Final Result Matrix Table */}
      <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
        {filteredRows.length === 0 ? (
          <EmptyState
            title={tri(
              'په دې ټولګي کې د وروستۍ پایلې لپاره زده کوونکی ونه موندل شو.',
              'شاگردی برای نتیجه نهایی در این صنف یافت نشد.',
              'No students found in this class for final results.',
            )}
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-start text-xs">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                <tr>
                  <th className="px-2.5 py-2.5 text-start font-semibold whitespace-nowrap">{t.code}</th>
                  <th className="px-2.5 py-2.5 text-start font-semibold whitespace-nowrap">{t.name}</th>
                  {matrix.subjects.map((sub) => (
                    <th key={sub.Id} className="px-2 py-2 text-center font-semibold border-s border-slate-200/70">
                      <div className="text-slate-900 leading-tight">{sub.Name}</div>
                      <div dir="ltr" className="text-[10px] font-normal text-slate-500 tabular-nums">
                        40 + 60
                      </div>
                    </th>
                  ))}
                  <th className="px-2 py-2.5 text-end font-semibold border-s border-slate-200 leading-tight">
                    <div>{tri('څلورنیم', 'چهارونیم', 'Mid')}</div>
                    <div className="text-[10px] font-normal text-slate-400">{tri('مجموعه', 'مجموع', 'Sum')}</div>
                  </th>
                  <th className="px-2 py-2.5 text-end font-semibold leading-tight">
                    <div>{tri('کلنۍ', 'سالانه', 'Final')}</div>
                    <div className="text-[10px] font-normal text-slate-400">{tri('مجموعه', 'مجموع', 'Sum')}</div>
                  </th>
                  <th className="px-2 py-2.5 text-end font-semibold leading-tight">
                    <div>{tri('عمومي', 'عمومی', 'Grand')}</div>
                    <div className="text-[10px] font-normal text-slate-400">{tri('مجموعه', 'مجموع', 'Total')}</div>
                  </th>
                  <th className="px-2 py-2.5 text-end font-semibold whitespace-nowrap">
                    {tri('اوسط٪', 'اوسط٪', 'Avg %')}
                  </th>
                  <th className="px-2 py-2.5 text-center font-semibold leading-tight">
                    {tri('تر ۴۰ کم', 'زیر ۴۰', '< 40')}
                  </th>
                  <th className="px-2.5 py-2.5 text-start font-semibold whitespace-nowrap">
                    {tri('وروستۍ پایله', 'نتیجه نهایی', 'Final Result')}
                  </th>
                  <th className="px-2.5 py-2.5 text-end font-semibold whitespace-nowrap no-print">
                    {t.actions}
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredRows.map((row) => (
                  <tr key={row.studentId} className="hover:bg-slate-50/70">
                    <td className="px-2.5 py-2 font-mono-num text-[11px] text-slate-600 whitespace-nowrap tabular-nums">
                      {row.studentCode}
                    </td>
                    <td className="px-2.5 py-2 font-medium text-slate-900 whitespace-nowrap">
                      {row.fullName}
                    </td>
                    {row.subjectResults.map((sr) => {
                      const hasAny = sr.hasMidterm || sr.hasFinal;
                      const isLow = hasAny && sr.combinedTotal < 40;
                      return (
                        <td
                          key={sr.subjectId}
                          className={`px-2 py-1.5 text-center font-mono-num border-s border-slate-100 tabular-nums whitespace-nowrap ${
                            isLow ? 'bg-red-50/50' : ''
                          }`}
                        >
                          {hasAny ? (
                            <div>
                              <div
                                className={`font-bold ${
                                  isLow ? 'text-red-700' : 'text-slate-900'
                                }`}
                              >
                                {sr.combinedTotal}
                              </div>
                              <div dir="ltr" className="text-[10px] text-slate-500">
                                {sr.hasMidterm ? sr.midtermTotal : '—'} + {sr.hasFinal ? sr.finalTotal : '—'}
                              </div>
                            </div>
                          ) : (
                            <span className="text-slate-400">—</span>
                          )}
                        </td>
                      );
                    })}
                    <td className="px-2 py-2 text-end font-mono-num text-slate-700 border-s border-slate-200 tabular-nums">
                      {row.midtermSum}
                    </td>
                    <td className="px-2 py-2 text-end font-mono-num text-slate-700 tabular-nums">
                      {row.finalSum}
                    </td>
                    <td className="px-2 py-2 text-end font-mono-num font-bold text-slate-900 tabular-nums">
                      {row.grandTotal}
                    </td>
                    <td className="px-2 py-2 text-end font-mono-num text-slate-700 tabular-nums">
                      {row.gradedSubjectCount > 0 ? `${row.averagePercentage}%` : '—'}
                    </td>
                    <td className="px-2 py-2 text-center font-mono-num tabular-nums">
                      <span
                        className={
                          row.failedSubjectCount > 3
                            ? 'font-bold text-red-700'
                            : row.failedSubjectCount >= 1
                              ? 'font-bold text-amber-700'
                              : 'text-slate-500'
                        }
                      >
                        {row.failedSubjectCount}
                      </span>
                    </td>
                    <td className="px-2.5 py-2 whitespace-nowrap">
                      <StatusText
                        label={getFinalVerdictLabel(row.verdict, lang)}
                        tone={verdictTone(row.verdict)}
                      />
                    </td>
                    <td className="px-2.5 py-2 text-end whitespace-nowrap no-print">
                      <button
                        type="button"
                        data-testid={`final-results-open-report-${row.studentId}`}
                        onClick={() => setReportCardStudentId(row.studentId)}
                        className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
                      >
                        <FileText className="w-3 h-3 text-teal-700" />
                        <span>{tri('اطلاع‌نامه', 'اطلاع‌نامه', 'Report Card')}</span>
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Individual Student Annual Report Card Modal */}
      <Modal
        open={Boolean(reportCardRow)}
        onClose={() => setReportCardStudentId(null)}
        title={tri('د زده کوونکي وروستۍ اطلاع‌نامه', 'اطلاع‌نامه نهایی شاگرد', 'Student Annual Report Card')}
        size="lg"
      >
        {reportCardRow && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-3">
              <div>
                <div className="text-sm font-bold text-slate-900">
                  {school?.Name || t.appName} — {activeYearName}
                </div>
                <div className="mt-1 text-xs text-slate-600">
                  {reportCardRow.fullName} · {reportCardRow.studentCode} · {reportCardRow.className}
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <StatusText
                  label={getFinalVerdictLabel(reportCardRow.verdict, lang)}
                  tone={verdictTone(reportCardRow.verdict)}
                />
                <button
                  type="button"
                  data-testid="final-results-print-report-btn"
                  onClick={() => setPrintingReportCardStudentId(reportCardRow.studentId)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-teal-50 hover:border-teal-300 cursor-pointer no-print"
                >
                  <Printer className="w-3.5 h-3.5" />
                  <span>{t.print}</span>
                </button>
                <button
                  type="button"
                  data-testid="final-results-pdf-report-btn"
                  onClick={() => handleDownloadReportCardPdf(reportCardRow)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-rose-50 hover:border-rose-300 cursor-pointer no-print"
                >
                  <FileText className="w-3.5 h-3.5 text-rose-600" />
                  <span>{t.exportPdf}</span>
                </button>
              </div>
            </div>

            <div className="overflow-x-auto rounded-lg border border-slate-200">
              <table className="w-full text-start text-xs">
                <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                  <tr>
                    <th className="px-3 py-2.5 text-start font-semibold">{tri('مضمون', 'مضمون', 'Subject')}</th>
                    <th className="px-3 py-2.5 text-end font-semibold">{tri('څلورنیم (۴۰)', 'چهارونیم (۴۰)', 'Midterm (40)')}</th>
                    <th className="px-3 py-2.5 text-end font-semibold">{tri('کلنۍ (۶۰)', 'سالانه (۶۰)', 'Final (60)')}</th>
                    <th className="px-3 py-2.5 text-end font-semibold">{tri('مجموعه (۱۰۰)', 'مجموع (۱۰۰)', 'Combined (100)')}</th>
                    <th className="px-3 py-2.5 text-start font-semibold">{tri('نتیجه', 'نتیجه', 'Status')}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {reportCardRow.subjectResults.map((sr) => (
                    <tr key={sr.subjectId}>
                      <td className="px-3 py-2 font-medium text-slate-900">{sr.subjectName}</td>
                      <td className="px-3 py-2 text-end font-mono-num tabular-nums">
                        {sr.hasMidterm ? sr.midtermTotal : '—'}
                      </td>
                      <td className="px-3 py-2 text-end font-mono-num tabular-nums">
                        {sr.hasFinal ? sr.finalTotal : '—'}
                      </td>
                      <td
                        className={`px-3 py-2 text-end font-mono-num font-bold tabular-nums ${
                          sr.status === 'Fail' ? 'text-red-700' : 'text-slate-900'
                        }`}
                      >
                        {sr.hasMidterm || sr.hasFinal ? sr.combinedTotal : '—'}
                      </td>
                      <td className="px-3 py-2">
                        <StatusText
                          label={
                            sr.status === 'Pass'
                              ? tri('کامیاب', 'کامیاب', 'Pass')
                                : sr.status === 'Fail'
                                   ? tri('تر ۴۰ کم', 'زیر ۴۰', 'Below 40')
                                   : tri('بې نمرې', 'بدون نمره', 'Pending')
                          }
                          tone={
                            sr.status === 'Pass'
                              ? 'success'
                              : sr.status === 'Fail'
                                ? 'danger'
                                : 'neutral'
                          }
                        />
                      </td>
                    </tr>
                  ))}
                </tbody>
                <tfoot className="bg-slate-50 border-t border-slate-200 font-semibold text-slate-900">
                  <tr>
                    <td className="px-3 py-2.5">{tri('عمومي مجموعه / اوسط', 'مجموع عمومی / اوسط', 'Grand Total / Avg')}</td>
                    <td className="px-3 py-2.5 text-end font-mono-num tabular-nums">{reportCardRow.midtermSum}</td>
                    <td className="px-3 py-2.5 text-end font-mono-num tabular-nums">{reportCardRow.finalSum}</td>
                    <td className="px-3 py-2.5 text-end font-mono-num tabular-nums">
                      {reportCardRow.grandTotal} / {reportCardRow.maxGrandTotal}
                    </td>
                    <td className="px-3 py-2.5 font-mono-num tabular-nums">
                      {reportCardRow.averagePercentage}% · {getFinalVerdictLabel(reportCardRow.verdict, lang)}
                    </td>
                  </tr>
                </tfoot>
              </table>
            </div>
          </div>
        )}
      </Modal>

      {printingStudent && printingDossier && (
        <StudentReportCardPrintPortal
          open={Boolean(printingStudent && printingDossier)}
          student={printingStudent}
          schoolName={school?.Name || t.appName}
          yearName={activeYearName}
          dossier={printingDossier}
        />
      )}
    </div>
  );
};
