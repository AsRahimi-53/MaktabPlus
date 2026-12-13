import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  CheckCircle2,
  ClipboardList,
  FileSpreadsheet,
  FileText,
  Printer,
  ShieldCheck,
  X,
} from 'lucide-react';
import { useDatabase } from '../../context/DatabaseContext';
import { useI18n } from '../../context/I18nContext';
import { ShamsiDateInput } from '../common/ShamsiDateInput';
import { BrandLogo } from '../common/BrandLogo';
import { selectInlineClassName } from '../common/FormField';
import {
  buildAttendanceQualityReport,
  buildDailyClassAttendanceReport,
  type AttendanceQualityTier,
  type AttendanceReportScope,
  type DailyReportPeriod,
  type DailyStatusFilter,
  type QualityReportPeriod,
} from '../../logic/attendanceReports';
import { formatClassSectionLabel } from '../../logic/classLabels';
import { isClassSectionAllowedForUser } from '../../logic/permissions';
import {
  formatShamsiDate,
  getShamsiMonths,
  parseDateParts,
  todayShamsiISO,
  toLocalDigits,
} from '../../utils/date';
import { exportMultiSheetExcel, exportToPdf, type CellValue } from '../../utils/exportUtils';
import { getAttendanceStatusLabel } from '../../utils/labels';

export type AttendanceReportTab = 'daily' | 'quality';

interface AttendanceReportModalProps {
  open: boolean;
  initialTab: AttendanceReportTab;
  initialScope?: AttendanceReportScope;
  initialClassSectionId?: string;
  initialDate: string;
  onClose: () => void;
}

