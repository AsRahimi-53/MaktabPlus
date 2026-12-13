import React, { useMemo } from 'react';
import { useDatabase } from '../../context/DatabaseContext';
import { useI18n } from '../../context/I18nContext';
import { ExportButtons } from '../common/ExportButtons';
import { EmptyState } from '../common/StatusText';
import { computeExamAnalytics } from '../../logic/grades';

export const ExamStatisticsTab: React.FC = () => {
  const { db, activeYearId } = useDatabase();
  const { tri } = useI18n();

  const summary = useMemo(
    () => (db ? computeExamAnalytics(db, activeYearId) : null),
    [db, activeYearId],
  );

  if (!db || !summary) return null;

  const activeYearName = db.schoolYears.find((y) => y.Id === activeYearId)?.YearName || '';
  const { classStats, subjectStats, totals } = summary;

  // SVG Donut geometry for annual verdicts
  const radius = 44;
  const circumference = 2 * Math.PI * radius;
  const totalStudentsSafe = Math.max(1, totals.enrolledStudents);
  const segPass = (totals.combined.pass / totalStudentsSafe) * circumference;
  const segCond = (totals.combined.conditional / totalStudentsSafe) * circumference;
  const segRepeat = (totals.combined.repeat / totalStudentsSafe) * circumference;
  const segPending = (totals.combined.pending / totalStudentsSafe) * circumference;

  const midSubTotalSafe = Math.max(1, totals.midterm.subjectEntries);
  const midPassShare =
    totals.midterm.subjectEntries > 0
      ? Math.round((totals.midterm.subjectPass / midSubTotalSafe) * 100)
      : 0;

  const classExportHeaders = [
    tri('ټولګی', 'صنف', 'Class Section'),
    tri('شاګردان', 'شاگردان', 'Enrolled'),
    tri('څلورنیم: مضامین کامیاب/ناکام', 'چهارونیم: مضامین کامیاب/ناکام', 'Midterm: Subj Pass/Fail'),
    tri('څلورنیم اوسط٪ (۴۰)', 'اوسط چهارونیم٪ (۴۰)', 'Midterm Avg % (40)'),
    tri('کلنۍ: ثبت شوي مضامین', 'سالانه: مضامین ثبت‌شده', 'Final: Graded Entries'),
    tri('کلنۍ اوسط٪ (۶۰)', 'اوسط سالانه٪ (۶۰)', 'Final Avg % (60)'),
    tri('عمومي: بریالي', 'عمومی: کامیاب', 'Annual Pass'),
    tri('عمومي: مشروط', 'عمومی: مشروط', 'Annual Cond.'),
    tri('عمومي: تکرار', 'عمومی: تکرار', 'Annual Repeat'),
    tri('عمومي اوسط٪ (۱۰۰)', 'اوسط عمومی٪ (۱۰۰)', 'Combined Avg % (100)'),
  ];

  const classExportRows = classStats.map((c) => [
    c.className,
    c.enrolledCount,
    `${c.midterm.subjectPass}/${c.midterm.subjectFail}`,
    c.midterm.subjectEntries > 0 ? `${c.midterm.avgPct}%` : '—',
    c.final.subjectEntries,
    c.final.subjectEntries > 0 ? `${c.final.avgPct}%` : '—',
    c.combined.pass,
    c.combined.conditional,
    c.combined.repeat,
    c.combined.studentsEvaluated > 0 ? `${c.combined.avgPct}%` : '—',
  ]);

  const subjectExportHeaders = [
    tri('کوډ', 'کود', 'Code'),
    tri('مضمون', 'مضمون', 'Subject'),
    tri('تقریري', 'تقریری', 'Oral'),
    tri('څلورنیم کامیاب/ناکام', 'چهارونیم کامیاب/ناکام', 'Midterm Pass/Fail'),
    tri('څلورنیم اوسط (۴۰)', 'اوسط چهارونیم (۴۰)', 'Midterm Avg /40'),
    tri('کلنۍ اوسط (۶۰)', 'اوسط سالانه (۶۰)', 'Final Avg /60'),
    tri('عمومي کامیاب/ناکام', 'عمومی کامیاب/ناکام', 'Combined Pass/Fail'),
    tri('عمومي اوسط (۱۰۰)', 'اوسط عمومی (۱۰۰)', 'Combined Avg /100'),
  ];

  const subjectExportRows = subjectStats.map((s) => [
    s.subjectCode,
    s.subjectName,
    s.hasOral ? tri('لري', 'دارد', 'Yes') : tri('نلري', 'ندارد', 'No'),
    `${s.midtermPassCount}/${s.midtermFailCount}`,
    s.midtermEntries > 0 ? `${s.midtermAvgMarks} (${s.midtermAvgPct}%)` : '—',
    s.finalEntries > 0 ? `${s.finalAvgMarks} (${s.finalAvgPct}%)` : '—',
    `${s.combinedPassCount}/${s.combinedFailCount}`,
    s.combinedEntries > 0 ? `${s.combinedAvgMarks}%` : '—',
  ]);

  return (
    <div className="space-y-6" data-testid="exam-statistics-tab">
      {/* Header + Export Strip */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-5 py-4">
        <div>
          <h3 className="text-sm font-bold text-slate-900">
            {tri(
              'د ازموینو عمومي احصایوي معلومات او انفوګرافیک',
              'معلومات احصائیوی عمومی و اینفوگرافیک امتحانات',
              'Overall Exam Statistics & Infographics',
            )}
          </h3>
          <p className="mt-0.5 text-xs text-slate-500">
            {tri(
              `تعلیمي کال ${activeYearName} — د څلورنیم میاشتنۍ (۴۰)، کلنۍ (۶۰) او وروستۍ پایلې (۱۰۰) دقیقه جلا احصایه`,
              `سال تعلیمی ${activeYearName} — احصائیه دقیق و جداگانه چهارونیم ماهه (۴۰)، سالانه (۶۰) و نتیجه نهایی (۱۰۰)`,
              `Academic Year ${activeYearName} — Separated Midterm (40), Final (60) & Combined (100) analytics`,
            )}
          </p>
        </div>
        <ExportButtons
          title={`${tri('د ازموینو عمومي احصایه', 'احصائیه عمومی امتحانات', 'Overall Exam Statistics')} (${activeYearName})`}
          filename={`exam-statistics-${activeYearId}`}
          headers={classExportHeaders}
          rows={classExportRows}
          extraSheets={[
            {
              sheetName: tri('مضامین', 'مضامین', 'Subjects'),
              headers: subjectExportHeaders,
              rows: subjectExportRows,
            },
          ]}
        />
      </div>

      {/* 4 KPI Summary Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <div className="text-xs font-medium text-slate-500">
            {tri('ټول شامل زده کوونکي', 'کل شاگردان شامل', 'Enrolled Students')}
          </div>
          <div className="mt-2 text-2xl font-bold font-mono-num text-slate-900 tabular-nums">
            {totals.enrolledStudents}
          </div>
          <div className="mt-1 text-[11px] text-slate-500 tabular-nums">
            {tri('ارزول شوي', 'ارزیابی‌شده', 'Evaluated')}: {totals.combined.studentsEvaluated} ·{' '}
            {tri('بې نمرې', 'بدون نمره', 'Pending')}: {totals.combined.pending}
          </div>
        </div>

        <div className="rounded-xl border border-teal-200/80 bg-white p-4">
          <div className="text-xs font-medium text-teal-800">
            {tri('څلورنیم میاشتنۍ ازموینه (۴۰)', 'امتحان چهارونیم ماهه (۴۰)', 'Midterm Exam (40)')}
          </div>
          <div className="mt-2 text-2xl font-bold font-mono-num text-teal-900 tabular-nums">
            {totals.midterm.subjectEntries > 0 ? `${totals.midterm.avgPct}%` : '—'}
          </div>
          <div className="mt-1 text-[11px] text-slate-600 tabular-nums">
            {tri('کامیاب مضامین', 'مضامین کامیاب', 'Subj Pass')}:{' '}
            <span className="font-semibold text-emerald-700">{totals.midterm.subjectPass}</span> ·{' '}
            {tri('ناکام', 'ناکام', 'Fail')}:{' '}
            <span className="font-semibold text-rose-700">{totals.midterm.subjectFail}</span>
          </div>
        </div>

        <div className="rounded-xl border border-sky-200/80 bg-white p-4">
          <div className="text-xs font-medium text-sky-800">
            {tri('کلنۍ ازموینه (۶۰)', 'امتحان سالانه (۶۰)', 'Final Exam (60)')}
          </div>
          <div className="mt-2 text-2xl font-bold font-mono-num text-sky-900 tabular-nums">
            {totals.final.subjectEntries > 0 ? `${totals.final.avgPct}%` : '—'}
          </div>
          <div className="mt-1 text-[11px] text-slate-600 tabular-nums">
            {tri('ثبت شوي مضامین', 'مضامین ثبت‌شده', 'Graded entries')}:{' '}
            <span className="font-semibold text-slate-800">{totals.final.subjectEntries}</span> ·{' '}
            {tri('زده کوونکي', 'شاگردان', 'Students')}: {totals.final.studentsGraded}
          </div>
        </div>

        <div className="rounded-xl border border-emerald-200/80 bg-white p-4">
          <div className="text-xs font-medium text-emerald-800">
            {tri('وروستۍ عمومي پایله (۱۰۰)', 'نتیجه عمومی سالانه (۱۰۰)', 'Combined Annual (100)')}
          </div>
          <div className="mt-2 text-2xl font-bold font-mono-num text-emerald-900 tabular-nums">
            {totals.combined.studentsEvaluated > 0 ? `${totals.combined.avgPct}%` : '—'}
          </div>
          <div className="mt-1 text-[11px] text-slate-600 tabular-nums">
            <span className="text-emerald-700 font-semibold">
              {tri('بریالي', 'کامیاب', 'Pass')}: {totals.combined.pass}
            </span>{' '}
            ·{' '}
            <span className="text-amber-700 font-semibold">
              {tri('مشروط', 'مشروط', 'Cond')}: {totals.combined.conditional}
            </span>{' '}
            ·{' '}
            <span className="text-rose-700 font-semibold">
              {tri('تکرار', 'تکرار', 'Repeat')}: {totals.combined.repeat}
            </span>
          </div>
        </div>
      </div>

      {/* Infographics Section: Donut + Separated Exam Bars + Class & Subject Charts */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-stretch">
        {/* Infographic A: Annual Verdict Donut & Midterm vs Final Performance Gauges */}
        <div className="rounded-xl border border-slate-200 bg-white p-6 space-y-6">
          <div className="border-b border-slate-100 pb-3">
            <h4 className="text-sm font-semibold text-slate-900">
              {tri(
                'د کلنۍ پایلې او ازموینو پرتله‌ییز انفوګرافیک',
                'اینفوگرافیک مقایسه نتایج سالانه و امتحانات',
                'Annual Verdicts & Exam Phase Breakdown',
              )}
            </h4>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-[140px_1fr] gap-5 items-center">
            <div className="relative mx-auto w-[124px] h-[124px] flex items-center justify-center">
              <svg viewBox="0 0 112 112" className="w-full h-full -rotate-90" aria-label="Annual exam verdict chart">
                <circle
                  cx="56"
                  cy="56"
                  r={radius}
                  fill="none"
                  stroke="#F1F5F9"
                  strokeWidth="12"
                />
                {totals.enrolledStudents > 0 && (
                  <>
                    <circle
                      cx="56"
                      cy="56"
                      r={radius}
                      fill="none"
                      stroke="#059669"
                      strokeWidth="12"
                      strokeDasharray={`${segPass} ${circumference}`}
                      strokeDashoffset={0}
                    />
                    <circle
                      cx="56"
                      cy="56"
                      r={radius}
                      fill="none"
                      stroke="#D97706"
                      strokeWidth="12"
                      strokeDasharray={`${segCond} ${circumference}`}
                      strokeDashoffset={-segPass}
                    />
                    <circle
                      cx="56"
                      cy="56"
                      r={radius}
                      fill="none"
                      stroke="#E11D48"
                      strokeWidth="12"
                      strokeDasharray={`${segRepeat} ${circumference}`}
                      strokeDashoffset={-(segPass + segCond)}
                    />
                    <circle
                      cx="56"
                      cy="56"
                      r={radius}
                      fill="none"
                      stroke="#CBD5E1"
                      strokeWidth="12"
                      strokeDasharray={`${segPending} ${circumference}`}
                      strokeDashoffset={-(segPass + segCond + segRepeat)}
                    />
                  </>
                )}
              </svg>
              <div className="absolute inset-0 flex flex-col items-center justify-center">
                <span className="text-lg font-bold font-mono-num text-slate-900 tabular-nums">
                  {totals.combined.studentsEvaluated > 0 ? `${totals.combined.avgPct}%` : '—'}
                </span>
                <span className="text-[10px] text-slate-500">
                  {tri('عمومي اوسط', 'اوسط عمومی', 'Combined')}
                </span>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2.5 text-xs">
              <div className="rounded-lg bg-emerald-50/70 border border-emerald-100 p-2.5">
                <div className="text-emerald-800">{tri('بریالي (۴۰ او پورته)', 'کامیاب (۴۰ و بالاتر)', 'Pass (All 40+)')}</div>
                <div className="mt-0.5 text-lg font-bold font-mono-num text-emerald-950 tabular-nums">
                  {totals.combined.pass}
                </div>
              </div>
              <div className="rounded-lg bg-amber-50/70 border border-amber-100 p-2.5">
                <div className="text-amber-800">{tri('مشروط (۱ تر ۳ مضامین)', 'مشروط (۱ تا ۳ مضمون)', 'Conditional (1–3)')}</div>
                <div className="mt-0.5 text-lg font-bold font-mono-num text-amber-950 tabular-nums">
                  {totals.combined.conditional}
                </div>
              </div>
              <div className="rounded-lg bg-rose-50/70 border border-rose-100 p-2.5">
                <div className="text-rose-800">{tri('ټولګي تکرار (تر ۳ زیات)', 'تکرار صنف (بیش از ۳)', 'Repeat (4+ failed)')}</div>
                <div className="mt-0.5 text-lg font-bold font-mono-num text-rose-950 tabular-nums">
                  {totals.combined.repeat}
                </div>
              </div>
              <div className="rounded-lg bg-slate-100/80 border border-slate-200 p-2.5">
                <div className="text-slate-700">{tri('بې نمرې / پاتې', 'بدون نمره / باقی', 'Pending')}</div>
                <div className="mt-0.5 text-lg font-bold font-mono-num text-slate-900 tabular-nums">
                  {totals.combined.pending}
                </div>
              </div>
            </div>
          </div>

          {/* Separated Midterm 40 vs Final 60 vs Combined 100 Comparison Bars */}
          <div className="border-t border-slate-100 pt-4 space-y-3">
            <div className="space-y-1">
              <div className="flex items-center justify-between text-xs">
                <span className="font-medium text-slate-800">
                  {tri('څلورنیم میاشتنۍ ازموینه (۴۰ نمرې)', 'امتحان چهارونیم ماهه (۴۰ نمره)', 'Midterm Exam (40 Marks)')}
                </span>
                <span className="font-mono-num font-bold text-teal-800 tabular-nums">
                  {totals.midterm.avgPct}% · {midPassShare}% {tri('کامیابي (۱۶ او پورته)', 'کامیابی (۱۶ و بالاتر)', 'subject pass')}
                </span>
              </div>
              <div className="h-2.5 w-full rounded bg-slate-100 overflow-hidden flex">
                {totals.midterm.subjectEntries > 0 && (
                  <>
                    <div
                      className="h-full bg-teal-600"
                      style={{ width: `${(totals.midterm.subjectPass / midSubTotalSafe) * 100}%` }}
                    />
                    <div
                      className="h-full bg-rose-500"
                      style={{ width: `${(totals.midterm.subjectFail / midSubTotalSafe) * 100}%` }}
                    />
                  </>
                )}
              </div>
            </div>

            <div className="space-y-1">
              <div className="flex items-center justify-between text-xs">
                <span className="font-medium text-slate-800">
                  {tri('کلنۍ ازموینه (۶۰ نمرې)', 'امتحان سالانه (۶۰ نمره)', 'Final Exam (60 Marks)')}
                </span>
                <span className="font-mono-num font-bold text-sky-800 tabular-nums">
                  {totals.final.avgPct}% ({totals.final.subjectEntries} {tri('مضامین', 'مضمون', 'entries')})
                </span>
              </div>
              <div className="h-2.5 w-full rounded bg-slate-100 overflow-hidden">
                <div
                  className="h-full rounded bg-sky-600 transition-all"
                  style={{ width: `${Math.min(100, totals.final.avgPct)}%` }}
                />
              </div>
            </div>

            <div className="space-y-1">
              <div className="flex items-center justify-between text-xs">
                <span className="font-medium text-slate-800">
                  {tri('عمومي کلنۍ مجموعه (۱۰۰ نمرې)', 'مجموع عمومی سالانه (۱۰۰ نمره)', 'Combined Annual (100 Marks)')}
                </span>
                <span className="font-mono-num font-bold text-emerald-800 tabular-nums">
                  {totals.combined.avgPct}%
                </span>
              </div>
              <div className="h-2.5 w-full rounded bg-slate-100 overflow-hidden">
                <div
                  className="h-full rounded bg-emerald-600 transition-all"
                  style={{ width: `${Math.min(100, totals.combined.avgPct)}%` }}
                />
              </div>
            </div>
          </div>
        </div>

        {/* Infographic B: Class-by-Class & Subject-by-Subject Performance Bars */}
        <div className="rounded-xl border border-slate-200 bg-white p-6 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
            <h4 className="text-sm font-semibold text-slate-900">
              {tri(
                'د ټولګیو او مضامینو د نمرو پرتله‌ییز ګراف',
                'گراف مقایسه‌ای نمرات صنوف و مضامین',
                'Class & Subject Performance Comparison',
              )}
            </h4>
            <div className="flex items-center gap-3 text-[11px] text-slate-600">
              <span className="inline-flex items-center gap-1">
                <span className="w-2.5 h-2.5 rounded-sm bg-teal-600 inline-block" />
                {tri('څلورنیم (۴۰)', 'چهارونیم (۴۰)', 'Midterm')}
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="w-2.5 h-2.5 rounded-sm bg-sky-600 inline-block" />
                {tri('کلنۍ (۶۰)', 'سالانه (۶۰)', 'Final')}
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="w-2.5 h-2.5 rounded-sm bg-emerald-600 inline-block" />
                {tri('عمومي (۱۰۰)', 'عمومی (۱۰۰)', 'Combined')}
              </span>
            </div>
          </div>

          {/* By Class Section */}
          <div className="space-y-3">
            <div className="text-xs font-semibold text-slate-700">
              {tri('د ټولګیو اوسط فیصدي', 'اوسط فیصدی به تفکیک صنف', 'Average Percentage by Class')}
            </div>
            {classStats.length === 0 ? (
              <p className="text-xs text-slate-400">{tri('معلومات نشته', 'اطلاعاتی نیست', 'No records')}</p>
            ) : (
              classStats.map((c) => (
                <div key={c.classSectionId} className="space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-medium text-slate-800">{c.className}</span>
                    <span className="font-mono-num text-[11px] text-slate-600 tabular-nums">
                      {c.midterm.subjectEntries > 0 ? `${c.midterm.avgPct}%` : '—'} /{' '}
                      {c.final.subjectEntries > 0 ? `${c.final.avgPct}%` : '—'} /{' '}
                      <strong className="text-slate-900">
                        {c.combined.studentsEvaluated > 0 ? `${c.combined.avgPct}%` : '—'}
                      </strong>
                    </span>
                  </div>
                  <div className="grid grid-cols-3 gap-1.5">
                    <div className="h-2 rounded bg-slate-100 overflow-hidden" title="Midterm %">
                      <div
                        className="h-full rounded bg-teal-600"
                        style={{ width: `${Math.min(100, c.midterm.avgPct)}%` }}
                      />
                    </div>
                    <div className="h-2 rounded bg-slate-100 overflow-hidden" title="Final %">
                      <div
                        className="h-full rounded bg-sky-600"
                        style={{ width: `${Math.min(100, c.final.avgPct)}%` }}
                      />
                    </div>
                    <div className="h-2 rounded bg-slate-100 overflow-hidden" title="Combined %">
                      <div
                        className="h-full rounded bg-emerald-600"
                        style={{ width: `${Math.min(100, c.combined.avgPct)}%` }}
                      />
                    </div>
                  </div>
                </div>
              ))
            )}
          </div>

          {/* By Subject */}
          <div className="border-t border-slate-100 pt-4 space-y-2.5">
            <div className="text-xs font-semibold text-slate-700">
              {tri('د مضامینو اوسط (څلورنیم ۴۰ + کلنۍ ۶۰ = ۱۰۰)', 'اوسط مضامین (چهارونیم ۴۰ + سالانه ۶۰ = ۱۰۰)', 'Subject Averages (40 + 60 = 100)')}
            </div>
            {subjectStats.length === 0 ? (
              <p className="text-xs text-slate-400">{tri('معلومات نشته', 'اطلاعاتی نیست', 'No records')}</p>
            ) : (
              subjectStats.slice(0, 6).map((s) => (
                <div key={s.subjectId} className="space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-medium text-slate-800 truncate">
                      {s.subjectName}
                    </span>
                    <span className="font-mono-num text-[11px] text-slate-600 tabular-nums shrink-0">
                      {s.midtermEntries > 0 ? `${s.midtermAvgMarks}/40` : '—'} ·{' '}
                      {s.finalEntries > 0 ? `${s.finalAvgMarks}/60` : '—'} ·{' '}
                      <strong className="text-emerald-800">
                        {s.combinedEntries > 0 ? `${s.combinedAvgMarks}/100` : '—'}
                      </strong>
                    </span>
                  </div>
                  <div className="h-2 w-full rounded bg-slate-100 overflow-hidden flex">
                    {s.combinedEntries > 0 && (
                      <>
                        <div
                          className="h-full bg-teal-600"
                          style={{ width: `${Math.min(40, s.midtermAvgMarks)}%` }}
                        />
                        <div
                          className="h-full bg-sky-600"
                          style={{ width: `${Math.min(60, s.finalAvgMarks)}%` }}
                        />
                      </>
                    )}
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      </div>

      {/* Table 1: Class-wise Separated Exam Statistics Table */}
      <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
        <div className="flex items-center justify-between border-b border-slate-100 px-5 py-3.5">
          <h4 className="text-sm font-semibold text-slate-900">
            {tri(
              'د ټولګیو پر اساس د ازموینو احصایوي جدول (څلورنیم ۴۰ او کلنۍ ۶۰ جلا)',
              'جدول احصائیوی امتحانات به تفکیک صنف (چهارونیم ۴۰ و سالانه ۶۰ جداگانه)',
              'Class-wise Exam Statistical Table (Midterm 40 & Final 60 Separated)',
            )}
          </h4>
        </div>
        {classStats.length === 0 ? (
          <EmptyState title={tri('هیڅ ټولګی ونه موندل شو.', 'صنفی یافت نشد.', 'No class sections found.')} />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-start text-xs">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                <tr>
                  <th className="px-4 py-3 text-start font-semibold">{tri('ټولګی', 'صنف', 'Class')}</th>
                  <th className="px-3 py-3 text-end font-semibold">{tri('شاګردان', 'شاگردان', 'Enrolled')}</th>
                  <th className="px-3 py-3 text-end font-semibold text-teal-800">
                    {tri('څلورنیم: کامیاب/ناکام مضامین', 'چهارونیم: کامیاب/ناکام', 'Midterm: Subj Pass/Fail')}
                  </th>
                  <th className="px-3 py-3 text-end font-semibold text-teal-800">
                    {tri('څلورنیم اوسط (۴۰)', 'اوسط چهارونیم (۴۰)', 'Midterm % (40)')}
                  </th>
                  <th className="px-3 py-3 text-end font-semibold text-sky-800">
                    {tri('کلنۍ: ثبت شوي', 'سالانه: ثبت‌شده', 'Final Entries')}
                  </th>
                  <th className="px-3 py-3 text-end font-semibold text-sky-800">
                    {tri('کلنۍ اوسط (۶۰)', 'اوسط سالانه (۶۰)', 'Final % (60)')}
                  </th>
                  <th className="px-3 py-3 text-end font-semibold text-emerald-700">
                    {tri('بریالي', 'کامیاب', 'Pass')}
                  </th>
                  <th className="px-3 py-3 text-end font-semibold text-amber-700">
                    {tri('مشروط', 'مشروط', 'Cond.')}
                  </th>
                  <th className="px-3 py-3 text-end font-semibold text-rose-700">
                    {tri('تکرار', 'تکرار', 'Repeat')}
                  </th>
                  <th className="px-4 py-3 text-end font-semibold text-slate-900">
                    {tri('عمومي اوسط (۱۰۰)', 'اوسط عمومی (۱۰۰)', 'Combined % (100)')}
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {classStats.map((c) => (
                  <tr key={c.classSectionId} className="hover:bg-slate-50">
                    <td className="px-4 py-3 font-medium text-slate-900 whitespace-nowrap">{c.className}</td>
                    <td className="px-3 py-3 text-end font-mono-num tabular-nums text-slate-700">
                      {c.enrolledCount}
                    </td>
                    <td className="px-3 py-3 text-end font-mono-num tabular-nums text-slate-700">
                      {c.midterm.subjectEntries > 0 ? (
                        <>
                          <span className="text-emerald-700 font-semibold">{c.midterm.subjectPass}</span>
                          {' / '}
                          <span className="text-rose-700 font-semibold">{c.midterm.subjectFail}</span>
                        </>
                      ) : (
                        '—'
                      )}
                    </td>
                    <td className="px-3 py-3 text-end font-mono-num tabular-nums font-semibold text-teal-800">
                      {c.midterm.subjectEntries > 0 ? `${c.midterm.avgPct}%` : '—'}
                    </td>
                    <td className="px-3 py-3 text-end font-mono-num tabular-nums text-slate-700">
                      {c.final.subjectEntries > 0 ? c.final.subjectEntries : '—'}
                    </td>
                    <td className="px-3 py-3 text-end font-mono-num tabular-nums font-semibold text-sky-800">
                      {c.final.subjectEntries > 0 ? `${c.final.avgPct}%` : '—'}
                    </td>
                    <td className="px-3 py-3 text-end font-mono-num tabular-nums font-semibold text-emerald-700">
                      {c.combined.pass}
                    </td>
                    <td className="px-3 py-3 text-end font-mono-num tabular-nums font-semibold text-amber-700">
                      {c.combined.conditional}
                    </td>
                    <td className="px-3 py-3 text-end font-mono-num tabular-nums font-semibold text-rose-700">
                      {c.combined.repeat}
                    </td>
                    <td className="px-4 py-3 text-end font-mono-num tabular-nums font-bold text-slate-900">
                      {c.combined.studentsEvaluated > 0 ? `${c.combined.avgPct}%` : '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot className="bg-slate-50 border-t border-slate-200 font-semibold text-slate-900">
                <tr>
                  <td className="px-4 py-3">{tri('مجموعه / عمومي اوسط', 'مجموع / اوسط کل', 'Total / Overall')}</td>
                  <td className="px-3 py-3 text-end font-mono-num tabular-nums">{totals.enrolledStudents}</td>
                  <td className="px-3 py-3 text-end font-mono-num tabular-nums">
                    <span className="text-emerald-700">{totals.midterm.subjectPass}</span>
                    {' / '}
                    <span className="text-rose-700">{totals.midterm.subjectFail}</span>
                  </td>
                  <td className="px-3 py-3 text-end font-mono-num tabular-nums text-teal-800">
                    {totals.midterm.subjectEntries > 0 ? `${totals.midterm.avgPct}%` : '—'}
                  </td>
                  <td className="px-3 py-3 text-end font-mono-num tabular-nums">
                    {totals.final.subjectEntries}
                  </td>
                  <td className="px-3 py-3 text-end font-mono-num tabular-nums text-sky-800">
                    {totals.final.subjectEntries > 0 ? `${totals.final.avgPct}%` : '—'}
                  </td>
                  <td className="px-3 py-3 text-end font-mono-num tabular-nums text-emerald-700">
                    {totals.combined.pass}
                  </td>
                  <td className="px-3 py-3 text-end font-mono-num tabular-nums text-amber-700">
                    {totals.combined.conditional}
                  </td>
                  <td className="px-3 py-3 text-end font-mono-num tabular-nums text-rose-700">
                    {totals.combined.repeat}
                  </td>
                  <td className="px-4 py-3 text-end font-mono-num tabular-nums text-slate-900">
                    {totals.combined.studentsEvaluated > 0 ? `${totals.combined.avgPct}%` : '—'}
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>
        )}
      </div>

      {/* Table 2: Subject-wise Exam Statistics Table */}
      <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
        <div className="flex items-center justify-between border-b border-slate-100 px-5 py-3.5">
          <h4 className="text-sm font-semibold text-slate-900">
            {tri(
              'د مضامینو پر اساس د ازموینو احصایوي جدول',
              'جدول احصائیوی امتحانات به تفکیک مضمون',
              'Subject-wise Exam Statistical Table',
            )}
          </h4>
        </div>
        {subjectStats.length === 0 ? (
          <EmptyState title={tri('مضمون ونه موندل شو.', 'مضمونی یافت نشد.', 'No subjects found.')} />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-start text-xs">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                <tr>
                  <th className="px-4 py-3 text-start font-semibold">{tri('کوډ', 'کود', 'Code')}</th>
                  <th className="px-4 py-3 text-start font-semibold">{tri('مضمون', 'مضمون', 'Subject')}</th>
                  <th className="px-3 py-3 text-start font-semibold">{tri('تقریري', 'تقریری', 'Oral')}</th>
                  <th className="px-3 py-3 text-end font-semibold text-teal-800">
                    {tri('څلورنیم: کامیاب/ناکام', 'چهارونیم: کامیاب/ناکام', 'Midterm Pass/Fail')}
                  </th>
                  <th className="px-3 py-3 text-end font-semibold text-teal-800">
                    {tri('څلورنیم اوسط (۴۰)', 'اوسط چهارونیم (۴۰)', 'Midterm Avg (40)')}
                  </th>
                  <th className="px-3 py-3 text-end font-semibold text-sky-800">
                    {tri('کلنۍ اوسط (۶۰)', 'اوسط سالانه (۶۰)', 'Final Avg (60)')}
                  </th>
                  <th className="px-3 py-3 text-end font-semibold text-emerald-800">
                    {tri('عمومي: کامیاب/ناکام', 'عمومی: کامیاب/ناکام', 'Combined Pass/Fail')}
                  </th>
                  <th className="px-4 py-3 text-end font-semibold text-slate-900">
                    {tri('عمومي اوسط (۱۰۰)', 'اوسط عمومی (۱۰۰)', 'Combined Avg (100)')}
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {subjectStats.map((s) => (
                  <tr key={s.subjectId} className="hover:bg-slate-50">
                    <td className="px-4 py-3 font-mono-num text-slate-500 whitespace-nowrap">{s.subjectCode}</td>
                    <td className="px-4 py-3 font-medium text-slate-900 whitespace-nowrap">{s.subjectName}</td>
                    <td className="px-3 py-3 text-slate-600 whitespace-nowrap">
                      {s.hasOral ? tri('لري', 'دارد', 'Yes') : tri('بې له تقریري', 'بدون تقریری', 'Written')}
                    </td>
                    <td className="px-3 py-3 text-end font-mono-num tabular-nums">
                      {s.midtermEntries > 0 ? (
                        <>
                          <span className="text-emerald-700 font-semibold">{s.midtermPassCount}</span>
                          {' / '}
                          <span className="text-rose-700 font-semibold">{s.midtermFailCount}</span>
                        </>
                      ) : (
                        '—'
                      )}
                    </td>
                    <td className="px-3 py-3 text-end font-mono-num tabular-nums font-semibold text-teal-800">
                      {s.midtermEntries > 0 ? `${s.midtermAvgMarks}/40 (${s.midtermAvgPct}%)` : '—'}
                    </td>
                    <td className="px-3 py-3 text-end font-mono-num tabular-nums font-semibold text-sky-800">
                      {s.finalEntries > 0 ? `${s.finalAvgMarks}/60 (${s.finalAvgPct}%)` : '—'}
                    </td>
                    <td className="px-3 py-3 text-end font-mono-num tabular-nums">
                      {s.combinedEntries > 0 ? (
                        <>
                          <span className="text-emerald-700 font-semibold">{s.combinedPassCount}</span>
                          {' / '}
                          <span className="text-rose-700 font-semibold">{s.combinedFailCount}</span>
                        </>
                      ) : (
                        '—'
                      )}
                    </td>
                    <td className="px-4 py-3 text-end font-mono-num tabular-nums font-bold text-slate-900">
                      {s.combinedEntries > 0 ? `${s.combinedAvgMarks}%` : '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};
