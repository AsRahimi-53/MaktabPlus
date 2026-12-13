import React, { useMemo, useState } from 'react';
import {
  ArrowUpRight,
  BarChart3,
  BookCopy,
  BookOpen,
  CalendarClock,
  ClipboardCheck,
  CreditCard,
  GraduationCap,
  Layers,
  Users,
  Wallet,
} from 'lucide-react';
import { useDatabase } from '../context/DatabaseContext';
import { useI18n } from '../context/I18nContext';
import { computeDashboardAnalytics } from '../logic/analytics';
import { canAccessModule } from '../logic/permissions';
import { formatShamsiDate } from '../utils/date';
import { getPersonnelTypeLabel } from '../utils/labels';
import type { ModuleKey } from '../i18n/translations';

interface DashboardViewProps {
  onNavigate: (mod: ModuleKey) => void;
}

export const DashboardView: React.FC<DashboardViewProps> = ({ onNavigate }) => {
  const { db, activeYearId, userAccess } = useDatabase();
  const { lang, t, tri } = useI18n();
  const [attMode, setAttMode] = useState<'today' | 'overall'>('today');

  const analytics = useMemo(
    () => (db ? computeDashboardAnalytics(db, activeYearId) : null),
    [db, activeYearId],
  );

  if (!db || !analytics) return null;

  const school = db.schools[0];
  const activeStudents = db.students.filter((s) => s.Status === 'Active').length;
  const activePersonnel = db.personnel.filter((p) => p.Status === 'Active').length;
  const activeClassSections = analytics.classSummaries.length;
  const finance = analytics.financeSummary;
  const {
    attendanceStats,
    classSummaries,
    personnelBreakdown,
    examResultBreakdown,
    examAnalytics,
    financeByCategory,
    operationsSummary,
    assetValuation,
  } = analytics;
  const pendingTasks = db.tasks.filter((tk) => tk.Status !== 'Completed');

  const kpis = [
    {
      label: t.dashboard.totalStudents,
      value: activeStudents,
      sub: `${db.students.length} ${tri('ټول ثبت شوي', 'کل ثبت‌شده', 'total registered')}`,
      icon: GraduationCap,
      iconBg: 'bg-teal-50 text-teal-700',
      target: 'students' as ModuleKey,
    },
    {
      label: t.dashboard.totalPersonnel,
      value: activePersonnel,
      sub: `${db.personnel.filter((p) => p.PersonnelType === 'Teacher' || p.PersonnelType === 'Mudarris').length} ${tri('استادان او مدرسین', 'اساتید و مدرسین', 'teachers & mudarris')}`,
      icon: Users,
      iconBg: 'bg-sky-50 text-sky-700',
      target: 'personnel' as ModuleKey,
    },
    {
      label: t.dashboard.activeClasses,
      value: activeClassSections,
      sub: `${db.subjects.filter((s) => s.IsActive).length} ${tri('فعال مضامین', 'مضامین فعال', 'active subjects')}`,
      icon: Layers,
      iconBg: 'bg-emerald-50 text-emerald-700',
      target: 'classes' as ModuleKey,
    },
    {
      label: t.dashboard.netBalance,
      value: `${finance.netBalance.toLocaleString()} ${t.currency}`,
      sub: `${attendanceStats.attendanceRate}% ${tri('حاضري', 'حاضری', 'Att.')} (${attendanceStats.total}) · ${operationsSummary.activeLoans} ${tri('امانت', 'امانت', 'Loans')}`,
      icon: Wallet,
      iconBg: 'bg-amber-50 text-amber-700',
      target: 'finance' as ModuleKey,
    },
  ];

  const quickActions: { label: string; module: ModuleKey; icon: React.ComponentType<{ className?: string }> }[] = (
    [
      { label: tri('د شاګرد ثبت', 'ثبت شاگرد', 'Register Student'), module: 'students' as ModuleKey, icon: GraduationCap },
      { label: tri('د هویت کارتونه', 'کارت‌های هویت', 'ID Cards'), module: 'idcards' as ModuleKey, icon: CreditCard },
      { label: tri('د حاضري اخیستل', 'گرفتن حاضری', 'Take Attendance'), module: 'attendance' as ModuleKey, icon: ClipboardCheck },
      { label: tri('درسي مهالویش', 'تقسیم اوقات', 'Timetable'), module: 'timetable' as ModuleKey, icon: CalendarClock },
      { label: tri('عمومي کتابتون', 'کتابخانه عمومی', 'General Library'), module: 'library' as ModuleKey, icon: BookOpen },
      { label: tri('درسي کتابونه او قرطاسیه', 'کتب درسی و قرطاسیه', 'Textbooks & Stationery'), module: 'textbooks' as ModuleKey, icon: BookCopy },
      { label: tri('راپورونه', 'گزارش‌ها', 'Reports'), module: 'reports' as ModuleKey, icon: BarChart3 },
    ]
  ).filter((a) => canAccessModule(userAccess, a.module));

  const displayedAtt =
    attMode === 'today'
      ? {
          total: attendanceStats.todayTotal,
          present: attendanceStats.todayPresent,
          absent: attendanceStats.todayAbsent,
          sick: attendanceStats.todaySick,
          late: attendanceStats.todayLate,
          excused: attendanceStats.todayExcused,
          rate: attendanceStats.todayAttendanceRate,
        }
      : {
          total: attendanceStats.total,
          present: attendanceStats.present,
          absent: attendanceStats.absent,
          sick: attendanceStats.sick,
          late: attendanceStats.late,
          excused: attendanceStats.excused,
          rate: attendanceStats.attendanceRate,
        };

  // SVG Donut chart geometry (r = 44, C ≈ 276.46)
  const radius = 44;
  const circumference = 2 * Math.PI * radius;
  const attTotalSafe = Math.max(1, displayedAtt.total);
  const segPresent = (displayedAtt.present / attTotalSafe) * circumference;
  const segLate = (displayedAtt.late / attTotalSafe) * circumference;
  const segExcused = (displayedAtt.excused / attTotalSafe) * circumference;
  const segSick = (displayedAtt.sick / attTotalSafe) * circumference;
  const segAbsent = (displayedAtt.absent / attTotalSafe) * circumference;

  const isMadrasa =
    school?.InstitutionType === 'Madrasa' ||
    school?.LevelType === 'Madrasa' ||
    school?.LevelType === 'DarulUloom';
  const institutionLabel = isMadrasa
    ? tri('مدرسه / دارالعلوم', 'مدرسه / دارالعلوم', 'Madrasa')
    : tri('مکتب / ښوونځی', 'مکتب', 'School');

  const maxClassStudents = Math.max(1, ...classSummaries.map((c) => c.studentCount));
  const maxFinVal = Math.max(1, finance.totalIncome, finance.totalExpenses);
  const maxPersonnelCount = Math.max(1, ...personnelBreakdown.map((p) => p.count));
  const totalGradedSafe = Math.max(1, examResultBreakdown.totalGraded);

  return (
    <div className="space-y-6">
      {/* School Overview Header Strip — Soft Pastel Sage-Teal Card */}
      <section
        data-testid="dashboard-general-info-card"
        className="rounded-xl border border-teal-200 bg-gradient-to-br from-[#E1F3EE] via-[#E8F6F2] to-[#E3EFF8] p-6"
      >
        <div className="flex flex-col xl:flex-row xl:items-center xl:justify-between gap-4">
          <div>
            <p className="text-xs font-semibold text-teal-800">
              {t.dashboard.welcomeTitle} · {institutionLabel}
            </p>
            <h2 className="mt-1 text-xl font-bold text-slate-900">
              {school?.Name || t.appName}
            </h2>
            <p className="mt-1 text-xs text-slate-600">
              {[school?.Code, school?.Province, school?.District, school?.Address]
                .filter(Boolean)
                .join(' · ')}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 no-print">
            {quickActions.map(({ label, module, icon: Icon }) => (
              <button
                key={module}
                type="button"
                onClick={() => onNavigate(module)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-teal-200/80 bg-white/90 px-3 py-2 text-xs font-medium text-slate-800 hover:bg-white hover:text-teal-900 hover:border-teal-400 transition-colors whitespace-nowrap cursor-pointer"
              >
                <Icon className="w-3.5 h-3.5 text-teal-700" />
                <span>{label}</span>
              </button>
            ))}
          </div>
        </div>
      </section>

      {/* 4-Column KPI Row */}
      <section className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        {kpis.map((kpi) => {
          const Icon = kpi.icon;
          return (
            <button
              key={kpi.label}
              type="button"
              onClick={() => onNavigate(kpi.target)}
              className="text-start rounded-xl border border-slate-200/80 bg-white p-5 hover:border-teal-300 transition-colors cursor-pointer group"
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-slate-500">{kpi.label}</span>
                <span className={`inline-flex items-center justify-center rounded-lg p-1.5 ${kpi.iconBg}`}>
                  <Icon className="w-4 h-4" />
                </span>
              </div>
              <div className="mt-3 text-2xl font-bold text-slate-900 tabular-nums">
                {kpi.value}
              </div>
              <div className="mt-2 flex items-center justify-between text-xs text-slate-500">
                <span className="truncate">{kpi.sub}</span>
                <ArrowUpRight className="w-3.5 h-3.5 text-slate-400 group-hover:text-teal-700 shrink-0" />
              </div>
            </button>
          );
        })}
      </section>

      {/* Infographic Analytics Section */}
      <section className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-stretch" data-testid="dashboard-infographics">
        {/* Infographic 1: Attendance Donut & Students per Class Bars */}
        <div className="rounded-xl border border-slate-200/80 bg-white p-6 space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
            <h3 className="text-sm font-semibold text-slate-900">
              {tri('د حاضري او ټولګیو انفوګرافیک', 'اینفوگرافیک حاضری و صنوف', 'Attendance & Class Infographic')}
            </h3>
            <div className="flex items-center gap-2 no-print">
              <div className="inline-flex items-center gap-0.5 rounded-lg border border-slate-200 bg-slate-50 p-0.5 text-[11px]">
                <button
                  type="button"
                  onClick={() => setAttMode('today')}
                  className={`rounded-md px-2 py-0.5 font-medium cursor-pointer ${
                    attMode === 'today' ? 'bg-teal-700 text-white' : 'text-slate-600'
                  }`}
                >
                  {tri('نن ورځ', 'امروز', 'Today')}
                </button>
                <button
                  type="button"
                  onClick={() => setAttMode('overall')}
                  className={`rounded-md px-2 py-0.5 font-medium cursor-pointer ${
                    attMode === 'overall' ? 'bg-teal-700 text-white' : 'text-slate-600'
                  }`}
                >
                  {tri('ټول کال', 'کل سال', 'Year')}
                </button>
              </div>
              {canAccessModule(userAccess, 'attendance') && (
                <button
                  type="button"
                  onClick={() => onNavigate('attendance')}
                  className="text-xs font-medium text-teal-700 hover:underline cursor-pointer"
                >
                  {t.view}
                </button>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-[140px_1fr] gap-5 items-center">
            <div className="relative mx-auto w-[124px] h-[124px] flex items-center justify-center">
              <svg viewBox="0 0 112 112" className="w-full h-full -rotate-90" aria-label="Attendance distribution chart">
                <circle
                  cx="56"
                  cy="56"
                  r={radius}
                  fill="none"
                  stroke="#F1F5F9"
                  strokeWidth="12"
                />
                {displayedAtt.total > 0 && (
                  <>
                    <circle
                      cx="56"
                      cy="56"
                      r={radius}
                      fill="none"
                      stroke="#0F766E"
                      strokeWidth="12"
                      strokeDasharray={`${segPresent} ${circumference}`}
                      strokeDashoffset={0}
                    />
                    <circle
                      cx="56"
                      cy="56"
                      r={radius}
                      fill="none"
                      stroke="#D97706"
                      strokeWidth="12"
                      strokeDasharray={`${segLate} ${circumference}`}
                      strokeDashoffset={-segPresent}
                    />
                    <circle
                      cx="56"
                      cy="56"
                      r={radius}
                      fill="none"
                      stroke="#0284C7"
                      strokeWidth="12"
                      strokeDasharray={`${segExcused} ${circumference}`}
                      strokeDashoffset={-(segPresent + segLate)}
                    />
                    <circle
                      cx="56"
                      cy="56"
                      r={radius}
                      fill="none"
                      stroke="#4F46E5"
                      strokeWidth="12"
                      strokeDasharray={`${segSick} ${circumference}`}
                      strokeDashoffset={-(segPresent + segLate + segExcused)}
                    />
                    <circle
                      cx="56"
                      cy="56"
                      r={radius}
                      fill="none"
                      stroke="#E11D48"
                      strokeWidth="12"
                      strokeDasharray={`${segAbsent} ${circumference}`}
                      strokeDashoffset={-(segPresent + segLate + segExcused + segSick)}
                    />
                  </>
                )}
              </svg>
              <div className="absolute inset-0 flex flex-col items-center justify-center">
                <span className="text-lg font-bold text-slate-900 tabular-nums">
                  {displayedAtt.rate}%
                </span>
                <span className="text-[10px] text-slate-500">
                  {attMode === 'today' ? tri('نننۍ', 'امروز', 'Today') : tri('حاضري', 'حاضری', 'Attendance')}
                </span>
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 text-xs">
              <div className="rounded-lg bg-teal-50/70 border border-teal-100 p-2.5">
                <div className="text-teal-800">{tri('حاضر', 'حاضر', 'Present')}</div>
                <div className="mt-0.5 flex items-baseline justify-between gap-1">
                  <span className="text-base font-bold text-teal-950 tabular-nums">
                    {displayedAtt.present}
                  </span>
                  <span className="text-[10px] text-teal-700 font-mono-num tabular-nums">
                    {displayedAtt.total > 0 ? `${Math.round((displayedAtt.present / displayedAtt.total) * 100)}%` : '0%'}
                  </span>
                </div>
              </div>
              <div className="rounded-lg bg-rose-50/70 border border-rose-100 p-2.5">
                <div className="text-rose-800">{tri('غير حاضر', 'غایب', 'Absent')}</div>
                <div className="mt-0.5 flex items-baseline justify-between gap-1">
                  <span className="text-base font-bold text-rose-950 tabular-nums">
                    {displayedAtt.absent}
                  </span>
                  <span className="text-[10px] text-rose-700 font-mono-num tabular-nums">
                    {displayedAtt.total > 0 ? `${Math.round((displayedAtt.absent / displayedAtt.total) * 100)}%` : '0%'}
                  </span>
                </div>
              </div>
              <div className="rounded-lg bg-indigo-50/70 border border-indigo-100 p-2.5">
                <div className="text-indigo-800">{tri('ناروغ', 'مریض', 'Sick')}</div>
                <div className="mt-0.5 flex items-baseline justify-between gap-1">
                  <span className="text-base font-bold text-indigo-950 tabular-nums">
                    {displayedAtt.sick}
                  </span>
                  <span className="text-[10px] text-indigo-700 font-mono-num tabular-nums">
                    {displayedAtt.total > 0 ? `${Math.round((displayedAtt.sick / displayedAtt.total) * 100)}%` : '0%'}
                  </span>
                </div>
              </div>
              <div className="rounded-lg bg-sky-50/70 border border-sky-100 p-2.5">
                <div className="text-sky-800">{tri('رخصت', 'رخصت', 'Excused')}</div>
                <div className="mt-0.5 flex items-baseline justify-between gap-1">
                  <span className="text-base font-bold text-sky-950 tabular-nums">
                    {displayedAtt.excused}
                  </span>
                  <span className="text-[10px] text-sky-700 font-mono-num tabular-nums">
                    {displayedAtt.total > 0 ? `${Math.round((displayedAtt.excused / displayedAtt.total) * 100)}%` : '0%'}
                  </span>
                </div>
              </div>
              <div className="rounded-lg bg-amber-50/70 border border-amber-100 p-2.5">
                <div className="text-amber-800">{tri('ناوخته', 'تأخیر', 'Late')}</div>
                <div className="mt-0.5 flex items-baseline justify-between gap-1">
                  <span className="text-base font-bold text-amber-950 tabular-nums">
                    {displayedAtt.late}
                  </span>
                  <span className="text-[10px] text-amber-700 font-mono-num tabular-nums">
                    {displayedAtt.total > 0 ? `${Math.round((displayedAtt.late / displayedAtt.total) * 100)}%` : '0%'}
                  </span>
                </div>
              </div>
              <div className="rounded-lg bg-slate-100/80 border border-slate-200 p-2.5">
                <div className="text-slate-700 font-medium">{tri('ټوله مجموعه', 'مجموع کل', 'Total Records')}</div>
                <div className="mt-0.5 flex items-baseline justify-between gap-1">
                  <span className="text-base font-bold text-slate-900 tabular-nums">
                    {displayedAtt.total}
                  </span>
                  <span className="text-[10px] text-slate-600 font-mono-num tabular-nums">
                    {displayedAtt.total > 0 ? '100%' : '0%'}
                  </span>
                </div>
              </div>
              {attendanceStats.latestDate && (
                <div className="col-span-2 sm:col-span-3 text-[11px] text-slate-500 flex flex-wrap items-center justify-between gap-2 pt-0.5">
                  <span>
                    {tri('وروستۍ ثبت شوې ورځ', 'آخرین روز ثبت‌شده', 'Latest recorded day')}:{' '}
                    <span className="font-mono-num font-medium text-slate-700" dir="ltr">
                      {attendanceStats.latestDate}
                    </span>
                  </span>
                  <span className="font-mono-num text-slate-600">
                    {attendanceStats.latestPresent} {tri('حاضر', 'حاضر', 'present')} ·{' '}
                    {attendanceStats.latestAbsent} {tri('غير حاضر', 'غایب', 'absent')} ({attendanceStats.latestTotal}{' '}
                    {tri('شاګردان', 'شاگرد', 'students')})
                  </span>
                </div>
              )}
            </div>
          </div>

          <div className="border-t border-slate-100 pt-4 space-y-2.5">
            <div className="text-xs font-semibold text-slate-700">
              {tri('د ټولګیو پر اساس د شاګردانو وېش', 'توزیع شاگردان بر اساس صنف', 'Enrollment by Class Section')}
            </div>
            {classSummaries.length === 0 ? (
              <p className="text-xs text-slate-400">{t.noRecords}</p>
            ) : (
              classSummaries.map((cs) => {
                const pct = Math.round((cs.studentCount / maxClassStudents) * 100);
                return (
                  <div key={cs.id} className="space-y-1">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-medium text-slate-800">{cs.name}</span>
                      <span className="font-mono-num text-slate-600 tabular-nums">
                        {cs.studentCount} {tri('شاګردان', 'شاگرد', 'students')} · {cs.weeklyPeriods} {tri('ساعته', 'ساعت', 'hrs')}
                      </span>
                    </div>
                    <div className="h-2 w-full rounded bg-slate-100 overflow-hidden">
                      <div
                        className="h-full rounded bg-teal-600 transition-all"
                        style={{ width: `${Math.max(8, pct)}%` }}
                      />
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>

        {/* Infographic 2: Finance Visuals, Exam Outcomes & Personnel Breakdown */}
        <div className="rounded-xl border border-slate-200/80 bg-white p-6 space-y-6">
          <div className="flex items-center justify-between border-b border-slate-100 pb-3">
            <h3 className="text-sm font-semibold text-slate-900">
              {tri('مالي، ازموینو او کارکوونکو انفوګرافیک', 'اینفوگرافیک مالی، امتحانات و پرسونل', 'Finance, Exams & Staff Infographic')}
            </h3>
            <button
              type="button"
              onClick={() => onNavigate('reports')}
              className="text-xs font-medium text-teal-700 hover:underline cursor-pointer no-print"
            >
              {t.modules.reports}
            </button>
          </div>

          {/* Finance 3-metric comparison + bar */}
          <div className="space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="rounded-lg border border-emerald-200/60 bg-emerald-50/50 p-3">
                <div className="text-[11px] text-emerald-800">{t.dashboard.totalIncome}</div>
                <div className="mt-1 text-sm font-bold text-emerald-800 tabular-nums">
                  +{finance.totalIncome.toLocaleString()} {t.currency}
                </div>
              </div>
              <div className="rounded-lg border border-rose-200/60 bg-rose-50/50 p-3">
                <div className="text-[11px] text-rose-800">{t.dashboard.totalExpenses}</div>
                <div className="mt-1 text-sm font-bold text-rose-800 tabular-nums">
                  -{finance.totalExpenses.toLocaleString()} {t.currency}
                </div>
              </div>
              <div className="rounded-lg border border-sky-200/60 bg-sky-50/50 p-3">
                <div className="text-[11px] text-sky-900">{t.dashboard.netBalance}</div>
                <div className="mt-1 text-sm font-bold text-sky-900 tabular-nums">
                  {finance.netBalance.toLocaleString()} {t.currency}
                </div>
              </div>
            </div>

            <div className="space-y-1.5 text-[11px]">
              <div className="flex items-center gap-2">
                <span className="w-20 text-slate-600 shrink-0">{tri('عایدات', 'عواید', 'Income')}</span>
                <div className="flex-1 h-2.5 rounded bg-slate-100 overflow-hidden">
                  <div
                    className="h-full rounded bg-emerald-600"
                    style={{ width: `${Math.round((finance.totalIncome / maxFinVal) * 100)}%` }}
                  />
                </div>
              </div>
              <div className="flex items-center gap-2">
                <span className="w-20 text-slate-600 shrink-0">{tri('لګښتونه', 'مصارف', 'Expenses')}</span>
                <div className="flex-1 h-2.5 rounded bg-slate-100 overflow-hidden">
                  <div
                    className="h-full rounded bg-rose-500"
                    style={{ width: `${Math.round((finance.totalExpenses / maxFinVal) * 100)}%` }}
                  />
                </div>
              </div>
            </div>
          </div>

          {/* Exam Results Segmented Bars (Midterm 40, Final 60 & Combined 100 Separated) & Personnel Role Bars */}
          <div className="border-t border-slate-100 pt-4 grid grid-cols-1 sm:grid-cols-2 gap-5">
            <div className="space-y-2.5" data-testid="dashboard-exam-infographic">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-slate-700">
                  {tri('د ازموینو پایلې (جلا)', 'نتایج امتحانات (جداگانه)', 'Exam Outcomes (Separated)')}
                </span>
                <button
                  type="button"
                  onClick={() => onNavigate('exams')}
                  className="text-[11px] font-medium text-teal-700 hover:underline cursor-pointer no-print"
                >
                  {t.view}
                </button>
              </div>

              {/* Midterm 40 */}
              <div className="space-y-1">
                <div className="flex items-center justify-between text-[11px]">
                  <span className="text-slate-600">
                    {tri('څلورنیم میاشتنۍ (۴۰)', 'چهارونیم ماهه (۴۰)', 'Midterm (40)')}
                  </span>
                  <span className="font-mono-num font-bold text-teal-800 tabular-nums">
                    {examAnalytics.totals.midterm.subjectEntries > 0
                      ? `${examAnalytics.totals.midterm.avgPct}%`
                      : '—'}{' '}
                    <span className="font-normal text-slate-500">
                      ({examAnalytics.totals.midterm.subjectPass}/{examAnalytics.totals.midterm.subjectEntries}{' '}
                      {tri('کامیاب', 'کامیاب', 'pass')})
                    </span>
                  </span>
                </div>
                <div className="h-2 w-full rounded bg-slate-100 overflow-hidden flex">
                  {examAnalytics.totals.midterm.subjectEntries > 0 && (
                    <>
                      <div
                        className="h-full bg-teal-600"
                        style={{
                          width: `${(examAnalytics.totals.midterm.subjectPass / examAnalytics.totals.midterm.subjectEntries) * 100}%`,
                        }}
                      />
                      <div
                        className="h-full bg-rose-500"
                        style={{
                          width: `${(examAnalytics.totals.midterm.subjectFail / examAnalytics.totals.midterm.subjectEntries) * 100}%`,
                        }}
                      />
                    </>
                  )}
                </div>
              </div>

              {/* Final 60 */}
              <div className="space-y-1">
                <div className="flex items-center justify-between text-[11px]">
                  <span className="text-slate-600">
                    {tri('کلنۍ ازموینه (۶۰)', 'امتحان سالانه (۶۰)', 'Final Exam (60)')}
                  </span>
                  <span className="font-mono-num font-bold text-sky-800 tabular-nums">
                    {examAnalytics.totals.final.subjectEntries > 0
                      ? `${examAnalytics.totals.final.avgPct}%`
                      : '—'}{' '}
                    <span className="font-normal text-slate-500">
                      ({examAnalytics.totals.final.subjectEntries} {tri('مضامین', 'مضمون', 'subj')})
                    </span>
                  </span>
                </div>
                <div className="h-2 w-full rounded bg-slate-100 overflow-hidden">
                  <div
                    className="h-full rounded bg-sky-600"
                    style={{ width: `${Math.min(100, examAnalytics.totals.final.avgPct)}%` }}
                  />
                </div>
              </div>

              {/* Combined Annual 100 Student Verdicts */}
              <div className="space-y-1 pt-0.5">
                <div className="flex items-center justify-between text-[11px]">
                  <span className="text-slate-700 font-medium">
                    {tri('وروستۍ پایله (۱۰۰)', 'نتیجه نهایی (۱۰۰)', 'Combined Annual (100)')}
                  </span>
                  <span className="font-mono-num font-bold text-emerald-800 tabular-nums">
                    {examAnalytics.totals.combined.studentsEvaluated > 0
                      ? `${examAnalytics.totals.combined.avgPct}%`
                      : '—'}
                  </span>
                </div>
                <div className="h-2.5 w-full rounded bg-slate-100 overflow-hidden flex">
                  {examResultBreakdown.totalGraded > 0 && (
                    <>
                      <div
                        className="h-full bg-emerald-600"
                        style={{ width: `${(examResultBreakdown.pass / totalGradedSafe) * 100}%` }}
                        title="Pass"
                      />
                      <div
                        className="h-full bg-amber-500"
                        style={{ width: `${(examResultBreakdown.conditional / totalGradedSafe) * 100}%` }}
                        title="Conditional"
                      />
                      <div
                        className="h-full bg-rose-500"
                        style={{ width: `${(examResultBreakdown.fail / totalGradedSafe) * 100}%` }}
                        title="Repeat"
                      />
                    </>
                  )}
                </div>
                <div className="flex flex-wrap items-center justify-between text-[11px] text-slate-600 tabular-nums">
                  <span>{tri('بریالي', 'کامیاب', 'Pass')}: {examResultBreakdown.pass}</span>
                  <span>{tri('مشروط', 'مشروط', 'Cond')}: {examResultBreakdown.conditional}</span>
                  <span>{tri('تکرار', 'تکرار', 'Repeat')}: {examResultBreakdown.fail}</span>
                </div>
              </div>
            </div>

            <div className="space-y-2">
              <div className="text-xs font-semibold text-slate-700">
                {tri('کارکوونکي د دندې له مخې', 'پرسونل بر اساس وظیفه', 'Staff by Role')}
              </div>
              {personnelBreakdown.map((item) => (
                <div key={item.type} className="flex items-center gap-2 text-[11px]">
                  <span className="w-28 text-slate-600 truncate">
                    {getPersonnelTypeLabel(item.type, lang)}
                  </span>
                  <div className="flex-1 h-2 rounded bg-slate-100 overflow-hidden">
                    <div
                      className="h-full rounded bg-sky-600"
                      style={{ width: `${Math.round((item.count / maxPersonnelCount) * 100)}%` }}
                    />
                  </div>
                  <span className="w-6 text-end font-mono-num text-slate-800 tabular-nums">
                    {item.count}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* Statistical Tables Section */}
      <section className="grid grid-cols-1 lg:grid-cols-3 gap-6 items-start" data-testid="dashboard-stat-tables">
        {/* Table 1 + Table 2 (2 cols): Class-wise & Finance Category Statistical Tables */}
        <div className="lg:col-span-2 space-y-6">
          <div className="rounded-xl border border-slate-200/80 bg-white overflow-hidden">
            <div className="flex items-center justify-between border-b border-slate-100 px-6 py-4">
              <h3 className="text-sm font-semibold text-slate-900">
                {tri('د ټولګیو احصایوي جدول', 'جدول احصائیوی صنوف', 'Class-wise Statistical Summary')}
              </h3>
              <button
                type="button"
                onClick={() => onNavigate('classes')}
                className="text-xs font-medium text-teal-700 hover:underline cursor-pointer no-print"
              >
                {t.view}
              </button>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-start text-xs">
                <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                  <tr>
                    <th className="px-4 py-3 text-start font-semibold">{tri('ټولګی', 'صنف', 'Class')}</th>
                    <th className="px-4 py-3 text-start font-semibold">{tri('نګران', 'نگران', 'Supervisor')}</th>
                    <th className="px-4 py-3 text-end font-semibold">{tri('شاګردان', 'شاگردان', 'Students')}</th>
                    <th className="px-4 py-3 text-end font-semibold">{tri('مضامین', 'مضامین', 'Subjects')}</th>
                    <th className="px-4 py-3 text-end font-semibold">{tri('ساعتونه', 'ساعات', 'Periods')}</th>
                    <th className="px-3 py-3 text-end font-semibold">{tri('حاضري٪', 'حاضری٪', 'Att %')}</th>
                    <th className="px-3 py-3 text-end font-semibold text-teal-800">{tri('څلورنیم٪ (۴۰)', 'چهارونیم٪ (۴۰)', 'Midterm %')}</th>
                    <th className="px-3 py-3 text-end font-semibold text-sky-800">{tri('کلنۍ٪ (۶۰)', 'سالانه٪ (۶۰)', 'Final %')}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {classSummaries.length === 0 ? (
                    <tr>
                      <td colSpan={8} className="px-4 py-6 text-center text-slate-500">
                        {t.noRecords}
                      </td>
                    </tr>
                  ) : (
                    classSummaries.map((cs) => (
                      <tr key={cs.id} className="hover:bg-slate-50">
                        <td className="px-4 py-3 font-medium text-slate-900">{cs.name}</td>
                        <td className="px-4 py-3 text-slate-600">{cs.supervisorName}</td>
                        <td className="px-3 py-3 text-end font-mono-num text-slate-800 tabular-nums">
                          {cs.studentCount}
                        </td>
                        <td className="px-3 py-3 text-end font-mono-num text-slate-700 tabular-nums">
                          {cs.subjectCount}
                        </td>
                        <td className="px-3 py-3 text-end font-mono-num text-slate-700 tabular-nums">
                          {cs.weeklyPeriods}
                        </td>
                        <td className="px-3 py-3 text-end font-mono-num font-semibold text-teal-700 tabular-nums">
                          {cs.attendanceRate}%
                        </td>
                        <td className="px-3 py-3 text-end font-mono-num font-semibold text-teal-800 tabular-nums">
                          {cs.midtermEntries > 0 ? `${cs.midtermAvgPct}%` : '—'}
                        </td>
                        <td className="px-3 py-3 text-end font-mono-num font-semibold text-sky-800 tabular-nums">
                          {cs.finalEntries > 0 ? `${cs.finalAvgPct}%` : '—'}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {/* Dedicated Exam Statistics Table: Separated Midterm (40), Final (60), and Combined (100) */}
          <div className="rounded-xl border border-slate-200/80 bg-white overflow-hidden" data-testid="dashboard-exam-stats-table">
            <div className="flex items-center justify-between border-b border-slate-100 px-6 py-4">
              <div>
                <h3 className="text-sm font-semibold text-slate-900">
                  {tri(
                    'د ازموینو احصایوي معلوماتو جدول (څلورنیم او کلنۍ جلا)',
                    'جدول معلومات احصائیوی امتحانات (چهارونیم و سالانه جداگانه)',
                    'Exam Statistics Table (Midterm 40 & Final 60 Separated)',
                  )}
                </h3>
                <p className="mt-0.5 text-[11px] text-slate-500">
                  {tri(
                    'د څلورنیم میاشتنۍ (۴۰ نمرې)، کلنۍ (۶۰ نمرې) او وروستۍ کلنۍ پایلې (۱۰۰ نمرې) دقیقه محاسبه',
                    'محاسبه دقیق امتحانات چهارونیم ماهه (۴۰)، سالانه (۶۰) و نتیجه نهایی (۱۰۰)',
                    'Exact separated calculation for Midterm (40), Final (60), and Combined (100)',
                  )}
                </p>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('exams')}
                className="text-xs font-medium text-teal-700 hover:underline cursor-pointer no-print"
              >
                {t.view}
              </button>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-start text-xs">
                <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                  <tr>
                    <th className="px-4 py-3 text-start font-semibold">{tri('ټولګی', 'صنف', 'Class')}</th>
                    <th className="px-3 py-3 text-end font-semibold">{tri('شاګردان', 'شاگردان', 'Enrolled')}</th>
                    <th className="px-3 py-3 text-end font-semibold text-teal-800">
                      {tri('څلورنیم: کامیاب/ناکام', 'چهارونیم: کامیاب/ناکام', 'Midterm Pass/Fail')}
                    </th>
                    <th className="px-3 py-3 text-end font-semibold text-teal-800">
                      {tri('څلورنیم اوسط (۴۰)', 'اوسط چهارونیم (۴۰)', 'Midterm % (40)')}
                    </th>
                    <th className="px-3 py-3 text-end font-semibold text-sky-800">
                      {tri('کلنۍ اوسط (۶۰)', 'اوسط سالانه (۶۰)', 'Final % (60)')}
                    </th>
                    <th className="px-3 py-3 text-end font-semibold text-emerald-700">
                      {tri('بریالي / مشروط / تکرار', 'کامیاب / مشروط / تکرار', 'Pass / Cond / Repeat')}
                    </th>
                    <th className="px-4 py-3 text-end font-semibold text-slate-900">
                      {tri('عمومي اوسط (۱۰۰)', 'اوسط عمومی (۱۰۰)', 'Combined % (100)')}
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {examAnalytics.classStats.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="px-4 py-5 text-center text-slate-500">
                        {t.noRecords}
                      </td>
                    </tr>
                  ) : (
                    examAnalytics.classStats.map((c) => (
                      <tr key={c.classSectionId} className="hover:bg-slate-50">
                        <td className="px-4 py-2.5 font-medium text-slate-900 whitespace-nowrap">{c.className}</td>
                        <td className="px-3 py-2.5 text-end font-mono-num tabular-nums text-slate-700">
                          {c.enrolledCount}
                        </td>
                        <td className="px-3 py-2.5 text-end font-mono-num tabular-nums">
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
                        <td className="px-3 py-2.5 text-end font-mono-num tabular-nums font-semibold text-teal-800">
                          {c.midterm.subjectEntries > 0 ? `${c.midterm.avgPct}%` : '—'}
                        </td>
                        <td className="px-3 py-2.5 text-end font-mono-num tabular-nums font-semibold text-sky-800">
                          {c.final.subjectEntries > 0 ? `${c.final.avgPct}%` : '—'}
                        </td>
                        <td className="px-3 py-2.5 text-end font-mono-num tabular-nums">
                          <span className="text-emerald-700 font-semibold">{c.combined.pass}</span>
                          {' / '}
                          <span className="text-amber-700 font-semibold">{c.combined.conditional}</span>
                          {' / '}
                          <span className="text-rose-700 font-semibold">{c.combined.repeat}</span>
                        </td>
                        <td className="px-4 py-2.5 text-end font-mono-num tabular-nums font-bold text-slate-900">
                          {c.combined.studentsEvaluated > 0 ? `${c.combined.avgPct}%` : '—'}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
                {examAnalytics.classStats.length > 0 && (
                  <tfoot className="bg-slate-50 border-t border-slate-200 font-semibold text-slate-900">
                    <tr>
                      <td className="px-4 py-2.5">{tri('مجموعه / عمومي اوسط', 'مجموع / اوسط کل', 'Total / Overall')}</td>
                      <td className="px-3 py-2.5 text-end font-mono-num tabular-nums">
                        {examAnalytics.totals.enrolledStudents}
                      </td>
                      <td className="px-3 py-2.5 text-end font-mono-num tabular-nums">
                        <span className="text-emerald-700">{examAnalytics.totals.midterm.subjectPass}</span>
                        {' / '}
                        <span className="text-rose-700">{examAnalytics.totals.midterm.subjectFail}</span>
                      </td>
                      <td className="px-3 py-2.5 text-end font-mono-num tabular-nums text-teal-800">
                        {examAnalytics.totals.midterm.subjectEntries > 0
                          ? `${examAnalytics.totals.midterm.avgPct}%`
                          : '—'}
                      </td>
                      <td className="px-3 py-2.5 text-end font-mono-num tabular-nums text-sky-800">
                        {examAnalytics.totals.final.subjectEntries > 0
                          ? `${examAnalytics.totals.final.avgPct}%`
                          : '—'}
                      </td>
                      <td className="px-3 py-2.5 text-end font-mono-num tabular-nums">
                        <span className="text-emerald-700">{examAnalytics.totals.combined.pass}</span>
                        {' / '}
                        <span className="text-amber-700">{examAnalytics.totals.combined.conditional}</span>
                        {' / '}
                        <span className="text-rose-700">{examAnalytics.totals.combined.repeat}</span>
                      </td>
                      <td className="px-4 py-2.5 text-end font-mono-num tabular-nums text-slate-900">
                        {examAnalytics.totals.combined.studentsEvaluated > 0
                          ? `${examAnalytics.totals.combined.avgPct}%`
                          : '—'}
                      </td>
                    </tr>
                  </tfoot>
                )}
              </table>
            </div>
          </div>

          <div className="rounded-xl border border-slate-200/80 bg-white overflow-hidden">
            <div className="flex items-center justify-between border-b border-slate-100 px-6 py-4">
              <h3 className="text-sm font-semibold text-slate-900">
                {tri('د مالي کټګوریو احصایوي جدول', 'جدول احصائیه کتگوری‌های مالی', 'Finance Breakdown by Category')}
              </h3>
              <button
                type="button"
                onClick={() => onNavigate('finance')}
                className="text-xs font-medium text-teal-700 hover:underline cursor-pointer no-print"
              >
                {t.view}
              </button>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-start text-xs">
                <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                  <tr>
                    <th className="px-4 py-3 text-start font-semibold">{tri('کټګوري', 'کتگوری', 'Category')}</th>
                    <th className="px-4 py-3 text-start font-semibold">{tri('ډول', 'نوعیت', 'Type')}</th>
                    <th className="px-4 py-3 text-end font-semibold">{tri('مبلغ', 'مبلغ', 'Amount')}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {financeByCategory.length === 0 ? (
                    <tr>
                      <td colSpan={3} className="px-4 py-5 text-center text-slate-500">
                        {t.noRecords}
                      </td>
                    </tr>
                  ) : (
                    financeByCategory.map((fc, idx) => (
                      <tr key={idx} className="hover:bg-slate-50">
                        <td className="px-4 py-2.5 font-medium text-slate-900">{fc.categoryName}</td>
                        <td className="px-4 py-2.5 text-slate-600">
                          {fc.type === 'Income'
                            ? tri('عاید', 'عاید', 'Income')
                            : tri('لګښت', 'مصرف', 'Expense')}
                        </td>
                        <td
                          className={`px-4 py-2.5 text-end font-mono-num font-semibold tabular-nums ${
                            fc.type === 'Income' ? 'text-emerald-700' : 'text-rose-700'
                          }`}
                        >
                          {fc.type === 'Income' ? '+' : '-'}
                          {fc.amount.toLocaleString()} {t.currency}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>

        {/* Table 2 + Pending Tasks Column */}
        <div className="space-y-6">
          <div className="rounded-xl border border-slate-200/80 bg-white overflow-hidden">
            <div className="flex items-center justify-between border-b border-slate-100 px-5 py-3.5">
              <h3 className="text-sm font-semibold text-slate-900">
                {tri('د عملیاتو احصایوي جدول', 'جدول احصائیه عملیات', 'Operations Summary')}
              </h3>
              <button
                type="button"
                onClick={() => onNavigate('reports')}
                className="text-xs font-medium text-teal-700 hover:underline cursor-pointer no-print"
              >
                {t.view}
              </button>
            </div>
            <table className="w-full text-start text-xs">
              <tbody className="divide-y divide-slate-100">
                <tr>
                  <td className="px-4 py-2.5 text-slate-600">
                    {tri('عمومي کتابتون (موجود/ټول · ارزښت)', 'کتابخانه عمومی (موجود/کل · ارزش)', 'General Library')}
                  </td>
                  <td className="px-4 py-2.5 text-end font-mono-num font-semibold text-slate-900 tabular-nums">
                    {operationsSummary.availableBooks} / {operationsSummary.totalBooks} · {assetValuation.generalLibraryValue.toLocaleString()} {t.currency}
                  </td>
                </tr>
                <tr>
                  <td className="px-4 py-2.5 text-slate-600">
                    {tri('درسي کتابونه (ویشلي/پاتې · ارزښت)', 'کتب درسی (توزیع/باقی · ارزش)', 'Textbooks (Dist/Rem)')}
                  </td>
                  <td className="px-4 py-2.5 text-end font-mono-num font-semibold text-slate-900 tabular-nums">
                    {operationsSummary.textbooksDistributed} / {operationsSummary.textbooksRemaining} · {assetValuation.textbooksRemainingValue.toLocaleString()} {t.currency}
                  </td>
                </tr>
                <tr>
                  <td className="px-4 py-2.5 text-slate-600">
                    {tri('قرطاسیه (ویشلي/پاتې · ارزښت)', 'قرطاسیه (توزیع/باقی · ارزش)', 'Stationery (Dist/Rem)')}
                  </td>
                  <td className="px-4 py-2.5 text-end font-mono-num font-semibold text-slate-900 tabular-nums">
                    {operationsSummary.stationeryDistributed} / {operationsSummary.stationeryRemaining} · {assetValuation.stationeryRemainingValue.toLocaleString()} {t.currency}
                  </td>
                </tr>
                <tr>
                  <td className="px-4 py-2.5 text-slate-600">
                    {tri('د ګدام ارزښت', 'ارزش موجودی تحویلخانه', 'Inventory Value')}
                  </td>
                  <td className="px-4 py-2.5 text-end font-mono-num font-semibold text-teal-800 tabular-nums">
                    {operationsSummary.inventoryTotalValue.toLocaleString()} {t.currency}
                  </td>
                </tr>
                <tr>
                  <td className="px-4 py-2.5 font-medium text-emerald-900">
                    {tri('عمومي شتمني / ارزښت', 'ارزش عمومی دارایی‌ها', 'Grand Total Valuation')}
                  </td>
                  <td className="px-4 py-2.5 text-end font-mono-num font-bold text-emerald-800 tabular-nums">
                    {assetValuation.grandTotalValuation.toLocaleString()} {t.currency}
                  </td>
                </tr>
                <tr>
                  <td className="px-4 py-2.5 text-slate-600">
                    {tri('پلانونه پرمختګ / دندې', 'پیشرفت پلان‌ها / وظایف', 'Plans Progress / Tasks')}
                  </td>
                  <td className="px-4 py-2.5 text-end font-mono-num font-semibold text-slate-900 tabular-nums">
                    {operationsSummary.avgPlanProgress}% · {operationsSummary.tasksCompleted}/{operationsSummary.tasksTotal}
                  </td>
                </tr>
              </tbody>
            </table>
          </div>

          <section className="rounded-xl border border-slate-200/80 bg-white p-5">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h3 className="text-sm font-semibold text-slate-900">
                {t.dashboard.pendingTasks}
              </h3>
              <button
                type="button"
                onClick={() => onNavigate('plans')}
                className="text-xs font-medium text-teal-700 hover:underline cursor-pointer no-print"
              >
                {t.view}
              </button>
            </div>
            {pendingTasks.length === 0 ? (
              <p className="mt-4 text-xs text-slate-500">{t.noRecords}</p>
            ) : (
              <div className="mt-2 divide-y divide-slate-100">
                {pendingTasks.slice(0, 4).map((task) => {
                  const assignee = db.personnel.find((p) => p.Id === task.AssignedTo);
                  return (
                    <div key={task.Id} className="py-2.5 flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <div className="text-xs font-medium text-slate-900 truncate">
                          {task.Title}
                        </div>
                        <div className="text-[11px] text-slate-500 truncate">
                          {assignee ? `${assignee.FirstName} ${assignee.FatherName}` : ''} · {formatShamsiDate(task.DueDate, lang)}
                        </div>
                      </div>
                      <div className="text-xs font-mono-num font-medium text-teal-800 bg-teal-50/70 rounded px-2 py-0.5 shrink-0">
                        {task.ProgressPercent}%
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </div>
      </section>
    </div>
  );
};