export const AttendanceReportModal: React.FC<AttendanceReportModalProps> = ({
  open,
  initialTab,
  initialScope = 'ALL',
  initialClassSectionId = '',
  initialDate,
  onClose,
}) => {
  const { db, activeYearId, userAccess } = useDatabase();
  const { lang, dir, t, tri } = useI18n();

  const isClassRestricted = userAccess.assignedClassSectionIds.length > 0;
  const yearClassSections = useMemo(
    () =>
      (db?.classSections.filter((cs) => cs.SchoolYearId === activeYearId) || []).filter((cs) =>
        isClassSectionAllowedForUser(userAccess, cs.Id),
      ),
    [db?.classSections, activeYearId, userAccess],
  );

  const [reportTab, setReportTab] = useState<AttendanceReportTab>(initialTab);
  const [scope, setScope] = useState<AttendanceReportScope>(
    isClassRestricted ? 'CLASS' : initialScope,
  );
  const [classSectionId, setClassSectionId] = useState(
    initialClassSectionId || yearClassSections[0]?.Id || '',
  );
  const [selectedDate, setSelectedDate] = useState(initialDate || todayShamsiISO());

  // Daily report controls
  const [dailyPeriod, setDailyPeriod] = useState<DailyReportPeriod>('day');
  const [dailyStatusFilter, setDailyStatusFilter] = useState<DailyStatusFilter>('BOTH');
  const [dailyMonthFilter, setDailyMonthFilter] = useState<string>('ALL');

  // Quality report controls
  const [qualityPeriod, setQualityPeriod] = useState<QualityReportPeriod>('month');
  const initialParts = parseDateParts(initialDate || todayShamsiISO()) || {
    year: 1405,
    month: 1,
    day: 1,
  };
  const [qualityMonthNum, setQualityMonthNum] = useState<number>(initialParts.month);
  const [qualityYearNum, setQualityYearNum] = useState<number>(initialParts.year);

  const [printingOpen, setPrintingOpen] = useState(false);

  // Sync defaults whenever modal opens
  useEffect(() => {
    if (!open) return;
    setReportTab(initialTab);
    setScope(isClassRestricted ? 'CLASS' : initialScope);
    if (initialClassSectionId && yearClassSections.some((c) => c.Id === initialClassSectionId)) {
      setClassSectionId(initialClassSectionId);
    } else if (yearClassSections[0]?.Id) {
      setClassSectionId(yearClassSections[0].Id);
    }
    const baseDate = initialDate || todayShamsiISO();
    setSelectedDate(baseDate);
    const p = parseDateParts(baseDate);
    if (p) {
      setQualityYearNum(p.year);
      setQualityMonthNum(p.month);
    }
  }, [open, initialTab, initialScope, initialClassSectionId, initialDate, isClassRestricted, yearClassSections]);

  // Handle body attribute for dedicated portal print
  useEffect(() => {
    if (!printingOpen) return;
    document.body.setAttribute('data-print-attendance', 'true');
    const onAfterPrint = () => {
      document.body.removeAttribute('data-print-attendance');
      setPrintingOpen(false);
    };
    window.addEventListener('afterprint', onAfterPrint);
    const timer = window.setTimeout(() => {
      if (typeof window.print === 'function') {
        window.print();
      }
    }, 90);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('afterprint', onAfterPrint);
      document.body.removeAttribute('data-print-attendance');
    };
  }, [printingOpen]);

  const effectiveScope: AttendanceReportScope = isClassRestricted ? 'CLASS' : scope;
  const effectiveClassId =
    classSectionId && yearClassSections.some((c) => c.Id === classSectionId)
      ? classSectionId
      : yearClassSections[0]?.Id || '';

  const rule = useMemo(
    () =>
      db?.attendanceRules.find((r) => r.SchoolYearId === activeYearId) || {
        Id: 'ar-default',
        SchoolYearId: activeYearId,
        ExamAbsenceLimit: 12,
        LowAttendancePercentage: 75,
        Notes: '',
      },
    [db?.attendanceRules, activeYearId],
  );

  const selectedMonthIso = `${String(qualityYearNum).padStart(4, '0')}-${String(
    qualityMonthNum,
  ).padStart(2, '0')}`;

  const dailyReport = useMemo(() => {
    if (!db || !open) return null;
    return buildDailyClassAttendanceReport(db, activeYearId, {
      scope: effectiveScope,
      classSectionId: effectiveClassId,
      allowedClassSectionIds: userAccess.assignedClassSectionIds,
      period: dailyPeriod,
      statusFilter: dailyStatusFilter,
      selectedDate,
      monthFilter: dailyMonthFilter,
      rule,
    });
  }, [
    db,
    open,
    activeYearId,
    effectiveScope,
    effectiveClassId,
    userAccess.assignedClassSectionIds,
    dailyPeriod,
    dailyStatusFilter,
    selectedDate,
    dailyMonthFilter,
    rule,
  ]);

  const qualityReport = useMemo(() => {
    if (!db || !open) return null;
    return buildAttendanceQualityReport(db, activeYearId, {
      periodType: qualityPeriod,
      scope: effectiveScope,
      classSectionId: effectiveClassId,
      allowedClassSectionIds: userAccess.assignedClassSectionIds,
      selectedDate,
      selectedMonth: selectedMonthIso,
      rule,
    });
  }, [
    db,
    open,
    activeYearId,
    qualityPeriod,
    effectiveScope,
    effectiveClassId,
    userAccess.assignedClassSectionIds,
    selectedDate,
    selectedMonthIso,
    rule,
  ]);

  if (!open || !db) return null;

  const school = db.schools[0];
  const schoolName = school?.Name || t.appName;
  const yearObj = db.schoolYears.find((y) => y.Id === activeYearId);
  const yearName = yearObj?.YearName || '';
  const monthsList = getShamsiMonths(lang);
  const todayStr = formatShamsiDate(todayShamsiISO(), lang);

  const activeDateParts = parseDateParts(selectedDate) || { year: 1405, month: 1, day: 1 };
  const yearNumForDailyMonths = Number(yearName) || activeDateParts.year;

  const getCsName = (csId: string) => {
    const cs = db.classSections.find((x) => x.Id === csId);
    return formatClassSectionLabel(cs, db.classes, db.sections, csId || '—');
  };

  const getMonthDisplay = (yyyyMm: string) => {
    const parts = yyyyMm.split('-');
    const yr = parts[0] || '';
    const mo = Number(parts[1] || 1);
    const mName = monthsList[mo - 1] || parts[1];
    return lang === 'en' ? `${mName} ${yr}` : `${mName} ${toLocalDigits(yr, lang)}`;
  };

  const getQualityTierLabel = (tier: AttendanceQualityTier): string => {
    switch (tier) {
      case 'Excellent':
        return tri('عالي (ممتاز)', 'عالی (ممتاز)', 'Excellent');
      case 'Good':
        return tri('ښه (منظم)', 'خوب (منظم)', 'Good');
      case 'Warning':
        return tri('خبرداری (ټیټه حاضري)', 'هشدار (حاضری پایین)', 'Low Warning');
      case 'Mahroom':
        return tri('محروم', 'محروم', 'Mahroom');
      case 'NoData':
      default:
        return tri('بې ریکارده', 'بدون ریکارد', 'No Data');
    }
  };

  const getQualityTierClass = (tier: AttendanceQualityTier): string => {
    switch (tier) {
      case 'Excellent':
        return 'bg-emerald-50 text-emerald-800 border-emerald-200';
      case 'Good':
        return 'bg-sky-50 text-sky-800 border-sky-200';
      case 'Warning':
        return 'bg-amber-50 text-amber-800 border-amber-200';
      case 'Mahroom':
        return 'bg-rose-100 text-rose-900 border-rose-300 font-bold';
      case 'NoData':
      default:
        return 'bg-slate-100 text-slate-600 border-slate-200';
    }
  };

  const scopeLabel =
    effectiveScope === 'ALL'
      ? tri('عمومي (ټول ټولګي)', 'عمومی (تمام صنوف)', 'General (All Classes)')
      : getCsName(effectiveClassId);

  const reportTitle =
    reportTab === 'daily'
      ? tri(
          'د شاګردانو د حاضر او غیرحاضر لیست راپور',
          'گزارش لست شاگردان حاضر و غیرحاضر',
          'Present & Absent Students Report',
        )
      : tri(
          'د شاګردانو د حاضري ضوابطو او کیفیت راپور',
          'گزارش ضوابط و کیفیت حاضری شاگردان',
          'Student Attendance Discipline & Quality Report',
        );

  const periodSubtitle =
    reportTab === 'daily'
      ? dailyPeriod === 'day'
        ? `${tri('نېټه', 'تاریخ', 'Date')}: ${formatShamsiDate(selectedDate, lang)}`
        : dailyPeriod === 'dayByDay'
          ? `${tri('د ورځې ورځې تفصیل', 'تفصیل روز به روز', 'Day-by-Day')}${
              dailyMonthFilter !== 'ALL' ? ` · ${getMonthDisplay(dailyMonthFilter)}` : ` · ${tri('ټولې ورځې', 'تمام روزها', 'All Days')}`
            }`
          : tri('ټول تعلیمي کال / عمومي ریکارډ', 'کل سال / مجموعی', 'Full Cumulative Record')
      : qualityPeriod === 'day'
        ? `${tri('د ورځې راپور', 'گزارش روزانه', 'Daily Report')}: ${formatShamsiDate(selectedDate, lang)}`
        : qualityPeriod === 'month'
          ? `${tri('د میاشتې راپور', 'گزارش ماهانه', 'Monthly Report')}: ${getMonthDisplay(selectedMonthIso)}`
          : `${tri('د ټول کال راپور', 'گزارش کل سال', 'Full Year Report')}: ${lang === 'en' ? yearName : toLocalDigits(yearName, lang)}`;

  const handleExportPdf = () => {
    if (reportTab === 'daily' && dailyReport) {
      if (dailyReport.period === 'all') {
        const headers = [
          tri('ټولګی', 'صنف', 'Class'),
          t.code,
          t.name,
          tri('حاضر', 'حاضر', 'Present'),
          tri('غير حاضر', 'غایب', 'Absent'),
          tri('ناروغ/رخصت/ناوخته', 'مریض/رخصت/تأخیر', 'Other'),
          tri('حاضري٪', 'فیصدی٪', 'Rate %'),
          tri('حالت', 'حالت', 'Standing'),
        ];
        const rows: CellValue[][] = [];
        for (const cls of dailyReport.cumulativeClasses) {
          for (const r of cls.rows) {
            rows.push([
              cls.className,
              r.studentCode,
              r.fullName,
              r.presentDays,
              r.absentDays,
              r.sickDays + r.excusedDays + r.lateDays,
              `${r.attendancePercentage}%`,
              r.isMahroom ? tri('محروم', 'محروم', 'Mahroom') : tri('مجاز', 'مجاز', 'Eligible'),
            ]);
          }
        }
        exportToPdf({
          filename: `attendance-class-summary-${todayShamsiISO()}`,
          title: reportTitle,
          subtitle: `${scopeLabel} · ${periodSubtitle}`,
          schoolName,
          yearName: yearName ? `${t.activeYear}: ${yearName}` : undefined,
          dateStr: todayStr,
          dir,
          headers,
          rows,
        });
        return;
      }

      const headers = [
        tri('نېټه', 'تاریخ', 'Date'),
        tri('ټولګی', 'صنف', 'Class'),
        t.code,
        t.name,
        t.status,
      ];
      const rows: CellValue[][] = [];
      for (const daySec of dailyReport.daySections) {
        for (const cls of daySec.classes) {
          if (dailyStatusFilter !== 'ABSENT') {
            for (const st of cls.presentStudents) {
              rows.push([
                formatShamsiDate(daySec.date, lang),
                cls.className,
                st.studentCode,
                st.fullName,
                getAttendanceStatusLabel('Present', lang),
              ]);
            }
          }
          if (dailyStatusFilter !== 'PRESENT') {
            for (const st of cls.absentStudents) {
              rows.push([
                formatShamsiDate(daySec.date, lang),
                cls.className,
                st.studentCode,
                st.fullName,
                getAttendanceStatusLabel('Absent', lang),
              ]);
            }
          }
          if (dailyStatusFilter === 'BOTH') {
            for (const st of cls.otherStudents) {
              rows.push([
                formatShamsiDate(daySec.date, lang),
                cls.className,
                st.studentCode,
                st.fullName,
                getAttendanceStatusLabel(st.status, lang),
              ]);
            }
          }
        }
      }
      exportToPdf({
        filename: `attendance-daily-list-${todayShamsiISO()}`,
        title: reportTitle,
        subtitle: `${scopeLabel} · ${periodSubtitle}`,
        schoolName,
        yearName: yearName ? `${t.activeYear}: ${yearName}` : undefined,
        dateStr: todayStr,
        dir,
        headers,
        rows,
      });
      return;
    }

    if (reportTab === 'quality' && qualityReport) {
      const headers = [
        tri('ټولګی', 'صنف', 'Class'),
        t.code,
        t.name,
        tri('حاضر', 'حاضر', 'Present'),
        tri('غير حاضر', 'غایب', 'Absent'),
        tri('ناروغ/رخصت/ناوخته', 'مریض/رخصت/تأخیر', 'Other'),
        tri('حاضري٪', 'فیصدی٪', 'Rate %'),
        tri('کیفیت / ضابطه', 'کیفیت / ضابطه', 'Quality / Standing'),
      ];
      const rows: CellValue[][] = qualityReport.allRows.map((r) => [
        r.className,
        r.studentCode,
        r.fullName,
        r.presentDays,
        r.absentDays,
        r.sickDays + r.excusedDays + r.lateDays,
        r.totalDays > 0 ? `${r.attendancePercentage}%` : '—',
        getQualityTierLabel(r.qualityTier),
      ]);
      exportToPdf({
        filename: `attendance-quality-${qualityPeriod}-${todayShamsiISO()}`,
        title: reportTitle,
        subtitle: `${scopeLabel} · ${periodSubtitle}`,
        schoolName,
        yearName: yearName ? `${t.activeYear}: ${yearName}` : undefined,
        dateStr: todayStr,
        dir,
        headers,
        rows,
      });
    }
  };

  const handleExportExcel = () => {
    if (reportTab === 'daily' && dailyReport) {
      if (dailyReport.period === 'all') {
        exportMultiSheetExcel({
          filename: `attendance-class-all-${todayShamsiISO()}`,
          rtl: dir === 'rtl',
          sheets: dailyReport.cumulativeClasses.map((cls) => ({
            sheetName: cls.className,
            headers: [
              t.code,
              t.name,
              tri('حاضر', 'حاضر', 'Present'),
              tri('غير حاضر', 'غایب', 'Absent'),
              tri('ناروغ', 'مریض', 'Sick'),
              tri('رخصت', 'رخصت', 'Excused'),
              tri('ناوخته', 'تأخیر', 'Late'),
              tri('حاضري٪', 'فیصدی٪', 'Rate %'),
              tri('حالت', 'حالت', 'Eligibility'),
            ],
            rows: cls.rows.map((r) => [
              r.studentCode,
              r.fullName,
              r.presentDays,
              r.absentDays,
              r.sickDays,
              r.excusedDays,
              r.lateDays,
              `${r.attendancePercentage}%`,
              r.isMahroom ? tri('محروم', 'محروم', 'Mahroom') : tri('مجاز', 'مجاز', 'Eligible'),
            ]),
          })),
        });
        return;
      }

      const rows: CellValue[][] = [];
      for (const daySec of dailyReport.daySections) {
        for (const cls of daySec.classes) {
          if (dailyStatusFilter !== 'ABSENT') {
            for (const st of cls.presentStudents) {
              rows.push([
                formatShamsiDate(daySec.date, lang),
                cls.className,
                st.studentCode,
                st.fullName,
                getAttendanceStatusLabel('Present', lang),
              ]);
            }
          }
          if (dailyStatusFilter !== 'PRESENT') {
            for (const st of cls.absentStudents) {
              rows.push([
                formatShamsiDate(daySec.date, lang),
                cls.className,
                st.studentCode,
                st.fullName,
                getAttendanceStatusLabel('Absent', lang),
              ]);
            }
          }
          if (dailyStatusFilter === 'BOTH') {
            for (const st of cls.otherStudents) {
              rows.push([
                formatShamsiDate(daySec.date, lang),
                cls.className,
                st.studentCode,
                st.fullName,
                getAttendanceStatusLabel(st.status, lang),
              ]);
            }
          }
        }
      }
      exportMultiSheetExcel({
        filename: `attendance-daily-${dailyPeriod}-${todayShamsiISO()}`,
        rtl: dir === 'rtl',
        sheets: [
          {
            sheetName: tri('ورځنۍ حاضري', 'حاضری روزانه', 'Daily Attendance'),
            headers: [
              tri('نېټه', 'تاریخ', 'Date'),
              tri('ټولګی', 'صنف', 'Class'),
              t.code,
              t.name,
              t.status,
            ],
            rows,
          },
        ],
      });
      return;
    }

    if (reportTab === 'quality' && qualityReport) {
      exportMultiSheetExcel({
        filename: `attendance-quality-${qualityPeriod}-${todayShamsiISO()}`,
        rtl: dir === 'rtl',
        sheets: [
          {
            sheetName: tri('د شاګردانو کیفیت', 'کیفیت شاگردان', 'Student Quality'),
            headers: [
              tri('ټولګی', 'صنف', 'Class'),
              t.code,
              t.name,
              tri('ثبت شوي ورځې', 'روزهای ثبت‌شده', 'Marked Days'),
              tri('حاضر', 'حاضر', 'Present'),
              tri('غير حاضر', 'غایب', 'Absent'),
              tri('ناروغ', 'مریض', 'Sick'),
              tri('رخصت', 'رخصت', 'Excused'),
              tri('ناوخته', 'تأخیر', 'Late'),
              tri('حاضري٪', 'فیصدی٪', 'Rate %'),
              tri('کلنۍ غير حاضري', 'غیبت سالانه', 'Year Absent'),
              tri('کیفیت / ضابطه', 'کیفیت / ضابطه', 'Quality Tier'),
            ],
            rows: qualityReport.allRows.map((r) => [
              r.className,
              r.studentCode,
              r.fullName,
              r.totalDays,
              r.presentDays,
              r.absentDays,
              r.sickDays,
              r.excusedDays,
              r.lateDays,
              r.totalDays > 0 ? `${r.attendancePercentage}%` : '—',
              r.yearAbsentDays,
              getQualityTierLabel(r.qualityTier),
            ]),
          },
          {
            sheetName: tri('د ټولګیو لنډیز', 'خلاصه صنوف', 'Class Summary'),
            headers: [
              tri('ټولګی', 'صنف', 'Class'),
              tri('شاګردان', 'شاگردان', 'Students'),
              tri('حاضر', 'حاضر', 'Present'),
              tri('غير حاضر', 'غایب', 'Absent'),
              tri('حاضري٪', 'فیصدی٪', 'Rate %'),
              tri('عالي', 'عالی', 'Excellent'),
              tri('ښه', 'خوب', 'Good'),
              tri('اخطار', 'هشدار', 'Warning'),
              tri('محروم', 'محروم', 'Mahroom'),
            ],
            rows: qualityReport.classSummaries.map((c) => [
              c.className,
              c.totalStudents,
              c.presentMarks,
              c.absentMarks,
              `${c.avgAttendancePct}%`,
              c.excellentCount,
              c.goodCount,
              c.warningCount,
              c.mahroomCount,
            ]),
          },
        ],
      });
    }
  };

  const renderReportBody = (isPrintView: boolean) => (
    <div className={isPrintView ? 'space-y-4' : 'space-y-5'}>
      {/* Official Header Banner inside Print Portal */}
      {isPrintView && (
        <div className="border-b-2 border-teal-800 pb-3 mb-4 flex items-start justify-between gap-4">
          <div className="flex items-start gap-3">
            <BrandLogo size={40} variant="full" title={t.appName} className="rounded bg-white mt-0.5" />
            <div>
              <div className="text-sm font-bold text-teal-800">
                {schoolName} <span className="text-slate-400 font-normal">·</span>{' '}
                <span className="text-xs font-semibold text-slate-700">{t.appName}</span>
              </div>
              <h1 className="text-lg font-bold text-slate-900 mt-0.5">{reportTitle}</h1>
              <div className="text-xs text-slate-600 mt-1">
                {scopeLabel} · {periodSubtitle}
              </div>
            </div>
          </div>
          <div className="text-end text-xs text-slate-600 shrink-0">
            <div>
              {t.activeYear}: <span className="font-semibold text-slate-900">{yearName || '—'}</span>
            </div>
            <div className="mt-0.5">
              {t.date}: <span className="font-mono-num">{todayStr}</span>
            </div>
          </div>
        </div>
      )}

      {/* DAILY PRESENT / ABSENT LIST BY CLASS */}
      {reportTab === 'daily' && dailyReport && (
        <div className="space-y-4">
          {/* Summary KPI Bar */}
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5 text-xs">
            <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2">
              <div className="text-[11px] text-slate-500">{tri('ټولګي', 'صنوف', 'Classes')}</div>
              <div className="mt-0.5 text-base font-bold text-slate-900 font-mono-num">
                {dailyReport.totals.classesCount}
              </div>
            </div>
            <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2">
              <div className="text-[11px] text-slate-500">{tri('ثبت شوې ورځې', 'روزها', 'Days')}</div>
              <div className="mt-0.5 text-base font-bold text-slate-900 font-mono-num">
                {dailyReport.totals.daysCount}
              </div>
            </div>
            <div className="rounded-lg border border-emerald-200 bg-emerald-50/70 px-3 py-2">
              <div className="text-[11px] text-emerald-800">{getAttendanceStatusLabel('Present', lang)}</div>
              <div className="mt-0.5 text-base font-bold text-emerald-950 font-mono-num">
                {dailyReport.totals.presentCount}
              </div>
            </div>
            <div className="rounded-lg border border-rose-200 bg-rose-50/70 px-3 py-2">
              <div className="text-[11px] text-rose-800">{getAttendanceStatusLabel('Absent', lang)}</div>
              <div className="mt-0.5 text-base font-bold text-rose-950 font-mono-num">
                {dailyReport.totals.absentCount}
              </div>
            </div>
            <div className="rounded-lg border border-amber-200 bg-amber-50/70 px-3 py-2">
              <div className="text-[11px] text-amber-800">
                {tri('ناروغ / رخصت / ناوخته', 'مریض / رخصت / تأخیر', 'Sick / Exc / Late')}
              </div>
              <div className="mt-0.5 text-base font-bold text-amber-950 font-mono-num">
                {dailyReport.totals.otherCount}
              </div>
            </div>
          </div>

          {dailyReport.period === 'all' ? (
            dailyReport.cumulativeClasses.length === 0 ? (
              <div className="rounded-lg border border-slate-200 p-6 text-center text-xs text-slate-500">
                {t.noRecords}
              </div>
            ) : (
              dailyReport.cumulativeClasses.map((cls) => (
                <div
                  key={cls.classSectionId}
                  className="rounded-lg border border-slate-200 bg-white overflow-hidden break-inside-avoid"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 bg-slate-50 border-b border-slate-200 px-4 py-2.5 text-xs">
                    <span className="font-bold text-slate-900">{cls.className}</span>
                    <span className="font-mono-num text-[11px] text-slate-600">
                      {tri('شاګردان', 'شاگردان', 'Students')}: {cls.totalEnrolled} ·{' '}
                      <span className="text-emerald-700 font-semibold">
                        {getAttendanceStatusLabel('Present', lang)}: {cls.totalPresentMarks}
                      </span>{' '}
                      ·{' '}
                      <span className="text-rose-700 font-semibold">
                        {getAttendanceStatusLabel('Absent', lang)}: {cls.totalAbsentMarks}
                      </span>{' '}
                      · {tri('حاضري٪', 'فیصدی٪', 'Rate')}: {cls.attendanceRate}%
                    </span>
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-start text-xs">
                      <thead className="bg-slate-50/70 border-b border-slate-200 text-slate-600">
                        <tr>
                          <th className="px-3 py-2 text-start font-semibold">#</th>
                          <th className="px-3 py-2 text-start font-semibold">{t.code}</th>
                          <th className="px-3 py-2 text-start font-semibold">{t.name}</th>
                          {dailyStatusFilter !== 'ABSENT' && (
                            <th className="px-3 py-2 text-center font-semibold text-emerald-800">
                              {getAttendanceStatusLabel('Present', lang)}
                            </th>
                          )}
                          {dailyStatusFilter !== 'PRESENT' && (
                            <th className="px-3 py-2 text-center font-semibold text-rose-800">
                              {getAttendanceStatusLabel('Absent', lang)}
                            </th>
                          )}
                          <th className="px-3 py-2 text-center font-semibold">
                            {tri('ناروغ/رخصت/ناوخته', 'مریض/رخصت/تأخیر', 'Sick/Exc/Late')}
                          </th>
                          <th className="px-3 py-2 text-center font-semibold">{tri('سلنه', 'فیصدی', 'Rate %')}</th>
                          {dailyStatusFilter !== 'PRESENT' && (
                            <th className="px-3 py-2 text-start font-semibold">
                              {tri('د غیرحاضري نېټې / حالت', 'تاریخ‌های غیبت / حالت', 'Absent Dates / Status')}
                            </th>
                          )}
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {cls.rows.length === 0 ? (
                          <tr>
                            <td colSpan={8} className="px-3 py-4 text-center text-slate-400">
                              {t.noRecords}
                            </td>
                          </tr>
                        ) : (
                          cls.rows
                            .filter((r) => {
                              if (dailyStatusFilter === 'ABSENT') return r.absentDays > 0;
                              if (dailyStatusFilter === 'PRESENT') return r.presentDays > 0;
                              return true;
                            })
                            .map((r, idx) => (
                              <tr key={r.studentId}>
                                <td className="px-3 py-2 font-mono-num text-slate-500">{idx + 1}</td>
                                <td className="px-3 py-2 font-mono-num text-slate-700">{r.studentCode}</td>
                                <td className="px-3 py-2 font-medium text-slate-900">{r.fullName}</td>
                                {dailyStatusFilter !== 'ABSENT' && (
                                  <td className="px-3 py-2 text-center font-mono-num font-semibold text-emerald-700">
                                    {r.presentDays}
                                  </td>
                                )}
                                {dailyStatusFilter !== 'PRESENT' && (
                                  <td className="px-3 py-2 text-center font-mono-num font-semibold text-rose-700">
                                    {r.absentDays}
                                  </td>
                                )}
                                <td className="px-3 py-2 text-center font-mono-num text-slate-600">
                                  {r.sickDays + r.excusedDays + r.lateDays}
                                </td>
                                <td className="px-3 py-2 text-center font-mono-num font-semibold text-slate-900">
                                  {r.totalDays > 0 ? `${r.attendancePercentage}%` : '—'}
                                </td>
                                {dailyStatusFilter !== 'PRESENT' && (
                                  <td className="px-3 py-2 text-[11px] text-slate-600">
                                    {r.isMahroom && (
                                      <span className="inline-block me-1.5 rounded bg-rose-100 px-1.5 py-0.5 text-[10px] font-bold text-rose-800">
                                        {tri('محروم', 'محروم', 'Mahroom')}
                                      </span>
                                    )}
                                    {r.absentDates.length > 0 ? (
                                      <span className="font-mono-num">
                                        {r.absentDates.map((d) => formatShamsiDate(d, lang)).join('، ')}
                                      </span>
                                    ) : (
                                      <span className="text-slate-400">—</span>
                                    )}
                                  </td>
                                )}
                              </tr>
                            ))
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>
              ))
            )
          ) : dailyReport.daySections.length === 0 ? (
            <div className="rounded-lg border border-slate-200 p-6 text-center text-xs text-slate-500">
              {tri('د دې مودې لپاره کوم د حاضري ریکارډ نشته.', 'برای این دوره ریکارد حاضری ثبت نشده است.', 'No attendance records found for this period.')}
            </div>
          ) : (
            dailyReport.daySections.map((daySec) => (
              <div key={daySec.date} className="space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-teal-200 bg-teal-50/70 px-4 py-2 text-xs">
                  <div className="font-bold text-teal-950">
                    {tri('نېټه', 'تاریخ', 'Date')}:{' '}
                    <span className="font-mono-num">{formatShamsiDate(daySec.date, lang)}</span>
                  </div>
                  <div className="flex flex-wrap items-center gap-3 text-[11px] font-mono-num">
                    <span className="text-emerald-800 font-semibold">
                      {getAttendanceStatusLabel('Present', lang)}: {daySec.totals.presentCount}
                    </span>
                    <span className="text-rose-800 font-semibold">
                      {getAttendanceStatusLabel('Absent', lang)}: {daySec.totals.absentCount}
                    </span>
                    <span className="text-amber-800">
                      {tri('ناروغ/رخصت/ناوخته', 'مریض/رخصت/تأخیر', 'Other')}:{' '}
                      {daySec.totals.sickCount + daySec.totals.excusedCount + daySec.totals.lateCount}
                    </span>
                  </div>
                </div>

                {daySec.classes.map((cls) => (
                  <div
                    key={`${daySec.date}-${cls.classSectionId}`}
                    className="rounded-lg border border-slate-200 bg-white overflow-hidden break-inside-avoid"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2 bg-slate-50 border-b border-slate-200 px-4 py-2 text-xs">
                      <span className="font-bold text-slate-900">{cls.className}</span>
                      <span className="font-mono-num text-[11px] text-slate-600">
                        {tri('ټول شاګردان', 'کل شاگردان', 'Enrolled')}: {cls.totalEnrolled} ·{' '}
                        <span className="text-emerald-700 font-semibold">
                          {getAttendanceStatusLabel('Present', lang)}: {cls.presentCount}
                        </span>{' '}
                        ·{' '}
                        <span className="text-rose-700 font-semibold">
                          {getAttendanceStatusLabel('Absent', lang)}: {cls.absentCount}
                        </span>
                        {cls.unmarkedCount > 0 && (
                          <span className="text-slate-500">
                            {' '}· {tri('ناثبت شوي', 'ثبت‌نشده', 'Unmarked')}: {cls.unmarkedCount}
                          </span>
                        )}
                      </span>
                    </div>

                    <div
                      className={`grid gap-px bg-slate-200 ${
                        dailyStatusFilter === 'BOTH' ? 'grid-cols-1 md:grid-cols-2' : 'grid-cols-1'
                      }`}
                    >
                      {dailyStatusFilter !== 'ABSENT' && (
                        <div className="bg-white p-3 space-y-2">
                          <div className="flex items-center justify-between border-b border-emerald-100 pb-1.5 text-xs font-bold text-emerald-900">
                            <span>{tri('حاضر شاګردان', 'شاگردان حاضر', 'Present Students')}</span>
                            <span className="font-mono-num">{cls.presentStudents.length}</span>
                          </div>
                          {cls.presentStudents.length === 0 ? (
                            <p className="text-[11px] text-slate-400 py-1.5">
                              {tri('په دې ورځ حاضر شاګرد نشته.', 'شاگرد حاضری ثبت نشده است.', 'No present students recorded.')}
                            </p>
                          ) : (
                            <table className="w-full text-start text-[11px]">
                              <thead className="text-slate-500 border-b border-slate-100">
                                <tr>
                                  <th className="py-1 text-start font-medium">#</th>
                                  <th className="py-1 text-start font-medium">{t.code}</th>
                                  <th className="py-1 text-start font-medium">{t.name}</th>
                                  <th className="py-1 text-end font-medium">{t.status}</th>
                                </tr>
                              </thead>
                              <tbody className="divide-y divide-slate-100">
                                {cls.presentStudents.map((st, idx) => (
                                  <tr key={st.studentId}>
                                    <td className="py-1 font-mono-num text-slate-400">{idx + 1}</td>
                                    <td className="py-1 font-mono-num text-slate-600">{st.studentCode}</td>
                                    <td className="py-1 font-medium text-slate-900">{st.fullName}</td>
                                    <td className="py-1 text-end font-semibold text-emerald-700">
                                      {getAttendanceStatusLabel('Present', lang)}
                                    </td>
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          )}
                        </div>
                      )}

                      {dailyStatusFilter !== 'PRESENT' && (
                        <div className="bg-white p-3 space-y-2">
                          <div className="flex items-center justify-between border-b border-rose-100 pb-1.5 text-xs font-bold text-rose-900">
                            <span>{tri('غیرحاضر شاګردان', 'شاگردان غایب', 'Absent Students')}</span>
                            <span className="font-mono-num">{cls.absentStudents.length}</span>
                          </div>
                          {cls.absentStudents.length === 0 ? (
                            <p className="text-[11px] text-slate-400 py-1.5">
                              {tri('په دې ورځ غیرحاضر شاګرد نشته.', 'شاگرد غایب ثبت نشده است.', 'No absent students recorded.')}
                            </p>
                          ) : (
                            <table className="w-full text-start text-[11px]">
                              <thead className="text-slate-500 border-b border-slate-100">
                                <tr>
                                  <th className="py-1 text-start font-medium">#</th>
                                  <th className="py-1 text-start font-medium">{t.code}</th>
                                  <th className="py-1 text-start font-medium">{t.name}</th>
                                  <th className="py-1 text-end font-medium">{t.status}</th>
                                </tr>
                              </thead>
                              <tbody className="divide-y divide-slate-100">
                                {cls.absentStudents.map((st, idx) => (
                                  <tr key={st.studentId}>
                                    <td className="py-1 font-mono-num text-slate-400">{idx + 1}</td>
                                    <td className="py-1 font-mono-num text-slate-600">{st.studentCode}</td>
                                    <td className="py-1 font-medium text-slate-900">{st.fullName}</td>
                                    <td className="py-1 text-end font-semibold text-rose-700">
                                      {getAttendanceStatusLabel('Absent', lang)}
                                    </td>
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          )}

                          {dailyStatusFilter === 'BOTH' && cls.otherStudents.length > 0 && (
                            <div className="border-t border-slate-100 pt-2">
                              <div className="text-[11px] font-semibold text-amber-800 mb-1">
                                {tri('ناروغ / رخصت / ناوخته', 'مریض / رخصت / تأخیر', 'Sick / Excused / Late')} ({cls.otherStudents.length})
                              </div>
                              <div className="flex flex-wrap gap-1.5 text-[11px]">
                                {cls.otherStudents.map((st) => (
                                  <span
                                    key={st.studentId}
                                    className="rounded border border-amber-200 bg-amber-50 px-2 py-0.5 text-amber-900"
                                  >
                                    {st.fullName} ({getAttendanceStatusLabel(st.status, lang)})
                                  </span>
                                ))}
                              </div>
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            ))
          )}
        </div>
      )}

      {/* QUALITY & DISCIPLINE REPORT (DAY / MONTH / YEAR) */}
      {reportTab === 'quality' && qualityReport && (
        <div className="space-y-4">
          {/* Quality Summary Cards */}
          <div className="grid grid-cols-2 sm:grid-cols-6 gap-2.5 text-xs">
            <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2">
              <div className="text-[11px] text-slate-500">{tri('عمومي اوسط', 'اوسط حاضری', 'Avg Rate')}</div>
              <div className="mt-0.5 text-base font-bold text-slate-900 font-mono-num">
                {qualityReport.totals.avgAttendancePct}%
              </div>
            </div>
            <div className="rounded-lg border border-emerald-200 bg-emerald-50/70 px-3 py-2">
              <div className="text-[11px] text-emerald-800">
                {tri('عالي (۹۰٪ او پورته)', 'عالی (۹۰٪ و بالاتر)', 'Excellent (≥90%)')}
              </div>
              <div className="mt-0.5 text-base font-bold text-emerald-950 font-mono-num">
                {qualityReport.totals.excellentCount}
              </div>
            </div>
            <div className="rounded-lg border border-sky-200 bg-sky-50/70 px-3 py-2">
              <div className="text-[11px] text-sky-800">{tri('ښه (منظم)', 'خوب (منظم)', 'Good')}</div>
              <div className="mt-0.5 text-base font-bold text-sky-950 font-mono-num">
                {qualityReport.totals.goodCount}
              </div>
            </div>
            <div className="rounded-lg border border-amber-200 bg-amber-50/70 px-3 py-2">
              <div className="text-[11px] text-amber-800">
                {tri('اخطار', 'هشدار', 'Warning')} (
                {tri(
                  `تر ${qualityReport.rule.LowAttendancePercentage}٪ کم`,
                  `کمتر از ${qualityReport.rule.LowAttendancePercentage}%`,
                  `<${qualityReport.rule.LowAttendancePercentage}%`,
                )}
                )
              </div>
              <div className="mt-0.5 text-base font-bold text-amber-950 font-mono-num">
                {qualityReport.totals.warningCount}
              </div>
            </div>
            <div className="rounded-lg border border-rose-200 bg-rose-50/70 px-3 py-2">
              <div className="text-[11px] text-rose-800">
                {tri('محروم', 'محروم', 'Mahroom')} (
                {tri(
                  `له ${qualityReport.rule.ExamAbsenceLimit} زیات`,
                  `بیشتر از ${qualityReport.rule.ExamAbsenceLimit}`,
                  `>${qualityReport.rule.ExamAbsenceLimit}`,
                )}
                )
              </div>
              <div className="mt-0.5 text-base font-bold text-rose-950 font-mono-num">
                {qualityReport.totals.mahroomCount}
              </div>
            </div>
            <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2">
              <div className="text-[11px] text-slate-500">{tri('بې ریکارده', 'بدون ریکارد', 'No Data')}</div>
              <div className="mt-0.5 text-base font-bold text-slate-700 font-mono-num">
                {qualityReport.totals.noDataCount}
              </div>
            </div>
          </div>

          {/* Rules Reference Note */}
          <div className="rounded-lg border border-slate-200 bg-slate-50/60 px-3.5 py-2 text-[11px] text-slate-600 flex flex-wrap items-center justify-between gap-2">
            <span>
              {tri(
                `د ضوابطو معیار: د ټیټې حاضري خبرداری تر ${qualityReport.rule.LowAttendancePercentage}٪ کم · له ازموینې د محرومیت حد له ${qualityReport.rule.ExamAbsenceLimit} غیرحاضریو زیات`,
                `معیار ضوابط: هشدار حاضری پایین کمتر از ${qualityReport.rule.LowAttendancePercentage}% · حد محرومیت بیشتر از ${qualityReport.rule.ExamAbsenceLimit} روز غیبت`,
                `Rules Benchmark: Warning < ${qualityReport.rule.LowAttendancePercentage}% · Mahroom Limit > ${qualityReport.rule.ExamAbsenceLimit} absences`,
              )}
            </span>
            <span className="font-mono-num">
              {tri('ثبت شوي شاګردان', 'شاگردان ثبت‌شده', 'Marked')}: {qualityReport.totals.markedStudents} / {qualityReport.totals.totalStudents}
            </span>
          </div>

          {/* Class Summary Comparison Table (especially useful for General / ALL view) */}
          {qualityReport.classSummaries.length > 1 && (
            <div className="rounded-lg border border-slate-200 bg-white overflow-hidden break-inside-avoid">
              <div className="bg-slate-50 border-b border-slate-200 px-4 py-2 text-xs font-bold text-slate-900">
                {tri('د ټولګیو په کچه د حاضري کیفیت لنډیز', 'خلاصه کیفیت حاضری به تفکیک صنف', 'Class-wise Attendance Quality Summary')}
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-start text-xs">
                  <thead className="bg-slate-50/70 border-b border-slate-200 text-slate-600">
                    <tr>
                      <th className="px-3 py-2 text-start font-semibold">{tri('ټولګی', 'صنف', 'Class')}</th>
                      <th className="px-3 py-2 text-center font-semibold">{tri('شاګردان', 'شاگردان', 'Students')}</th>
                      <th className="px-3 py-2 text-center font-semibold text-emerald-800">{getAttendanceStatusLabel('Present', lang)}</th>
                      <th className="px-3 py-2 text-center font-semibold text-rose-800">{getAttendanceStatusLabel('Absent', lang)}</th>
                      <th className="px-3 py-2 text-center font-semibold">{tri('کیفیت٪', 'فیصدی٪', 'Rate %')}</th>
                      <th className="px-3 py-2 text-center font-semibold text-emerald-800">{tri('عالي', 'عالی', 'Excellent')}</th>
                      <th className="px-3 py-2 text-center font-semibold text-sky-800">{tri('ښه', 'خوب', 'Good')}</th>
                      <th className="px-3 py-2 text-center font-semibold text-amber-800">{tri('اخطار', 'هشدار', 'Warning')}</th>
                      <th className="px-3 py-2 text-center font-semibold text-rose-800">{tri('محروم', 'محروم', 'Mahroom')}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {qualityReport.classSummaries.map((c) => (
                      <tr key={c.classSectionId}>
                        <td className="px-3 py-2 font-medium text-slate-900">{c.className}</td>
                        <td className="px-3 py-2 text-center font-mono-num">{c.totalStudents}</td>
                        <td className="px-3 py-2 text-center font-mono-num text-emerald-700 font-semibold">{c.presentMarks}</td>
                        <td className="px-3 py-2 text-center font-mono-num text-rose-700 font-semibold">{c.absentMarks}</td>
                        <td className="px-3 py-2 text-center font-mono-num font-bold text-slate-900">{c.avgAttendancePct}%</td>
                        <td className="px-3 py-2 text-center font-mono-num text-emerald-700">{c.excellentCount}</td>
                        <td className="px-3 py-2 text-center font-mono-num text-sky-700">{c.goodCount}</td>
                        <td className="px-3 py-2 text-center font-mono-num text-amber-700">{c.warningCount}</td>
                        <td className="px-3 py-2 text-center font-mono-num text-rose-700 font-semibold">{c.mahroomCount}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* Detailed Student Quality Rows grouped by Class */}
          {qualityReport.classSummaries.length === 0 ? (
            <div className="rounded-lg border border-slate-200 p-6 text-center text-xs text-slate-500">
              {t.noRecords}
            </div>
          ) : (
            qualityReport.classSummaries.map((cls) => (
              <div
                key={cls.classSectionId}
                className="rounded-lg border border-slate-200 bg-white overflow-hidden break-inside-avoid"
              >
                <div className="flex flex-wrap items-center justify-between gap-2 bg-slate-50 border-b border-slate-200 px-4 py-2 text-xs">
                  <span className="font-bold text-slate-900">{cls.className}</span>
                  <span className="font-mono-num text-[11px] text-slate-600">
                    {tri('شاګردان', 'شاگردان', 'Students')}: {cls.totalStudents} ·{' '}
                    {tri('حاضري کیفیت', 'کیفیت حاضری', 'Rate')}: {cls.avgAttendancePct}% ·{' '}
                    {tri('محروم', 'محروم', 'Mahroom')}: {cls.mahroomCount}
                  </span>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-start text-xs">
                    <thead className="bg-slate-50/70 border-b border-slate-200 text-slate-600">
                      <tr>
                        <th className="px-3 py-2 text-start font-semibold">#</th>
                        <th className="px-3 py-2 text-start font-semibold">{t.code}</th>
                        <th className="px-3 py-2 text-start font-semibold">{t.name}</th>
                        <th className="px-3 py-2 text-center font-semibold text-emerald-800">
                          {getAttendanceStatusLabel('Present', lang)}
                        </th>
                        <th className="px-3 py-2 text-center font-semibold text-rose-800">
                          {getAttendanceStatusLabel('Absent', lang)}
                        </th>
                        <th className="px-3 py-2 text-center font-semibold">
                          {tri('ناروغ/رخصت/ناوخته', 'مریض/رخصت/تأخیر', 'Sick/Exc/Late')}
                        </th>
                        <th className="px-3 py-2 text-center font-semibold">
                          {tri('حاضري٪', 'فیصدی٪', 'Rate %')}
                        </th>
                        <th className="px-3 py-2 text-center font-semibold">
                          {tri('کلنۍ غير حاضري', 'غیبت کل سال', 'Year Absent')}
                        </th>
                        <th className="px-3 py-2 text-end font-semibold">
                          {tri('ضابطه / کیفیت', 'ضابطه / کیفیت', 'Quality Standing')}
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {cls.students.length === 0 ? (
                        <tr>
                          <td colSpan={9} className="px-3 py-4 text-center text-slate-400">
                            {t.noRecords}
                          </td>
                        </tr>
                      ) : (
                        cls.students.map((st, idx) => (
                          <tr key={st.studentId}>
                            <td className="px-3 py-2 font-mono-num text-slate-500">{idx + 1}</td>
                            <td className="px-3 py-2 font-mono-num text-slate-700">{st.studentCode}</td>
                            <td className="px-3 py-2 font-medium text-slate-900">{st.fullName}</td>
                            <td className="px-3 py-2 text-center font-mono-num text-emerald-700 font-semibold">
                              {st.presentDays}
                            </td>
                            <td className="px-3 py-2 text-center font-mono-num text-rose-700 font-semibold">
                              {st.absentDays}
                            </td>
                            <td className="px-3 py-2 text-center font-mono-num text-slate-600">
                              {st.sickDays + st.excusedDays + st.lateDays}
                            </td>
                            <td className="px-3 py-2 text-center font-mono-num font-bold text-slate-900">
                              {st.totalDays > 0 ? `${st.attendancePercentage}%` : '—'}
                            </td>
                            <td className="px-3 py-2 text-center font-mono-num text-slate-700">
                              {st.yearAbsentDays} / {qualityReport.rule.ExamAbsenceLimit}
                            </td>
                            <td className="px-3 py-2 text-end">
                              <span
                                className={`inline-block rounded border px-2 py-0.5 text-[10px] font-semibold ${getQualityTierClass(
                                  st.qualityTier,
                                )}`}
                              >
                                {getQualityTierLabel(st.qualityTier)}
                              </span>
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {/* Official Print Signatures */}
      {isPrintView && (
        <div className="mt-4 pt-3 border-t border-slate-300 grid grid-cols-2 gap-6 text-[11px] text-slate-700 break-inside-avoid">
          <div>
            <div className="font-semibold">
              {tri('د حاضري مسؤل / نګران استاد لاسلیک', 'امضای مسؤل حاضری / استاد نگران', 'Attendance Officer / Class Teacher Signature')}
            </div>
            <div className="mt-6 border-b border-dashed border-slate-400 w-44" />
          </div>
          <div className="text-end">
            <div className="font-semibold">
              {tri('د تعلیمي مرکز د مدیر / آمر تایید او مهر', 'تایید و مهر مدیر مکتب / مدرسه', 'Principal Approval & Stamp')}
            </div>
            <div className="mt-6 border-b border-dashed border-slate-400 w-44 ms-auto" />
          </div>
        </div>
      )}
    </div>
  );

  return (
    <>
      <div
        dir={dir}
        data-testid="attendance-report-modal"
        className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-3 sm:p-5 no-print"
        role="dialog"
        aria-modal="true"
        aria-label={reportTitle}
      >
        <div className="flex flex-col w-full max-w-6xl max-h-[92vh] rounded-2xl border border-slate-200 bg-white shadow-2xl overflow-hidden">
          {/* Modal Header */}
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 bg-slate-50 px-5 py-3.5">
            <div className="flex items-center gap-2">
              <ClipboardList className="w-5 h-5 text-teal-700 shrink-0" />
              <div>
                <h2 className="text-sm font-bold text-slate-900">{reportTitle}</h2>
                <p className="text-[11px] text-slate-500">
                  {scopeLabel} · {periodSubtitle}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                data-testid="att-modal-print-btn"
                onClick={() => setPrintingOpen(true)}
                className="inline-flex items-center gap-1.5 rounded-lg bg-teal-700 px-3.5 py-2 text-xs font-semibold text-white hover:bg-teal-800 cursor-pointer transition-colors"
              >
                <Printer className="w-3.5 h-3.5" />
                <span>{t.print}</span>
              </button>
              <button
                type="button"
                data-testid="att-modal-pdf-btn"
                onClick={handleExportPdf}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-rose-50 hover:border-rose-300 cursor-pointer transition-colors"
              >
                <FileText className="w-3.5 h-3.5 text-rose-600" />
                <span>{t.exportPdf}</span>
              </button>
              <button
                type="button"
                data-testid="att-modal-excel-btn"
                onClick={handleExportExcel}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-emerald-50 hover:border-emerald-300 cursor-pointer transition-colors"
              >
                <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-700" />
                <span>{t.exportExcel}</span>
              </button>
              <button
                type="button"
                data-testid="att-modal-close-btn"
                onClick={onClose}
                aria-label={t.close}
                className="inline-flex items-center justify-center rounded-lg border border-slate-200 bg-white p-2 text-slate-600 hover:bg-slate-100 hover:text-slate-900 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Modal Controls Strip */}
          <div className="border-b border-slate-200 bg-white px-5 py-3 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              {/* Report Tab Switcher */}
              <div className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 p-1 text-xs">
                <button
                  type="button"
                  data-testid="att-report-tab-daily"
                  onClick={() => setReportTab('daily')}
                  className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 font-medium cursor-pointer transition-colors ${
                    reportTab === 'daily'
                      ? 'bg-teal-700 text-white'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  <span>{tri('د حاضر او غیرحاضر لیست', 'لست حاضر و غیرحاضر', 'Present & Absent List')}</span>
                </button>
                <button
                  type="button"
                  data-testid="att-report-tab-quality"
                  onClick={() => setReportTab('quality')}
                  className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 font-medium cursor-pointer transition-colors ${
                    reportTab === 'quality'
                      ? 'bg-teal-700 text-white'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <ShieldCheck className="w-3.5 h-3.5" />
                  <span>{tri('د حاضري ضوابطو او کیفیت راپور', 'گزارش ضوابط و کیفیت حاضری', 'Discipline & Quality Report')}</span>
                </button>
              </div>

              {/* Scope Selector (General All Classes vs Selected Class) */}
              <div className="flex flex-wrap items-center gap-2">
                {!isClassRestricted && (
                  <div className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 p-1 text-xs">
                    <button
                      type="button"
                      data-testid="att-report-scope-all"
                      onClick={() => setScope('ALL')}
                      className={`rounded-md px-2.5 py-1 font-medium cursor-pointer transition-colors ${
                        effectiveScope === 'ALL'
                          ? 'bg-teal-700 text-white'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {tri('عمومي (ټول ټولګي)', 'عمومی (تمام صنوف)', 'General (All Classes)')}
                    </button>
                    <button
                      type="button"
                      data-testid="att-report-scope-class"
                      onClick={() => setScope('CLASS')}
                      className={`rounded-md px-2.5 py-1 font-medium cursor-pointer transition-colors ${
                        effectiveScope === 'CLASS'
                          ? 'bg-teal-700 text-white'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {tri('د ټولګي په اساس', 'بر اساس صنف', 'By Class')}
                    </button>
                  </div>
                )}

                {effectiveScope === 'CLASS' && (
                  <select
                    aria-label={tri('ټولګی', 'صنف', 'Class')}
                    data-testid="att-report-class-select"
                    value={effectiveClassId}
                    onChange={(e) => setClassSectionId(e.target.value)}
                    disabled={yearClassSections.length <= 1}
                    className={selectInlineClassName}
                  >
                    {yearClassSections.map((cs) => (
                      <option key={cs.Id} value={cs.Id}>
                        {getCsName(cs.Id)}
                      </option>
                    ))}
                  </select>
                )}
              </div>
            </div>

            {/* Secondary Filter Bar per Tab */}
            {reportTab === 'daily' ? (
              <div className="flex flex-wrap items-center gap-2.5 pt-1 text-xs">
                {/* Period: Selected Day / Day-by-Day / All */}
                <div className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 p-1">
                  <button
                    type="button"
                    data-testid="att-daily-period-day"
                    onClick={() => setDailyPeriod('day')}
                    className={`rounded-md px-2.5 py-1 font-medium cursor-pointer transition-colors ${
                      dailyPeriod === 'day'
                        ? 'bg-teal-700 text-white'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {tri('ټاکلې شوې ورځ', 'روز انتخاب‌شده', 'Single Day')}
                  </button>
                  <button
                    type="button"
                    data-testid="att-daily-period-daybyday"
                    onClick={() => setDailyPeriod('dayByDay')}
                    className={`rounded-md px-2.5 py-1 font-medium cursor-pointer transition-colors ${
                      dailyPeriod === 'dayByDay'
                        ? 'bg-teal-700 text-white'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {tri('د ورځې ورځې', 'روز به روز', 'Day-by-Day')}
                  </button>
                  <button
                    type="button"
                    data-testid="att-daily-period-all"
                    onClick={() => setDailyPeriod('all')}
                    className={`rounded-md px-2.5 py-1 font-medium cursor-pointer transition-colors ${
                      dailyPeriod === 'all'
                        ? 'bg-teal-700 text-white'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {tri('ټول (مجموعي)', 'همه (مجموعی)', 'All Cumulative')}
                  </button>
                </div>

                {dailyPeriod === 'day' && (
                  <ShamsiDateInput
                    inline
                    ariaLabel={t.date}
                    value={selectedDate}
                    onChange={setSelectedDate}
                  />
                )}

                {dailyPeriod === 'dayByDay' && (
                  <select
                    aria-label={tri('میاشت', 'ماه', 'Month')}
                    data-testid="att-daily-month-filter"
                    value={dailyMonthFilter}
                    onChange={(e) => setDailyMonthFilter(e.target.value)}
                    className={selectInlineClassName}
                  >
                    <option value="ALL">
                      {tri('ټولې ثبت شوې ورځې', 'تمام روزهای ثبت‌شده', 'All Recorded Days')}
                    </option>
                    {monthsList.map((mName, idx) => {
                      const mNum = String(idx + 1).padStart(2, '0');
                      const val = `${String(yearNumForDailyMonths).padStart(4, '0')}-${mNum}`;
                      const label =
                        lang === 'en'
                          ? `${mNum} - ${mName} ${yearNumForDailyMonths}`
                          : `${toLocalDigits(mNum, lang)} - ${mName} ${toLocalDigits(yearNumForDailyMonths, lang)}`;
                      return (
                        <option key={val} value={val}>
                          {label}
                        </option>
                      );
                    })}
                  </select>
                )}

                {/* Status filter: Both / Only Present / Only Absent */}
                <div className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 p-1 ms-auto">
                  <button
                    type="button"
                    data-testid="att-status-filter-both"
                    onClick={() => setDailyStatusFilter('BOTH')}
                    className={`rounded-md px-2.5 py-1 font-medium cursor-pointer transition-colors ${
                      dailyStatusFilter === 'BOTH'
                        ? 'bg-slate-800 text-white'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {tri('حاضر او غیرحاضر', 'حاضر و غایب', 'Present & Absent')}
                  </button>
                  <button
                    type="button"
                    data-testid="att-status-filter-present"
                    onClick={() => setDailyStatusFilter('PRESENT')}
                    className={`rounded-md px-2.5 py-1 font-medium cursor-pointer transition-colors ${
                      dailyStatusFilter === 'PRESENT'
                        ? 'bg-emerald-700 text-white'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {tri('یوازې حاضر', 'فقط حاضر', 'Only Present')}
                  </button>
                  <button
                    type="button"
                    data-testid="att-status-filter-absent"
                    onClick={() => setDailyStatusFilter('ABSENT')}
                    className={`rounded-md px-2.5 py-1 font-medium cursor-pointer transition-colors ${
                      dailyStatusFilter === 'ABSENT'
                        ? 'bg-rose-700 text-white'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {tri('یوازې غیرحاضر', 'فقط غایب', 'Only Absent')}
                  </button>
                </div>
              </div>
            ) : (
              <div className="flex flex-wrap items-center gap-2.5 pt-1 text-xs">
                <div className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 p-1">
                  <button
                    type="button"
                    data-testid="att-quality-period-day"
                    onClick={() => setQualityPeriod('day')}
                    className={`rounded-md px-2.5 py-1 font-medium cursor-pointer transition-colors ${
                      qualityPeriod === 'day'
                        ? 'bg-teal-700 text-white'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {tri('د ورځې', 'روزانه', 'Day')}
                  </button>
                  <button
                    type="button"
                    data-testid="att-quality-period-month"
                    onClick={() => setQualityPeriod('month')}
                    className={`rounded-md px-2.5 py-1 font-medium cursor-pointer transition-colors ${
                      qualityPeriod === 'month'
                        ? 'bg-teal-700 text-white'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {tri('د میاشتې', 'ماهانه', 'Month')}
                  </button>
                  <button
                    type="button"
                    data-testid="att-quality-period-year"
                    onClick={() => setQualityPeriod('year')}
                    className={`rounded-md px-2.5 py-1 font-medium cursor-pointer transition-colors ${
                      qualityPeriod === 'year'
                        ? 'bg-teal-700 text-white'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {tri('د ټول کال', 'کل سال', 'Full Year')}
                  </button>
                </div>

                {qualityPeriod === 'day' && (
                  <ShamsiDateInput
                    inline
                    ariaLabel={t.date}
                    value={selectedDate}
                    onChange={setSelectedDate}
                  />
                )}

                {qualityPeriod === 'month' && (
                  <div className="inline-flex items-center gap-1.5">
                    <select
                      aria-label={tri('کال', 'سال', 'Year')}
                      data-testid="att-quality-year-select"
                      value={qualityYearNum}
                      onChange={(e) => setQualityYearNum(Number(e.target.value))}
                      className={selectInlineClassName}
                    >
                      {Array.from({ length: 16 }, (_, idx) => 1395 + idx).map((yr) => (
                        <option key={yr} value={yr}>
                          {lang === 'en' ? String(yr) : toLocalDigits(yr, lang)}
                        </option>
                      ))}
                    </select>
                    <select
                      aria-label={tri('میاشت', 'ماه', 'Month')}
                      data-testid="att-quality-month-select"
                      value={qualityMonthNum}
                      onChange={(e) => setQualityMonthNum(Number(e.target.value))}
                      className={selectInlineClassName}
                    >
                      {monthsList.map((mName, idx) => {
                        const mNum = idx + 1;
                        const numLabel =
                          lang === 'en'
                            ? String(mNum).padStart(2, '0')
                            : toLocalDigits(String(mNum).padStart(2, '0'), lang);
                        return (
                          <option key={mNum} value={mNum}>
                            {numLabel} - {mName}
                          </option>
                        );
                      })}
                    </select>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Scrollable Preview Content */}
          <div className="flex-1 overflow-y-auto bg-slate-50/40 p-5" data-testid="att-report-preview">
            {renderReportBody(false)}
          </div>
        </div>
      </div>

      {/* Dedicated A4 Print Portal */}
      {printingOpen &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            dir={dir}
            data-testid="attendance-print-portal"
            className="attendance-print-portal hidden print:block bg-white text-slate-900"
            style={{ width: '100%', padding: '3mm 4mm', boxSizing: 'border-box' }}
          >
            <style>{`@page { size: A4 portrait; margin: 8mm; }`}</style>
            {renderReportBody(true)}
          </div>,
          document.body,
        )}
    </>
  );
};
