import React, { useState } from 'react';
import { Award, ClipboardList, FileText, GraduationCap, Printer } from 'lucide-react';
import { useI18n } from '../../context/I18nContext';
import { StatusText } from '../common/StatusText';
import { selectInlineClassName } from '../common/FormField';
import { exportToPdf } from '../../utils/exportUtils';
import { formatShamsiDate, todayShamsiISO } from '../../utils/date';
import { getExamResultLabel, getExamTypeLabel, getFinalVerdictLabel } from '../../utils/labels';
import { getEvaluationChecklistCounts } from '../../logic/evaluations';
import type { FinalVerdict, StudentAcademicDossier } from '../../logic/grades';
import type { Student } from '../../types/schema';

interface StudentAcademicRecordTabProps {
  student: Student;
  schoolName: string;
  yearName: string;
  dossier: StudentAcademicDossier;
  onPrintReportCard: () => void;
}

export const StudentAcademicRecordTab: React.FC<StudentAcademicRecordTabProps> = ({
  student,
  schoolName,
  yearName,
  dossier,
  onPrintReportCard,
}) => {
  const { lang, dir, t, tri } = useI18n();
  const [selectedExamId, setSelectedExamId] = useState<string>('ALL');

  const rc = dossier.reportCard;

  const verdictTone = (v: FinalVerdict) => {
    if (v === 'Pass') return 'success';
    if (v === 'Conditional') return 'warning';
    if (v === 'Repeat') return 'danger';
    return 'neutral';
  };

  const filteredGrades =
    selectedExamId === 'ALL'
      ? dossier.allGrades
      : dossier.allGrades.filter((g) => g.exam?.Id === selectedExamId);

  const handleExportReportCardPdf = () => {
    if (!rc) return;
    exportToPdf({
      filename: `report-card-${student.StudentCode}-${todayShamsiISO()}`,
      title: `${tri('د زده‌کوونکي اطلاع‌نامه', 'اطلاع‌نامه شاگرد', 'Student Report Card')}: ${student.FirstName} ${student.FatherName}`,
      subtitle: `${student.StudentCode} · ${dossier.className} · ${getFinalVerdictLabel(rc.verdict, lang)}`,
      schoolName,
      yearName: yearName ? `${t.activeYear}: ${yearName}` : undefined,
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
        ...rc.subjectResults.map((sr) => [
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
          rc.midtermSum,
          rc.finalSum,
          `${rc.grandTotal} / ${rc.maxGrandTotal}`,
          `${rc.averagePercentage}% · ${getFinalVerdictLabel(rc.verdict, lang)}`,
        ],
      ],
    });
  };

  return (
    <div className="space-y-5" data-testid="student-profile-academic-tab">
      {/* Summary Header & Actions */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50/70 px-4 py-3 text-xs">
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-2 font-semibold text-slate-900">
            <GraduationCap className="w-4 h-4 text-teal-700" />
            <span>
              {tri('صنف', 'صنف', 'Class')}: {dossier.className}
            </span>
          </div>
          {rc && (
            <StatusText
              label={getFinalVerdictLabel(rc.verdict, lang)}
              tone={verdictTone(rc.verdict)}
            />
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2 no-print">
          {rc && rc.subjectResults.length > 0 && (
            <button
              type="button"
              onClick={handleExportReportCardPdf}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-rose-50 hover:border-rose-300 cursor-pointer"
            >
              <FileText className="w-3.5 h-3.5 text-rose-600" />
              <span>{t.exportPdf}</span>
            </button>
          )}
          <button
            type="button"
            data-testid="student-profile-print-report-btn"
            onClick={onPrintReportCard}
            className="inline-flex items-center gap-1.5 rounded-lg bg-teal-700 px-3 py-1.5 text-xs font-medium text-white hover:bg-teal-800 cursor-pointer"
          >
            <Printer className="w-3.5 h-3.5" />
            <span>{tri('د اطلاع‌نامې چاپ', 'چاپ اطلاع‌نامه', 'Print Report Card')}</span>
          </button>
        </div>
      </div>

      {/* KPI Strip: Marks, Exams, Verdict, Attendance */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
        <div className="rounded-xl border border-slate-200 bg-white p-3">
          <div className="text-[11px] text-slate-500">
            {tri('عمومي مجموعه او اوسط', 'مجموع و اوسط عمومی', 'Grand Total & Avg')}
          </div>
          <div className="mt-1 text-base font-bold font-mono-num text-teal-800 tabular-nums">
            {rc && rc.maxGrandTotal > 0 ? `${rc.grandTotal} / ${rc.maxGrandTotal}` : '—'}{' '}
            <span className="text-xs font-semibold text-slate-600">
              ({dossier.allGrades.length > 0 ? `${dossier.averagePercentage}%` : '—'})
            </span>
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-3">
          <div className="text-[11px] text-slate-500">
            {tri('ازموینې او مضامین', 'امتحانات و مضامین', 'Exams & Grades')}
          </div>
          <div className="mt-1 text-base font-bold font-mono-num text-slate-900 tabular-nums">
            {dossier.exams.length} {tri('ازموینې', 'امتحان', 'exams')} · {dossier.allGrades.length}{' '}
            {tri('نمرې', 'نمره', 'marks')}
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-3">
          <div className="text-[11px] text-slate-500">
            {tri('تر ۴۰ کم مضامین', 'مضامین زیر ۴۰', 'Failed (<40)')}
          </div>
          <div
            className={`mt-1 text-base font-bold font-mono-num tabular-nums ${
              rc && rc.failedSubjectCount > 3
                ? 'text-red-700'
                : rc && rc.failedSubjectCount > 0
                  ? 'text-amber-700'
                  : 'text-emerald-700'
            }`}
          >
            {rc ? rc.failedSubjectCount : 0}
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-3">
          <div className="text-[11px] text-slate-500">
            {tri('د حاضري حالت', 'وضعیت حاضری', 'Attendance')}
          </div>
          <div className="mt-1 text-xs font-medium text-slate-800 font-mono-num tabular-nums">
            {dossier.attendance.totalDays > 0
              ? `${dossier.attendance.attendanceRate}% · ${tri('حاضر', 'حاضر', 'P')}:${dossier.attendance.presentDays} · ${tri('غایب', 'غایب', 'A')}:${dossier.attendance.absentDays}`
              : tri('لا نه ده ثبت', 'ثبت نشده', 'No records')}
          </div>
        </div>
      </div>

      {/* 1. Annual Combined Report Card (اطلاع‌نامه) */}
      <div
        className="rounded-xl border border-slate-200 bg-white overflow-hidden"
        data-testid="student-profile-report-card"
      >
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-slate-50 px-4 py-2.5">
          <div className="flex items-center gap-2 text-xs font-semibold text-slate-900">
            <Award className="w-4 h-4 text-teal-700" />
            <span>
              {tri(
                'اطلاع‌نامه (څلورنیم ۴۰ + کلنۍ ۶۰ = ۱۰۰)',
                'اطلاع‌نامه (چهارونیم ۴۰ + سالانه ۶۰ = ۱۰۰)',
                'Report Card (Midterm 40 + Final 60 = 100)',
              )}
            </span>
          </div>
          {rc && (
            <span className="text-[11px] font-medium text-slate-600">
              {tri('حاضر', 'حاضر', 'Present')}:{' '}
              <strong className="font-mono-num">{dossier.attendance.presentDays}</strong> ·{' '}
              {tri('غیرحاضر', 'غیرحاضر', 'Absent')}:{' '}
              <strong className="font-mono-num">{dossier.attendance.absentDays}</strong> ·{' '}
              {tri('رخصت', 'رخصت', 'Excused')}:{' '}
              <strong className="font-mono-num">{dossier.attendance.excusedDays}</strong>
            </span>
          )}
        </div>

        {!rc || rc.subjectResults.length === 0 ? (
          <div className="p-5 text-center text-xs text-slate-500">
            {tri(
              'د اطلاع‌نامې لپاره لا د دې ټولګي مضامین یا نمرې نه دي ثبت شوې.',
              'برای اطلاع‌نامه هنوز مضامین یا نمرات این صنف ثبت نشده است.',
              'No curriculum subjects or exam grades recorded for this student yet.',
            )}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-start text-xs">
              <thead className="bg-slate-50/70 border-b border-slate-200 text-slate-600">
                <tr>
                  <th className="px-3 py-2 text-start font-semibold">{tri('مضمون', 'مضمون', 'Subject')}</th>
                  <th className="px-3 py-2 text-end font-semibold">{tri('څلورنیم (۴۰)', 'چهارونیم (۴۰)', 'Midterm (40)')}</th>
                  <th className="px-3 py-2 text-end font-semibold">{tri('کلنۍ (۶۰)', 'سالانه (۶۰)', 'Final (60)')}</th>
                  <th className="px-3 py-2 text-end font-semibold">{tri('مجموعه (۱۰۰)', 'مجموع (۱۰۰)', 'Combined (100)')}</th>
                  <th className="px-3 py-2 text-start font-semibold">{tri('نتیجه', 'نتیجه', 'Status')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {rc.subjectResults.map((sr) => (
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
                  <td className="px-3 py-2.5 text-end font-mono-num tabular-nums">{rc.midtermSum}</td>
                  <td className="px-3 py-2.5 text-end font-mono-num tabular-nums">{rc.finalSum}</td>
                  <td className="px-3 py-2.5 text-end font-mono-num tabular-nums">
                    {rc.grandTotal} / {rc.maxGrandTotal}
                  </td>
                  <td className="px-3 py-2.5 font-mono-num tabular-nums">
                    {rc.averagePercentage}% · {getFinalVerdictLabel(rc.verdict, lang)}
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>
        )}
      </div>

      {/* 2. Connected Exams Summary */}
      <div
        className="rounded-xl border border-slate-200 bg-white overflow-hidden"
        data-testid="student-profile-exams"
      >
        <div className="flex items-center gap-2 border-b border-slate-200 bg-slate-50 px-4 py-2.5 text-xs font-semibold text-slate-900">
          <ClipboardList className="w-4 h-4 text-teal-700" />
          <span>{tri('د زده‌کوونکي ازموینې', 'امتحانات شاگرد', 'Student Exams')}</span>
        </div>

        {dossier.exams.length === 0 ? (
          <div className="p-5 text-center text-xs text-slate-500">
            {tri(
              'د دې زده‌کوونکي لپاره تر اوسه کومه ازموینه نه ده ثبت شوې.',
              'تاکنون امتحانی برای این شاگرد ثبت نشده است.',
              'No exams linked to this student yet.',
            )}
          </div>
        ) : (
          <div className="divide-y divide-slate-100">
            {dossier.exams.map((exItem) => {
              const isSelected = selectedExamId === exItem.exam.Id;
              return (
                <div
                  key={exItem.exam.Id}
                  className={`flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-xs ${
                    isSelected ? 'bg-teal-50/50' : ''
                  }`}
                >
                  <div className="space-y-0.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-semibold text-slate-900">{exItem.exam.Name}</span>
                      <span className="rounded bg-slate-100 px-2 py-0.5 text-[11px] text-slate-700">
                        {getExamTypeLabel(exItem.exam.ExamType, lang)}
                      </span>
                    </div>
                    <div className="text-[11px] text-slate-500">
                      {formatShamsiDate(exItem.exam.StartDate, lang)} —{' '}
                      {formatShamsiDate(exItem.exam.EndDate, lang)} ·{' '}
                      {tri('نمرې ورکړل شوي مضامین', 'مضامین نمره‌دار', 'Graded')}:{' '}
                      <strong className="font-mono-num">
                        {exItem.gradedCount} / {exItem.subjectsCount}
                      </strong>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-3">
                    <div className="text-end font-mono-num tabular-nums">
                      <div className="font-bold text-slate-900">
                        {exItem.gradedCount > 0
                          ? `${exItem.obtainedTotal} / ${exItem.gradedMaxTotal}`
                          : '—'}
                      </div>
                      <div className="text-[11px] text-teal-800">
                        {exItem.gradedCount > 0 ? `${exItem.averagePercentage}%` : tri('بې نمرې', 'بدون نمره', 'Pending')}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        setSelectedExamId(isSelected ? 'ALL' : exItem.exam.Id)
                      }
                      className={`rounded-lg border px-2.5 py-1 text-[11px] font-medium cursor-pointer ${
                        isSelected
                          ? 'border-teal-700 bg-teal-700 text-white'
                          : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      {isSelected
                        ? tri('ټولې ازموینې', 'همه امتحانات', 'Show All')
                        : tri('نمرې کتل', 'مشاهده نمرات', 'View Marks')}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* 3. Detailed Subject Marks */}
      <div
        className="rounded-xl border border-slate-200 bg-white overflow-hidden"
        data-testid="student-profile-grades-table"
      >
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-slate-50 px-4 py-2.5">
          <span className="text-xs font-semibold text-slate-900">
            {tri('تفصیلي نمرې', 'نمرات تفصیلی', 'Detailed Subject Marks')}
          </span>
          {dossier.exams.length > 0 && (
            <select
              aria-label={tri('ازموینه انتخاب کړئ', 'انتخاب امتحان', 'Filter by Exam')}
              value={selectedExamId}
              onChange={(e) => setSelectedExamId(e.target.value)}
              className={selectInlineClassName}
            >
              <option value="ALL">{t.all}</option>
              {dossier.exams.map((exItem) => (
                <option key={exItem.exam.Id} value={exItem.exam.Id}>
                  {exItem.exam.Name}
                </option>
              ))}
            </select>
          )}
        </div>

        {filteredGrades.length === 0 ? (
          <div className="p-5 text-center text-xs text-slate-500">
            {tri(
              'د دې شاګرد لپاره تر اوسه کومه نمره نه ده ثبت شوې.',
              'تاکنون نمره‌ای برای این شاگرد ثبت نشده است.',
              'No exam grades recorded for this student yet.',
            )}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-start text-xs">
              <thead className="bg-slate-50/70 border-b border-slate-200 text-slate-600">
                <tr>
                  <th className="px-3 py-2.5 text-start font-semibold">{tri('ازموینه', 'امتحان', 'Exam')}</th>
                  <th className="px-3 py-2.5 text-start font-semibold">{tri('مضمون', 'مضمون', 'Subject')}</th>
                  <th className="px-3 py-2.5 text-end font-semibold">{tri('تحریري', 'تحریری', 'Written')}</th>
                  <th className="px-3 py-2.5 text-end font-semibold">{tri('تقریري', 'تقریری', 'Oral')}</th>
                  <th className="px-3 py-2.5 text-end font-semibold">{tri('فعالیت', 'فعالیت', 'Activity')}</th>
                  <th className="px-3 py-2.5 text-end font-semibold">{tri('کورنۍ دنده', 'کارخانگی', 'HW')}</th>
                  <th className="px-3 py-2.5 text-end font-semibold">{t.total}</th>
                  <th className="px-3 py-2.5 text-end font-semibold">%</th>
                  <th className="px-3 py-2.5 text-start font-semibold">{tri('نتیجه', 'نتیجه', 'Result')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredGrades.map(({ grade, exam, subject }) => (
                  <tr key={grade.Id}>
                    <td className="px-3 py-2.5 text-slate-700">{exam?.Name || '—'}</td>
                    <td className="px-3 py-2.5 font-medium text-slate-900">{subject?.Name || '—'}</td>
                    <td className="px-3 py-2.5 text-end font-mono-num">{grade.Written}</td>
                    <td className="px-3 py-2.5 text-end font-mono-num">{grade.Oral}</td>
                    <td className="px-3 py-2.5 text-end font-mono-num">{grade.ClassActivity}</td>
                    <td className="px-3 py-2.5 text-end font-mono-num">{grade.Homework}</td>
                    <td className="px-3 py-2.5 text-end font-mono-num font-bold text-slate-900">
                      {grade.Total}
                    </td>
                    <td className="px-3 py-2.5 text-end font-mono-num">{grade.Percentage}%</td>
                    <td className="px-3 py-2.5">
                      <StatusText
                        label={getExamResultLabel(grade.Result, lang)}
                        tone={
                          grade.Result === 'Pass'
                            ? 'success'
                            : grade.Result === 'Conditional'
                              ? 'warning'
                              : 'danger'
                        }
                      />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* 4. Continuous Assessment, Class Activity & Homework (ارزونه، صنفي فعالیت او کورنۍ دنده - ټک مارک) */}
      <div
        className="rounded-xl border border-slate-200 bg-white overflow-hidden"
        data-testid="student-profile-evaluations"
      >
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-slate-50 px-4 py-2.5">
          <span className="text-xs font-semibold text-slate-900">
            {tri(
              'د ارزونې، صنفي فعالیت او کورنۍ دندې ټک مارک ریکارډ',
              'سوابق تیک مارک ارزیابی، فعالیت صنفی و کارخانگی',
              'Continuous Assessment, Class Activity & Homework Checklist',
            )}
          </span>
          {dossier.evaluations.totalRecords > 0 && (
            <span className="text-[11px] font-mono-num font-semibold text-teal-800 tabular-nums">
              {tri('ټول ✓', 'مجموع ✓', 'Total ✓')}: {dossier.evaluations.grandTotal} /{' '}
              {dossier.evaluations.grandMax} ({dossier.evaluations.averagePercentage}%)
            </span>
          )}
        </div>

        {dossier.evaluations.totalRecords === 0 ? (
          <div className="p-5 text-center text-xs text-slate-500">
            {tri(
              'د دې زده‌کوونکي لپاره تر اوسه د ارزونې، صنفي فعالیت یا کورنۍ دندې ټک مارک نه دی ثبت شوی.',
              'تاکنون تیک مارک ارزیابی، فعالیت صنفی یا کارخانگی برای این شاگرد ثبت نشده است.',
              'No continuous assessment, class activity, or homework checklist recorded yet.',
            )}
          </div>
        ) : (
          <div className="space-y-3 p-3">
            {dossier.evaluations.bySubject.length > 0 && (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                {dossier.evaluations.bySubject.map((sub) => (
                  <div
                    key={sub.subjectId}
                    className="rounded-lg border border-slate-200 bg-slate-50/70 px-3 py-2 text-xs"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-slate-900">{sub.subjectName}</span>
                      <span className="font-mono-num font-bold text-teal-800 tabular-nums">
                        {sub.totalScore}/{sub.maxTotalScore} ({sub.averagePercentage}%)
                      </span>
                    </div>
                    <div className="mt-1 text-[11px] text-slate-600 font-mono-num tabular-nums">
                      {tri('ارزونه ✓', 'ارزیابی ✓', 'Assess ✓')}: {sub.assessmentSum}/{sub.recordsCount} ·{' '}
                      {tri('فعالیت ✓', 'فعالیت ✓', 'Act ✓')}: {sub.classActivitySum}/{sub.recordsCount} ·{' '}
                      {tri('کورنۍ دنده ✓', 'کارخانگی ✓', 'HW ✓')}: {sub.homeworkSum}/{sub.recordsCount}
                    </div>
                  </div>
                ))}
              </div>
            )}

            <div className="overflow-x-auto rounded-lg border border-slate-200">
              <table className="w-full text-start text-xs">
                <thead className="bg-slate-50/70 border-b border-slate-200 text-slate-600">
                  <tr>
                    <th className="px-3 py-2 text-start font-semibold">{t.date}</th>
                    <th className="px-3 py-2 text-start font-semibold">{tri('عنوان', 'عنوان', 'Title')}</th>
                    <th className="px-3 py-2 text-start font-semibold">{tri('مضمون', 'مضمون', 'Subject')}</th>
                    <th className="px-3 py-2 text-center font-semibold">{tri('ارزونه', 'ارزیابی', 'Assessment')}</th>
                    <th className="px-3 py-2 text-center font-semibold">{tri('صنفي فعالیت', 'فعالیت صنفی', 'Activity')}</th>
                    <th className="px-3 py-2 text-center font-semibold">{tri('کورنۍ دنده', 'کارخانگی', 'HW')}</th>
                    <th className="px-3 py-2 text-end font-semibold">{tri('مجموع ✓', 'مجموع ✓', 'Ticks')}</th>
                    <th className="px-3 py-2 text-start font-semibold">{tri('ثبت کوونکی', 'ثبت‌کننده', 'Recorded By')}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {dossier.evaluations.records.map((rec) => {
                    const counts = getEvaluationChecklistCounts(rec);
                    return (
                      <tr key={rec.Id}>
                        <td className="px-3 py-2 font-mono-num text-slate-600 tabular-nums whitespace-nowrap">
                          {formatShamsiDate(rec.Date, lang)}
                        </td>
                        <td className="px-3 py-2 font-medium text-slate-900">{rec.Title}</td>
                        <td className="px-3 py-2 text-slate-700">{rec.subjectName}</td>
                        <td className="px-3 py-2 text-center">
                          <span
                            className={`font-bold ${
                              counts.assessmentDone ? 'text-emerald-700' : 'text-slate-300'
                            }`}
                          >
                            {counts.assessmentDone ? '✓' : '—'}
                          </span>
                        </td>
                        <td className="px-3 py-2 text-center">
                          <span
                            className={`font-bold ${
                              counts.classActivityDone ? 'text-emerald-700' : 'text-slate-300'
                            }`}
                          >
                            {counts.classActivityDone ? '✓' : '—'}
                          </span>
                        </td>
                        <td className="px-3 py-2 text-center">
                          <span
                            className={`font-bold ${
                              counts.homeworkDone ? 'text-emerald-700' : 'text-slate-300'
                            }`}
                          >
                            {counts.homeworkDone ? '✓' : '—'}
                          </span>
                        </td>
                        <td className="px-3 py-2 text-end font-mono-num font-bold text-slate-900 tabular-nums">
                          {counts.checksDone}/3 ({counts.percentage}%)
                        </td>
                        <td className="px-3 py-2 text-[11px] text-slate-600">
                          {rec.RecordedByName}
                          {rec.UpdatedByManagerName
                            ? ` (${tri('مدیر', 'مدیر', 'Mgr')}: ${rec.UpdatedByManagerName})`
                            : ''}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
