import React from 'react';
import { createPortal } from 'react-dom';
import { useI18n } from '../../context/I18nContext';
import { BrandLogo } from '../common/BrandLogo';
import { formatShamsiDate, todayShamsiISO } from '../../utils/date';
import type { EvaluationChecklistReportResult } from '../../logic/evaluations';

interface EvaluationReportPrintPortalProps {
  open: boolean;
  schoolName: string;
  yearName: string;
  periodLabel: string;
  scopeLabel: string;
  subjectLabel: string;
  report: EvaluationChecklistReportResult;
}

export const EvaluationReportPrintPortal: React.FC<EvaluationReportPrintPortalProps> = ({
  open,
  schoolName,
  yearName,
  periodLabel,
  scopeLabel,
  subjectLabel,
  report,
}) => {
  const { lang, dir, t, tri } = useI18n();

  if (!open || typeof document === 'undefined') return null;

  const todayStr = formatShamsiDate(todayShamsiISO(), lang);

  return createPortal(
    <div
      dir={dir}
      data-testid="eval-report-print-portal"
      className="eval-report-print-portal single-page-sheet hidden print:block bg-white text-slate-900"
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

      <div className="border-b-2 border-teal-800 pb-2 mb-2.5 flex items-start justify-between gap-4">
        <div className="flex items-start gap-2.5">
          <BrandLogo size={38} variant="full" title={t.appName} className="rounded bg-white mt-0.5" />
          <div>
            <div className="text-xs font-bold text-teal-800">
              {schoolName} <span className="text-slate-400 font-normal">·</span>{' '}
              <span className="text-[11px] font-semibold text-slate-700">{t.appName}</span>
            </div>
            <h1 className="text-sm font-bold text-slate-900 mt-0.5">
              {tri(
                'د زده‌کوونکو د ارزونې، صنفي فعالیت او کورنۍ دندې راپور',
                'گزارش ارزیابی، فعالیت صنفی و کارخانگی شاگردان',
                'Continuous Assessment, Class Activity & Homework Report',
              )}
            </h1>
            <div className="text-[10px] text-slate-600 mt-0.5">
              {scopeLabel} · {subjectLabel} · {periodLabel}
            </div>
          </div>
        </div>
        <div className="text-end text-[10px] text-slate-600 shrink-0">
          <div>
            {t.activeYear}: <strong className="text-slate-900">{yearName || '—'}</strong>
          </div>
          <div className="mt-0.5 font-mono-num">
            {t.date}: {todayStr}
          </div>
        </div>
      </div>

      {/* Compact KPI Summary Strip */}
      <div className="mb-2.5 grid grid-cols-5 gap-1.5 text-center text-[10px]">
        <div className="rounded border border-slate-300 bg-slate-50 px-2 py-1">
          <div className="text-slate-500">
            {tri('د مضمون انتخاب', 'انتخاب مضمون', 'Sessions')}
          </div>
          <div className="font-mono-num font-bold text-slate-900 text-xs">
            {report.sessionsSelected}
          </div>
        </div>
        <div className="rounded border border-slate-300 bg-slate-50 px-2 py-1">
          <div className="text-slate-500">{tri('ارزونه ✓', 'ارزیابی ✓', 'Assess ✓')}</div>
          <div className="font-mono-num font-bold text-emerald-800 text-xs">
            {report.totalAssessmentsDone}
          </div>
        </div>
        <div className="rounded border border-slate-300 bg-slate-50 px-2 py-1">
          <div className="text-slate-500">{tri('فعالیت ✓', 'فعالیت ✓', 'Activity ✓')}</div>
          <div className="font-mono-num font-bold text-emerald-800 text-xs">
            {report.totalActivitiesDone}
          </div>
        </div>
        <div className="rounded border border-slate-300 bg-slate-50 px-2 py-1">
          <div className="text-slate-500">{tri('کورنۍ دنده ✓', 'کارخانگی ✓', 'HW ✓')}</div>
          <div className="font-mono-num font-bold text-emerald-800 text-xs">
            {report.totalHomeworkDone}
          </div>
        </div>
        <div className="rounded border border-teal-300 bg-teal-50 px-2 py-1">
          <div className="text-teal-800">{tri('عمومي اوسط', 'اوسط عمومی', 'Average')}</div>
          <div className="font-mono-num font-bold text-teal-900 text-xs">
            {report.overallAveragePercentage}%
          </div>
        </div>
      </div>

      {/* Per-Student Checklist Summary Table */}
      <table className="w-full border-collapse text-[10px] mb-2.5 leading-tight">
        <thead>
          <tr className="bg-slate-100 text-slate-700">
            <th className="border border-slate-300 px-2 py-1 text-start">{t.code}</th>
            <th className="border border-slate-300 px-2 py-1 text-start">{t.name}</th>
            <th className="border border-slate-300 px-2 py-1 text-start">{tri('ټولګی', 'صنف', 'Class')}</th>
            <th className="border border-slate-300 px-2 py-1 text-center">{tri('جلسې', 'جلسات', 'Sess.')}</th>
            <th className="border border-slate-300 px-2 py-1 text-center">{tri('ارزونه ✓', 'ارزیابی ✓', 'Assess ✓')}</th>
            <th className="border border-slate-300 px-2 py-1 text-center">{tri('فعالیت ✓', 'فعالیت ✓', 'Act ✓')}</th>
            <th className="border border-slate-300 px-2 py-1 text-center">{tri('کورنۍ دنده ✓', 'کارخانگی ✓', 'HW ✓')}</th>
            <th className="border border-slate-300 px-2 py-1 text-center">{tri('مجموع ✓', 'مجموع ✓', 'Total ✓')}</th>
            <th className="border border-slate-300 px-2 py-1 text-end">{tri('اوسط٪', 'اوسط٪', 'Avg %')}</th>
          </tr>
        </thead>
        <tbody>
          {report.studentRows.length === 0 ? (
            <tr>
              <td colSpan={9} className="border border-slate-300 px-2 py-3 text-center text-slate-500">
                {t.noRecords}
              </td>
            </tr>
          ) : (
            report.studentRows.map((row) => (
              <tr key={`${row.classSectionId}-${row.studentId}`}>
                <td className="border border-slate-300 px-2 py-1 font-mono-num">{row.studentCode}</td>
                <td className="border border-slate-300 px-2 py-1 font-medium">{row.fullName}</td>
                <td className="border border-slate-300 px-2 py-1">{row.classLabel}</td>
                <td className="border border-slate-300 px-2 py-1 text-center font-mono-num">
                  {row.sessionsCount}
                </td>
                <td className="border border-slate-300 px-2 py-1 text-center font-mono-num">
                  {row.assessmentsDone}
                </td>
                <td className="border border-slate-300 px-2 py-1 text-center font-mono-num">
                  {row.activitiesDone}
                </td>
                <td className="border border-slate-300 px-2 py-1 text-center font-mono-num">
                  {row.homeworkDone}
                </td>
                <td className="border border-slate-300 px-2 py-1 text-center font-mono-num font-semibold">
                  {row.totalTicks}/{row.maxPossibleTicks}
                </td>
                <td className="border border-slate-300 px-2 py-1 text-end font-mono-num font-bold text-teal-800">
                  {row.averagePercentage}%
                </td>
              </tr>
            ))
          )}
        </tbody>
      </table>

      {/* Compact Class/Subject Breakdown */}
      {report.subjectBreakdown.length > 0 && (
        <table className="w-full border-collapse text-[10px] mb-2 leading-tight">
          <thead>
            <tr className="bg-slate-50 text-slate-700">
              <th className="border border-slate-300 px-2 py-1 text-start">{tri('ټولګی', 'صنف', 'Class')}</th>
              <th className="border border-slate-300 px-2 py-1 text-start">{tri('مضمون', 'مضمون', 'Subject')}</th>
              <th className="border border-slate-300 px-2 py-1 text-center">{tri('د انتخاب شمېر', 'تعداد انتخاب', 'Selected')}</th>
              <th className="border border-slate-300 px-2 py-1 text-center">{tri('ارزونه ✓', 'ارزیابی ✓', 'Assess ✓')}</th>
              <th className="border border-slate-300 px-2 py-1 text-center">{tri('فعالیت ✓', 'فعالیت ✓', 'Act ✓')}</th>
              <th className="border border-slate-300 px-2 py-1 text-center">{tri('کورنۍ دنده ✓', 'کارخانگی ✓', 'HW ✓')}</th>
              <th className="border border-slate-300 px-2 py-1 text-end">{tri('اوسط٪', 'اوسط٪', 'Avg %')}</th>
            </tr>
          </thead>
          <tbody>
            {report.subjectBreakdown.map((sb) => (
              <tr key={`${sb.classSectionId}-${sb.subjectId}`}>
                <td className="border border-slate-300 px-2 py-1">{sb.classLabel}</td>
                <td className="border border-slate-300 px-2 py-1 font-medium">{sb.subjectName}</td>
                <td className="border border-slate-300 px-2 py-1 text-center font-mono-num font-semibold">
                  {sb.sessionsSelected}
                </td>
                <td className="border border-slate-300 px-2 py-1 text-center font-mono-num">
                  {sb.assessmentsDone}
                </td>
                <td className="border border-slate-300 px-2 py-1 text-center font-mono-num">
                  {sb.activitiesDone}
                </td>
                <td className="border border-slate-300 px-2 py-1 text-center font-mono-num">
                  {sb.homeworkDone}
                </td>
                <td className="border border-slate-300 px-2 py-1 text-end font-mono-num font-bold">
                  {sb.averagePercentage}%
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}

      <div className="mt-4 grid grid-cols-2 gap-8 text-[10px] text-slate-600 pt-2">
        <div className="border-t border-slate-400 pt-1.5 text-center">
          {tri('د مضمون ښوونکي لاسلیک', 'امضای استاد مضمون', 'Subject Teacher Signature')}
        </div>
        <div className="border-t border-slate-400 pt-1.5 text-center">
          {tri('د ښوونځي د مدیر تایید او مهر', 'تایید و مهر مدیر مکتب', 'Principal Approval & Stamp')}
        </div>
      </div>
    </div>,
    document.body,
  );
};
