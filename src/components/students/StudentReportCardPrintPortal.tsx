import React from 'react';
import { createPortal } from 'react-dom';
import { useI18n } from '../../context/I18nContext';
import { AvatarThumb } from '../common/AvatarThumb';
import { BrandLogo } from '../common/BrandLogo';
import { formatShamsiDate, todayShamsiISO } from '../../utils/date';
import { getFinalVerdictLabel } from '../../utils/labels';
import type { StudentAcademicDossier } from '../../logic/grades';
import type { Student } from '../../types/schema';

interface StudentReportCardPrintPortalProps {
  open: boolean;
  student: Student;
  schoolName: string;
  yearName: string;
  dossier: StudentAcademicDossier;
}

export const StudentReportCardPrintPortal: React.FC<StudentReportCardPrintPortalProps> = ({
  open,
  student,
  schoolName,
  yearName,
  dossier,
}) => {
  const { lang, dir, t, tri } = useI18n();

  if (!open || typeof document === 'undefined') return null;

  const todayStr = formatShamsiDate(todayShamsiISO(), lang);
  const rc = dossier.reportCard;
  const evalSummary = dossier.evaluations;

  return createPortal(
    <div
      dir={dir}
      data-testid="student-report-card-print-portal"
      className="report-card-print-portal single-page-sheet hidden print:block bg-white text-slate-900"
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

      <div className="border-b-2 border-teal-800 pb-2 mb-2.5 flex items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <BrandLogo size={42} variant="full" title={t.appName} className="rounded bg-white" />
          <AvatarThumb
            src={student.PhotoPath}
            firstName={student.FirstName}
            fatherName={student.FatherName}
            size="md"
          />
          <div>
            <div className="text-xs font-bold text-teal-800">
              {schoolName} <span className="text-slate-400 font-normal">·</span>{' '}
              <span className="text-[11px] font-semibold text-slate-700">{t.appName}</span>
            </div>
            <h1 className="text-base font-bold text-slate-900 mt-0.5">
              {tri('د زده‌کوونکي رسمي اطلاع‌نامه', 'اطلاع‌نامه رسمی شاگرد', 'Official Student Report Card')}
            </h1>
            <div className="text-[11px] text-slate-600 mt-0.5">
              {t.activeYear}: {yearName || '—'} · {t.date}: {todayStr}
            </div>
          </div>
        </div>
        {rc && (
          <div className="rounded-lg border border-teal-700 px-3 py-1 text-xs font-bold text-teal-900 shrink-0">
            {getFinalVerdictLabel(rc.verdict, lang)}
          </div>
        )}
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 mb-3 rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-[11px]">
        <div>
          <span className="text-slate-500">{t.name}:</span>{' '}
          <strong className="text-slate-900">
            {student.FirstName} {student.FatherName}
          </strong>
        </div>
        <div>
          <span className="text-slate-500">{t.code}:</span>{' '}
          <strong className="font-mono-num text-slate-900">{student.StudentCode}</strong>
        </div>
        <div>
          <span className="text-slate-500">{tri('ټولګی', 'صنف', 'Class')}:</span>{' '}
          <strong className="text-slate-900">{dossier.className}</strong>
        </div>
        <div>
          <span className="text-slate-500">{tri('عمومي اوسط', 'اوسط عمومی', 'Average')}:</span>{' '}
          <strong className="font-mono-num text-teal-800">{dossier.averagePercentage}%</strong>
        </div>
      </div>

      {rc && rc.subjectResults.length > 0 ? (
        <table className="w-full border-collapse text-[11px] mb-3 leading-tight">
          <thead>
            <tr className="bg-slate-100 text-slate-700">
              <th className="border border-slate-300 px-2.5 py-1.5 text-start font-semibold">
                {tri('مضمون', 'مضمون', 'Subject')}
              </th>
              <th className="border border-slate-300 px-2.5 py-1.5 text-end font-semibold">
                {tri('څلورنیم (۴۰)', 'چهارونیم (۴۰)', 'Midterm (40)')}
              </th>
              <th className="border border-slate-300 px-2.5 py-1.5 text-end font-semibold">
                {tri('کلنۍ (۶۰)', 'سالانه (۶۰)', 'Final (60)')}
              </th>
              <th className="border border-slate-300 px-2.5 py-1.5 text-end font-semibold">
                {tri('مجموعه (۱۰۰)', 'مجموع (۱۰۰)', 'Combined (100)')}
              </th>
              <th className="border border-slate-300 px-2.5 py-1.5 text-start font-semibold">
                {tri('نتیجه', 'نتیجه', 'Status')}
              </th>
            </tr>
          </thead>
          <tbody>
            {rc.subjectResults.map((sr) => (
              <tr key={sr.subjectId}>
                <td className="border border-slate-300 px-2.5 py-1.5 font-medium">{sr.subjectName}</td>
                <td className="border border-slate-300 px-2.5 py-1.5 text-end font-mono-num">
                  {sr.hasMidterm ? sr.midtermTotal : '—'}
                </td>
                <td className="border border-slate-300 px-2.5 py-1.5 text-end font-mono-num">
                  {sr.hasFinal ? sr.finalTotal : '—'}
                </td>
                <td className="border border-slate-300 px-2.5 py-1.5 text-end font-mono-num font-bold">
                  {sr.hasMidterm || sr.hasFinal ? sr.combinedTotal : '—'}
                </td>
                <td className="border border-slate-300 px-2.5 py-1.5">
                  {sr.status === 'Pass'
                    ? tri('کامیاب', 'کامیاب', 'Pass')
                    : sr.status === 'Fail'
                      ? tri('تر ۴۰ کم', 'زیر ۴۰', 'Below 40')
                      : tri('بې نمرې', 'بدون نمره', 'Pending')}
                </td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr className="bg-slate-100 font-bold">
              <td className="border border-slate-300 px-2.5 py-1.5">
                {tri('عمومي مجموعه / اوسط', 'مجموع عمومی / اوسط', 'Grand Total / Avg')}
              </td>
              <td className="border border-slate-300 px-2.5 py-1.5 text-end font-mono-num">{rc.midtermSum}</td>
              <td className="border border-slate-300 px-2.5 py-1.5 text-end font-mono-num">{rc.finalSum}</td>
              <td className="border border-slate-300 px-2.5 py-1.5 text-end font-mono-num">
                {rc.grandTotal} / {rc.maxGrandTotal}
              </td>
              <td className="border border-slate-300 px-2.5 py-1.5 font-mono-num">
                {rc.averagePercentage}% · {getFinalVerdictLabel(rc.verdict, lang)}
              </td>
            </tr>
          </tfoot>
        </table>
      ) : (
        <div className="mb-3 rounded-lg border border-slate-300 p-3 text-xs text-slate-600">
          {tri('د اطلاع‌نامې لپاره لا مضامین یا نمرې نه دي ثبت شوې.', 'هنوز مضامین یا نمره‌ای برای اطلاع‌نامه ثبت نشده است.', 'No subjects or grades recorded for report card yet.')}
        </div>
      )}

      <div className="mb-2.5 grid grid-cols-5 gap-2 rounded-lg border border-slate-300 px-3 py-1.5 text-center text-[11px]">
        <div>
          <div className="text-[10px] text-slate-500">{tri('حاضر', 'حاضر', 'Present')}</div>
          <div className="font-mono-num font-bold">{dossier.attendance.presentDays}</div>
        </div>
        <div>
          <div className="text-[10px] text-slate-500">{tri('غیرحاضر', 'غیرحاضر', 'Absent')}</div>
          <div className="font-mono-num font-bold">{dossier.attendance.absentDays}</div>
        </div>
        <div>
          <div className="text-[10px] text-slate-500">{tri('ناوخته', 'ناوقت', 'Late')}</div>
          <div className="font-mono-num font-bold">{dossier.attendance.lateDays}</div>
        </div>
        <div>
          <div className="text-[10px] text-slate-500">{tri('مریض', 'مریض', 'Sick')}</div>
          <div className="font-mono-num font-bold">{dossier.attendance.sickDays}</div>
        </div>
        <div>
          <div className="text-[10px] text-slate-500">{tri('رخصت', 'رخصت', 'Excused')}</div>
          <div className="font-mono-num font-bold">{dossier.attendance.excusedDays}</div>
        </div>
      </div>

      {evalSummary.totalRecords > 0 && (
        <div className="mb-2.5 rounded-lg border border-slate-300 bg-slate-50/70 px-3 py-1.5 text-[11px] flex flex-wrap items-center justify-between gap-2">
          <span className="font-semibold text-slate-700">
            {tri('ارزونه، صنفي فعالیت او کورنۍ دنده (ټک مارک):', 'ارزیابی، فعالیت صنفی و کارخانگی (تیک مارک):', 'Checklist Evaluations:')}
          </span>
          <span className="font-mono-num text-slate-800">
            {tri('ارزونه ✓', 'ارزیابی ✓', 'Assessment ✓')}: {evalSummary.assessmentSum}/{evalSummary.assessmentMaxSum} ·{' '}
            {tri('فعالیت ✓', 'فعالیت ✓', 'Activity ✓')}: {evalSummary.classActivitySum}/{evalSummary.classActivityMaxSum} ·{' '}
            {tri('کورنۍ دنده ✓', 'کارخانگی ✓', 'HW ✓')}: {evalSummary.homeworkSum}/{evalSummary.homeworkMaxSum} ·{' '}
            <strong className="text-teal-800">{evalSummary.averagePercentage}%</strong>
          </span>
        </div>
      )}

      <div className="mt-4 grid grid-cols-3 gap-5 text-[11px] text-slate-600 pt-2">
        <div className="border-t border-slate-400 pt-1.5 text-center">
          {tri('د نګران استاد لاسلیک', 'امضای استاد نگران', 'Supervisor Teacher')}
        </div>
        <div className="border-t border-slate-400 pt-1.5 text-center">
          {tri('د سرمعلم / آمر لاسلیک', 'امضای سرمعلم / آمر', 'Head Teacher')}
        </div>
        <div className="border-t border-slate-400 pt-1.5 text-center">
          {tri('د ښوونځي مدیر او مهر', 'امضا و مهر مدیر مکتب', 'Principal & Stamp')}
        </div>
      </div>
      <div className="mt-2.5 pt-1.5 border-t border-slate-200 flex items-center justify-between text-[9.5px] text-slate-500">
        <span>{t.appName}</span>
        <span>{schoolName}</span>
      </div>
    </div>,
    document.body,
  );
};
