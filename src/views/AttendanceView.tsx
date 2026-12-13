import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Award,
  Ban,
  CheckCheck,
  Printer,
  Save,
  ShieldCheck,
  UserCheck,
  UserX,
} from 'lucide-react';
import { uid, useDatabase, useModuleSubTab } from '../context/DatabaseContext';
import { useI18n } from '../context/I18nContext';
import { Field, inputClassName, selectInlineClassName } from '../components/common/FormField';
import { ShamsiDateInput } from '../components/common/ShamsiDateInput';
import { evaluateStudentAttendance } from '../logic/inventoryLibrary';
import {
  computePersonnelAttendanceOverview,
  computeStudentAttendanceOverview,
} from '../logic/attendanceAnalytics';
import { formatClassSectionLabel } from '../logic/classLabels';
import { getAllowedAttendanceTabs, isClassSectionAllowedForUser } from '../logic/permissions';
import { StatusText } from '../components/common/StatusText';
import { ExportButtons } from '../components/common/ExportButtons';
import {
  AttendanceReportModal,
  type AttendanceReportTab,
} from '../components/attendance/AttendanceReportModal';
import { todayShamsiISO } from '../utils/date';
import { getAttendanceStatusLabel, getPersonnelTypeLabel } from '../utils/labels';
import type { AttendanceStatus } from '../types/schema';

export const AttendanceView: React.FC = () => {
  const {
    db,
    activeYearId,
    setActiveYearId,
    userAccess,
    updateDb,
    pendingEntitySelection,
    clearPendingEntitySelection,
    pendingBatchCount,
    flushPendingBatches,
  } = useDatabase();
  const { t, lang, tri } = useI18n();
  const [rawTab, setTab] = useModuleSubTab<'students' | 'personnel' | 'rules'>(
    'attendance',
    'students',
  );
  const [overviewScope, setOverviewScope] = useState<'ALL' | 'CLASS'>('ALL');
  const [overviewPeriod, setOverviewPeriod] = useState<'day' | 'overall'>('day');
  const [batchSaveStatus, setBatchSaveStatus] = useState<string>('');
  const [savingBatch, setSavingBatch] = useState(false);
  const [reportModal, setReportModal] = useState<{ open: boolean; tab: AttendanceReportTab }>({
    open: false,
    tab: 'daily',
  });

  const allowedTabs = useMemo(() => getAllowedAttendanceTabs(userAccess), [userAccess]);
  const tab = allowedTabs.includes(rawTab) ? rawTab : allowedTabs[0];
  const isClassRestricted = userAccess.assignedClassSectionIds.length > 0;
  const effectiveOverviewScope: 'ALL' | 'CLASS' = isClassRestricted ? 'CLASS' : overviewScope;

  const yearClassSections = useMemo(
    () =>
      (db?.classSections.filter((cs) => cs.SchoolYearId === activeYearId) || []).filter((cs) =>
        isClassSectionAllowedForUser(userAccess, cs.Id),
      ),
    [db?.classSections, activeYearId, userAccess],
  );
  const [selectedCsId, setSelectedCsId] = useState(yearClassSections[0]?.Id || '');
  const [selectedDate, setSelectedDate] = useState(todayShamsiISO());

  useEffect(() => {
    if (pendingEntitySelection?.kind !== 'classSection' || !db) return;
    const cs = db.classSections.find((item) => item.Id === pendingEntitySelection.id);
    if (!cs) return;
    if (cs.SchoolYearId && cs.SchoolYearId !== activeYearId) {
      setActiveYearId(cs.SchoolYearId);
    }
    setTab('students');
    setSelectedCsId(cs.Id);
    clearPendingEntitySelection();
  }, [
    pendingEntitySelection,
    db,
    activeYearId,
    setActiveYearId,
    setTab,
    clearPendingEntitySelection,
  ]);

  const currentCsId =
    selectedCsId && yearClassSections.some((cs) => cs.Id === selectedCsId)
      ? selectedCsId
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

  const studentOverview = useMemo(() => {
    if (!db) return null;
    return computeStudentAttendanceOverview(db, activeYearId, {
      classSectionId: effectiveOverviewScope === 'CLASS' ? currentCsId : 'ALL',
      selectedDate,
      rule,
      topLimit: 5,
    });
  }, [db, activeYearId, effectiveOverviewScope, currentCsId, selectedDate, rule]);

  const personnelOverview = useMemo(() => {
    if (!db) return null;
    return computePersonnelAttendanceOverview(db, {
      selectedDate,
      lowThresholdPct: rule.LowAttendancePercentage,
      topLimit: 5,
    });
  }, [db, selectedDate, rule.LowAttendancePercentage]);

  if (!db) return null;

  const enrolledStudentIds = db.studentEnrollments
    .filter(
      (e) =>
        e.SchoolYearId === activeYearId &&
        e.ClassSectionId === currentCsId &&
        e.Status !== 'Withdrawn',
    )
    .map((e) => e.StudentId);

  const enrolledStudents = db.students.filter((s) => enrolledStudentIds.includes(s.Id));

  const setStudentAttendance = (studentId: string, status: AttendanceStatus) => {
    if (!currentCsId) return;
    updateDb(
      (prev) => {
        const existing = prev.studentAttendance.find(
          (a) =>
            a.StudentId === studentId &&
            a.SchoolYearId === activeYearId &&
            a.ClassSectionId === currentCsId &&
            a.Date === selectedDate,
        );
        if (existing) {
          return {
            ...prev,
            studentAttendance: prev.studentAttendance.map((a) =>
              a.Id === existing.Id ? { ...a, Status: status } : a,
            ),
          };
        }
        return {
          ...prev,
          studentAttendance: [
            ...prev.studentAttendance,
            {
              Id: uid('satt'),
              StudentId: studentId,
              SchoolYearId: activeYearId,
              ClassSectionId: currentCsId,
              Date: selectedDate,
              Status: status,
              Notes: '',
            },
          ],
        };
      },
      {
        action: 'ATTENDANCE',
        module: 'Attendance',
        recordId: studentId,
        details: `Marked student attendance ${status} on ${selectedDate}`,
        classSectionId: currentCsId,
        batchScope: {
          kind: 'student_attendance',
          schoolYearId: activeYearId,
          classSectionId: currentCsId,
          date: selectedDate,
        },
      },
    );
    setBatchSaveStatus('');
  };

  const markAllStudentsPresent = () => {
    if (enrolledStudents.length === 0 || !currentCsId) return;
    updateDb(
      (prev) => {
        const nextList = [...prev.studentAttendance];
        for (const st of enrolledStudents) {
          const idx = nextList.findIndex(
            (a) =>
              a.StudentId === st.Id &&
              a.SchoolYearId === activeYearId &&
              a.ClassSectionId === currentCsId &&
              a.Date === selectedDate,
          );
          if (idx >= 0) {
            nextList[idx] = { ...nextList[idx], Status: 'Present' };
          } else {
            nextList.push({
              Id: uid('satt'),
              StudentId: st.Id,
              SchoolYearId: activeYearId,
              ClassSectionId: currentCsId,
              Date: selectedDate,
              Status: 'Present',
              Notes: '',
            });
          }
        }
        return { ...prev, studentAttendance: nextList };
      },
      {
        action: 'ATTENDANCE_BULK',
        module: 'Attendance',
        recordId: currentCsId,
        details: `Marked all students present for ${currentCsId} on ${selectedDate}`,
        classSectionId: currentCsId,
        batchScope: {
          kind: 'student_attendance',
          schoolYearId: activeYearId,
          classSectionId: currentCsId,
          date: selectedDate,
        },
      },
    );
    setBatchSaveStatus('');
  };

  const setPersonnelAttendance = (personnelId: string, status: AttendanceStatus) => {
    if (userAccess.attendanceStudentsOnly) return;
    updateDb(
      (prev) => {
        const existing = prev.personnelAttendance.find(
          (a) => a.PersonnelId === personnelId && a.Date === selectedDate,
        );
        if (existing) {
          return {
            ...prev,
            personnelAttendance: prev.personnelAttendance.map((a) =>
              a.Id === existing.Id ? { ...a, Status: status } : a,
            ),
          };
        }
        return {
          ...prev,
          personnelAttendance: [
            ...prev.personnelAttendance,
            {
              Id: uid('patt'),
              PersonnelId: personnelId,
              Date: selectedDate,
              Status: status,
              Notes: '',
            },
          ],
        };
      },
      {
        action: 'PERSONNEL_ATTENDANCE',
        module: 'Attendance',
        recordId: personnelId,
        details: `Marked personnel attendance ${status} on ${selectedDate}`,
        batchScope: {
          kind: 'personnel_attendance',
          schoolYearId: activeYearId,
          classSectionId: 'all',
          date: selectedDate,
        },
      },
    );
    setBatchSaveStatus('');
  };

  const markAllPersonnelPresent = () => {
    if (userAccess.attendanceStudentsOnly || db.personnel.length === 0) return;
    updateDb(
      (prev) => {
        const nextList = [...prev.personnelAttendance];
        for (const p of prev.personnel) {
          const idx = nextList.findIndex(
            (a) => a.PersonnelId === p.Id && a.Date === selectedDate,
          );
          if (idx >= 0) {
            nextList[idx] = { ...nextList[idx], Status: 'Present' };
          } else {
            nextList.push({
              Id: uid('patt'),
              PersonnelId: p.Id,
              Date: selectedDate,
              Status: 'Present',
              Notes: '',
            });
          }
        }
        return { ...prev, personnelAttendance: nextList };
      },
      {
        action: 'PERSONNEL_ATTENDANCE_BULK',
        module: 'Attendance',
        recordId: 'all',
        details: `Marked all personnel present on ${selectedDate}`,
        batchScope: {
          kind: 'personnel_attendance',
          schoolYearId: activeYearId,
          classSectionId: 'all',
          date: selectedDate,
        },
      },
    );
    setBatchSaveStatus('');
  };

  const handleFlushDailyBatch = async () => {
    setSavingBatch(true);
    try {
      const res = await flushPendingBatches();
      setBatchSaveStatus(
        res.flushed > 0
          ? tri(
              'حاضري د ټولګي/نېټې په ۱ ګروپي سند کې خوندي شوه.',
              'حاضری این صنف/تاریخ در ۱ سند یکجا ذخیره شد.',
              'Saved class/date attendance in 1 grouped document.',
            )
          : tri(
              'حاضري آفلاین خوندي ده (په ۱ سند کې همغږي کیږي).',
              'حاضری به‌صورت آفلاین ذخیره شد.',
              'Saved offline (grouped as 1 doc per class/date).',
            ),
      );
    } finally {
      setSavingBatch(false);
    }
  };

  const getCsName = (csId: string) => {
    const cs = db.classSections.find((x) => x.Id === csId);
    return formatClassSectionLabel(cs, db.classes, db.sections, csId || '—');
  };

  const statuses: { value: AttendanceStatus; label: string; activeClass: string }[] = [
    {
      value: 'Present',
      label: getAttendanceStatusLabel('Present', lang),
      activeClass: 'bg-emerald-600 text-white border-emerald-600',
    },
    {
      value: 'Absent',
      label: getAttendanceStatusLabel('Absent', lang),
      activeClass: 'bg-rose-600 text-white border-rose-600',
    },
    {
      value: 'Sick',
      label: getAttendanceStatusLabel('Sick', lang),
      activeClass: 'bg-indigo-600 text-white border-indigo-600',
    },
    {
      value: 'Excused',
      label: getAttendanceStatusLabel('Excused', lang),
      activeClass: 'bg-sky-600 text-white border-sky-600',
    },
    {
      value: 'Late',
      label: getAttendanceStatusLabel('Late', lang),
      activeClass: 'bg-amber-600 text-white border-amber-600',
    },
  ];

  const activeOverview = tab === 'students' ? studentOverview : personnelOverview;
  const overallStats = activeOverview?.overall;
  const dayStats = activeOverview?.dayStats;
  const isDayMode = overviewPeriod === 'day';

  const cardStats = isDayMode && dayStats
    ? {
        totalRecords: dayStats.marked,
        totalEntities: dayStats.totalInScope,
        present: dayStats.present,
        absent: dayStats.absent,
        sick: dayStats.sick,
        excused: dayStats.excused,
        late: dayStats.late,
        absentPeopleCount: dayStats.absent,
        mahroomCount: overallStats?.mahroomCount || 0,
        lowAttendanceCount: overallStats?.lowAttendanceCount || 0,
        attendanceRate:
          dayStats.marked > 0
            ? Math.round(
                ((dayStats.present + dayStats.late + dayStats.excused + dayStats.sick) /
                  dayStats.marked) *
                  100,
              )
            : 0,
      }
    : overallStats;

  const totalSafe = Math.max(1, cardStats?.totalRecords || 0);

  const existingStudentMap = new Map(db.students.map((s) => [s.Id, s]));
  const existingPersonnelMap = new Map(db.personnel.map((p) => [p.Id, p]));
  const scopedStudentEnrollmentSet = new Set(
    db.studentEnrollments
      .filter(
        (e) =>
          existingStudentMap.has(e.StudentId) &&
          e.SchoolYearId === activeYearId &&
          e.Status !== 'Withdrawn' &&
          (overviewScope === 'ALL' && !isClassRestricted
            ? true
            : e.ClassSectionId === currentCsId),
      )
      .map((e) => e.StudentId),
  );

  const dayStudentRecs = db.studentAttendance.filter(
    (a) =>
      a.SchoolYearId === activeYearId &&
      a.Date === selectedDate &&
      scopedStudentEnrollmentSet.has(a.StudentId) &&
      (effectiveOverviewScope === 'ALL' || a.ClassSectionId === currentCsId),
  );
  const dayStudentAbsent = dayStudentRecs.filter((a) => a.Status === 'Absent');
  const dayStudentExcuseOrLate = dayStudentRecs.filter(
    (a) => a.Status === 'Sick' || a.Status === 'Excused' || a.Status === 'Late',
  );
  const dayStudentPresent = dayStudentRecs.filter((a) => a.Status === 'Present');

  const dayPersonnelRecs = db.personnelAttendance.filter(
    (a) => a.Date === selectedDate && existingPersonnelMap.has(a.PersonnelId),
  );
  const dayPersonnelAbsent = dayPersonnelRecs.filter((a) => a.Status === 'Absent');
  const dayPersonnelExcuseOrLate = dayPersonnelRecs.filter(
    (a) => a.Status === 'Sick' || a.Status === 'Excused' || a.Status === 'Late',
  );
  const dayPersonnelPresent = dayPersonnelRecs.filter((a) => a.Status === 'Present');

  return (
    <div className="space-y-5">
      {(userAccess.attendanceStudentsOnly || isClassRestricted) && (
        <div
          data-testid="attendance-scope-notice"
          className="rounded-xl border border-teal-200 bg-teal-50/70 px-4 py-2.5 text-xs text-teal-950 flex flex-wrap items-center justify-between gap-2 no-print"
        >
          <span>
            {isClassRestricted && yearClassSections.length > 0
              ? tri(
                  `د ټولګي محدود صلاحیت: تاسو یوازې د «${getCsName(currentCsId)}» د شاګردانو حاضري اخیستلی شئ.`,
                  `صلاحیت محدود به صنف: شما فقط حاضری شاگردان صنف «${getCsName(currentCsId)}» را گرفته می‌توانید.`,
                  `Class-Restricted Access: You can only take student attendance for "${getCsName(currentCsId)}".`,
                )
              : isClassRestricted
                ? tri(
                    'ستاسو ټاکلی ټولګی په دې تعلیمي کال کې ونه موندل شو. له مدیر سره اړیکه ونیسئ.',
                    'صنف انتخاب‌شده برای حساب شما در این سال تعلیمی یافت نشد.',
                    'Your assigned class section was not found in the active school year.',
                  )
                : tri(
                    'محدود صلاحیت: تاسو یوازې د شاګردانو د حاضري اخیستلو اجازه لرئ (د کارکوونکو حاضري او قوانین بند دي).',
                    'صلاحیت محدود: شما فقط اجازه گرفتن حاضری شاگردان را دارید.',
                    'Restricted Access: Student Attendance only (Personnel Attendance and Rules are disabled).',
                  )}
          </span>
        </div>
      )}

      {/* Top Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1 rounded-lg border border-slate-200 bg-white p-1">
          <button
            type="button"
            data-testid="att-tab-students"
            onClick={() => setTab('students')}
            className={`rounded-md px-3.5 py-1.5 text-xs font-medium cursor-pointer transition-colors ${
              tab === 'students' ? 'bg-teal-700 text-white' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            {tri('د شاګردانو حاضري', 'حاضری شاگردان', 'Student Attendance')}
          </button>
          {allowedTabs.includes('personnel') && (
            <button
              type="button"
              data-testid="att-tab-personnel"
              onClick={() => setTab('personnel')}
              className={`rounded-md px-3.5 py-1.5 text-xs font-medium cursor-pointer transition-colors ${
                tab === 'personnel' ? 'bg-teal-700 text-white' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {tri('د کارکوونکو حاضري', 'حاضری پرسونل', 'Personnel Attendance')}
            </button>
          )}
          {allowedTabs.includes('rules') && (
            <button
              type="button"
              data-testid="att-tab-rules"
              onClick={() => setTab('rules')}
              className={`rounded-md px-3.5 py-1.5 text-xs font-medium cursor-pointer transition-colors ${
                tab === 'rules' ? 'bg-teal-700 text-white' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {tri('حاضري قوانین', 'قوانین حاضری', 'Attendance Rules')}
            </button>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2 no-print">
          {tab === 'students' && (
            <select
              aria-label={tri('ټولګی', 'صنف', 'Class')}
              data-testid="att-class-select"
              value={currentCsId}
              onChange={(e) => setSelectedCsId(e.target.value)}
              disabled={yearClassSections.length <= 1}
              className={selectInlineClassName}
            >
              {yearClassSections.length === 0 ? (
                <option value="">{tri('ټولګی نشته', 'صنف یافت نشد', 'No class')}</option>
              ) : (
                yearClassSections.map((cs) => (
                  <option key={cs.Id} value={cs.Id}>
                    {getCsName(cs.Id)}
                  </option>
                ))
              )}
            </select>
          )}
          <ShamsiDateInput
            inline
            ariaLabel={t.date}
            value={selectedDate}
            onChange={setSelectedDate}
          />
          {tab === 'students' && userAccess.restrictions.canExport && (
            <>
              <button
                type="button"
                data-testid="btn-print-present-absent"
                onClick={() => setReportModal({ open: true, tab: 'daily' })}
                className="inline-flex items-center gap-1.5 rounded-lg border border-teal-200 bg-teal-50 px-3 py-2 text-xs font-semibold text-teal-900 hover:bg-teal-100 cursor-pointer transition-colors whitespace-nowrap"
              >
                <Printer className="w-3.5 h-3.5 text-teal-700" />
                <span>{tri('د حاضر/غیرحاضر چاپ', 'چاپ حاضر و غایب', 'Print Present/Absent')}</span>
              </button>
              <button
                type="button"
                data-testid="btn-print-quality-report"
                onClick={() => setReportModal({ open: true, tab: 'quality' })}
                className="inline-flex items-center gap-1.5 rounded-lg border border-sky-200 bg-sky-50 px-3 py-2 text-xs font-semibold text-sky-900 hover:bg-sky-100 cursor-pointer transition-colors whitespace-nowrap"
              >
                <ShieldCheck className="w-3.5 h-3.5 text-sky-700" />
                <span>{tri('د حاضري کیفیت راپور', 'گزارش کیفیت حاضری', 'Quality Report')}</span>
              </button>
            </>
          )}
          <ExportButtons
            onPrint={
              tab === 'students' ? () => setReportModal({ open: true, tab: 'daily' }) : undefined
            }
            title={
              tab === 'students'
                ? `${tri('د شاګردانو حاضري', 'حاضری شاگردان', 'Student Attendance')} — ${getCsName(currentCsId)}`
                : tab === 'personnel'
                  ? tri('د کارکوونکو حاضري', 'حاضری پرسونل', 'Personnel Attendance')
                  : tri('حاضري قوانین', 'قوانین حاضری', 'Attendance Rules')
            }
            filename={`attendance-${tab}`}
            headers={
              tab === 'students'
                ? [
                    t.code,
                    t.name,
                    tri('حاضر', 'حاضر', 'Present'),
                    tri('غير حاضر', 'غایب', 'Absent'),
                    tri('ناروغ', 'مریض', 'Sick'),
                    tri('رخصت', 'رخصت', 'Excused'),
                    tri('ناوخته', 'تأخیر', 'Late'),
                    tri('حاضري سلنه', 'فیصدی حاضری', 'Rate %'),
                    tri('محرومیت', 'محرومیت', 'Eligibility'),
                    t.status,
                  ]
                : tab === 'personnel'
                  ? [
                      t.code,
                      t.name,
                      tri('دنده', 'وظیفه', 'Role'),
                      tri('حاضر', 'حاضر', 'Present'),
                      tri('غير حاضر', 'غایب', 'Absent'),
                      tri('ناروغ', 'مریض', 'Sick'),
                      t.status,
                    ]
                  : [tri('قانون', 'قانون', 'Rule'), tri('حد', 'حد', 'Limit')]
            }
            rows={
              tab === 'students'
                ? enrolledStudents.map((st) => {
                    const todayRec = db.studentAttendance.find(
                      (a) =>
                        a.StudentId === st.Id &&
                        a.SchoolYearId === activeYearId &&
                        a.ClassSectionId === currentCsId &&
                        a.Date === selectedDate,
                    );
                    const allRecs = db.studentAttendance.filter(
                      (a) => a.StudentId === st.Id && a.SchoolYearId === activeYearId,
                    );
                    const summary = evaluateStudentAttendance(allRecs, rule);
                    return [
                      st.StudentCode,
                      `${st.FirstName} ${st.FatherName}`,
                      summary.presentDays,
                      summary.absentDays,
                      summary.sickDays,
                      summary.excusedDays,
                      summary.lateDays,
                      `${summary.attendancePercentage}%`,
                      summary.exceedsAbsenceLimit
                        ? tri('محروم', 'محروم', 'Mahroom')
                        : tri('مجاز', 'مجاز', 'Eligible'),
                      todayRec ? getAttendanceStatusLabel(todayRec.Status, lang) : '—',
                    ];
                  })
                : tab === 'personnel'
                  ? db.personnel.map((p) => {
                      const rec = db.personnelAttendance.find(
                        (a) => a.PersonnelId === p.Id && a.Date === selectedDate,
                      );
                      const pRank = personnelOverview?.allRankings.find((x) => x.personnelId === p.Id);
                      return [
                        p.PersonnelCode,
                        `${p.FirstName} ${p.FatherName}`,
                        getPersonnelTypeLabel(p.PersonnelType, lang),
                        pRank?.presentDays || 0,
                        pRank?.absentDays || 0,
                        pRank?.sickDays || 0,
                        rec ? getAttendanceStatusLabel(rec.Status, lang) : '—',
                      ];
                    })
                  : [
                      [tri('له ازموینې د محرومیت حد (ورځې)', 'حد غیبت برای امتحان', 'Exam Absence Limit'), rule.ExamAbsenceLimit],
                      [tri('د ټیټې حاضري خبرداری (٪)', 'هشدار حاضری پایین (%)', 'Low Attendance Threshold'), `${rule.LowAttendancePercentage}%`],
                    ]
            }
          />
        </div>
      </div>

      {/* Compact General Status & Statistical Overview (Students & Personnel) */}
      {(tab === 'students' || tab === 'personnel') && cardStats && (
        <section
          data-testid="attendance-general-overview"
          className="rounded-xl border border-slate-200 bg-white p-4 sm:p-5 space-y-4"
        >
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3">
            <div>
              <h2 className="text-sm font-bold text-slate-900">
                {isDayMode
                  ? tri(
                      `د ورځې حاضري لنډیز (${selectedDate})`,
                      `خلاصه حاضری روز (${selectedDate})`,
                      `Daily Attendance Summary (${selectedDate})`,
                    )
                  : tri(
                      'د حاضري کلنی عمومي حالت او احصايوي معلومات',
                      'حالت عمومی و معلومات احصائیوی حاضری',
                      'Annual Attendance General Status & Statistical Overview',
                    )}
              </h2>
              <p className="text-[11px] text-slate-500 mt-0.5">
                {isDayMode
                  ? tab === 'students'
                    ? tri(
                        `نېټه: ${selectedDate} · اخیستل شوې حاضري: ${cardStats.totalRecords} / ${cardStats.totalEntities} · حاضري فیصدي: ${cardStats.attendanceRate}%`,
                        `تاریخ: ${selectedDate} · ثبت‌شده: ${cardStats.totalRecords} / ${cardStats.totalEntities} · فیصدی حاضری: ${cardStats.attendanceRate}%`,
                        `Date: ${selectedDate} · Marked: ${cardStats.totalRecords} / ${cardStats.totalEntities} · Rate: ${cardStats.attendanceRate}%`,
                      )
                    : tri(
                        `نېټه: ${selectedDate} · اخیستل شوې حاضري: ${cardStats.totalRecords} / ${cardStats.totalEntities} · حاضري فیصدي: ${cardStats.attendanceRate}%`,
                        `تاریخ: ${selectedDate} · ثبت‌شده: ${cardStats.totalRecords} / ${cardStats.totalEntities} · فیصدی حاضری: ${cardStats.attendanceRate}%`,
                        `Date: ${selectedDate} · Marked: ${cardStats.totalRecords} / ${cardStats.totalEntities} · Rate: ${cardStats.attendanceRate}%`,
                      )
                  : tab === 'students'
                    ? tri(
                        `ټول ثبتونه: ${cardStats.totalRecords} · عمومي حاضري: ${cardStats.attendanceRate}% · د محرومیت حد: ${rule.ExamAbsenceLimit} ورځې`,
                        `کل ثبت‌ها: ${cardStats.totalRecords} · حاضری عمومی: ${cardStats.attendanceRate}% · حد محرومیت: ${rule.ExamAbsenceLimit} روز`,
                        `Total Records: ${cardStats.totalRecords} · Overall Rate: ${cardStats.attendanceRate}% · Mahroom Limit: ${rule.ExamAbsenceLimit} days`,
                      )
                    : tri(
                        `ټول ثبتونه: ${cardStats.totalRecords} · عمومي حاضري: ${cardStats.attendanceRate}% · کارکوونکي: ${cardStats.totalEntities}`,
                        `کل ثبت‌ها: ${cardStats.totalRecords} · حاضری عمومی: ${cardStats.attendanceRate}% · پرسونل: ${cardStats.totalEntities}`,
                        `Total Records: ${cardStats.totalRecords} · Overall Rate: ${cardStats.attendanceRate}% · Staff: ${cardStats.totalEntities}`,
                      )}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 p-0.5 text-[11px]">
                <button
                  type="button"
                  data-testid="att-period-day"
                  onClick={() => setOverviewPeriod('day')}
                  className={`rounded-md px-2.5 py-1 font-medium cursor-pointer transition-colors ${
                    overviewPeriod === 'day'
                      ? 'bg-teal-700 text-white'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {tri('ټاکل شوې ورځ', 'روز انتخاب‌شده', 'Selected Day')}
                </button>
                <button
                  type="button"
                  data-testid="att-period-overall"
                  onClick={() => setOverviewPeriod('overall')}
                  className={`rounded-md px-2.5 py-1 font-medium cursor-pointer transition-colors ${
                    overviewPeriod === 'overall'
                      ? 'bg-teal-700 text-white'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {tri('کلنی عمومي', 'عمومی سال', 'Year Total')}
                </button>
              </div>

              {tab === 'students' && !isClassRestricted && (
                <div className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 p-0.5 text-[11px]">
                  <button
                    type="button"
                    onClick={() => setOverviewScope('ALL')}
                    className={`rounded-md px-2.5 py-1 font-medium cursor-pointer transition-colors ${
                      effectiveOverviewScope === 'ALL'
                        ? 'bg-teal-700 text-white'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {tri('ټول ښوونځی', 'تمام مکتب', 'All School')}
                  </button>
                  <button
                    type="button"
                    onClick={() => setOverviewScope('CLASS')}
                    className={`rounded-md px-2.5 py-1 font-medium cursor-pointer transition-colors ${
                      effectiveOverviewScope === 'CLASS'
                        ? 'bg-teal-700 text-white'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {tri('ټاکل شوی ټولګی', 'صنف انتخاب‌شده', 'Selected Class')}
                  </button>
                </div>
              )}
            </div>
          </div>

          {/* 5-Status Segmented Bar */}
          {cardStats.totalRecords > 0 && (
            <div className="space-y-1.5">
              <div className="h-2.5 w-full rounded-md bg-slate-100 overflow-hidden flex">
                {cardStats.present > 0 && (
                  <div
                    className="bg-emerald-600 h-full"
                    style={{ width: `${(cardStats.present / totalSafe) * 100}%` }}
                    title={getAttendanceStatusLabel('Present', lang)}
                  />
                )}
                {cardStats.late > 0 && (
                  <div
                    className="bg-amber-500 h-full"
                    style={{ width: `${(cardStats.late / totalSafe) * 100}%` }}
                    title={getAttendanceStatusLabel('Late', lang)}
                  />
                )}
                {cardStats.excused > 0 && (
                  <div
                    className="bg-sky-500 h-full"
                    style={{ width: `${(cardStats.excused / totalSafe) * 100}%` }}
                    title={getAttendanceStatusLabel('Excused', lang)}
                  />
                )}
                {cardStats.sick > 0 && (
                  <div
                    className="bg-indigo-500 h-full"
                    style={{ width: `${(cardStats.sick / totalSafe) * 100}%` }}
                    title={getAttendanceStatusLabel('Sick', lang)}
                  />
                )}
                {cardStats.absent > 0 && (
                  <div
                    className="bg-rose-600 h-full"
                    style={{ width: `${(cardStats.absent / totalSafe) * 100}%` }}
                    title={getAttendanceStatusLabel('Absent', lang)}
                  />
                )}
              </div>
            </div>
          )}

          {/* 7 Compact Stat Cards */}
          <div className="grid grid-cols-2 sm:grid-cols-4 xl:grid-cols-7 gap-2.5">
            <div className="rounded-lg border border-emerald-200/80 bg-emerald-50/60 px-3 py-2.5">
              <div className="text-[11px] font-medium text-emerald-800">
                {getAttendanceStatusLabel('Present', lang)}
              </div>
              <div className="mt-1 flex items-baseline justify-between">
                <span data-testid="att-stat-present" className="text-lg font-bold text-emerald-950 font-mono-num tabular-nums">
                  {cardStats.present}
                </span>
                <span className="text-[11px] text-emerald-700 font-mono-num">
                  {cardStats.totalRecords > 0
                    ? `${Math.round((cardStats.present / cardStats.totalRecords) * 100)}%`
                    : '0%'}
                </span>
              </div>
            </div>

            <div className="rounded-lg border border-rose-200/80 bg-rose-50/60 px-3 py-2.5">
              <div className="text-[11px] font-medium text-rose-800">
                {getAttendanceStatusLabel('Absent', lang)}
              </div>
              <div className="mt-1 flex items-baseline justify-between">
                <span data-testid="att-stat-absent" className="text-lg font-bold text-rose-950 font-mono-num tabular-nums">
                  {cardStats.absent}
                </span>
                <span className="text-[11px] text-rose-700 font-mono-num">
                  {cardStats.totalRecords > 0
                    ? `${Math.round((cardStats.absent / cardStats.totalRecords) * 100)}%`
                    : '0%'}
                </span>
              </div>
            </div>

            <div className="rounded-lg border border-indigo-200/80 bg-indigo-50/60 px-3 py-2.5">
              <div className="text-[11px] font-medium text-indigo-800">
                {getAttendanceStatusLabel('Sick', lang)}
              </div>
              <div className="mt-1 flex items-baseline justify-between">
                <span data-testid="att-stat-sick" className="text-lg font-bold text-indigo-950 font-mono-num tabular-nums">
                  {cardStats.sick}
                </span>
                <span className="text-[11px] text-indigo-700 font-mono-num">
                  {cardStats.totalRecords > 0
                    ? `${Math.round((cardStats.sick / cardStats.totalRecords) * 100)}%`
                    : '0%'}
                </span>
              </div>
            </div>

            <div className="rounded-lg border border-sky-200/80 bg-sky-50/60 px-3 py-2.5">
              <div className="text-[11px] font-medium text-sky-800">
                {getAttendanceStatusLabel('Excused', lang)}
              </div>
              <div className="mt-1 flex items-baseline justify-between">
                <span data-testid="att-stat-excused" className="text-lg font-bold text-sky-950 font-mono-num tabular-nums">
                  {cardStats.excused}
                </span>
                <span className="text-[11px] text-sky-700 font-mono-num">
                  {cardStats.totalRecords > 0
                    ? `${Math.round((cardStats.excused / cardStats.totalRecords) * 100)}%`
                    : '0%'}
                </span>
              </div>
            </div>

            <div className="rounded-lg border border-amber-200/80 bg-amber-50/60 px-3 py-2.5">
              <div className="text-[11px] font-medium text-amber-800">
                {getAttendanceStatusLabel('Late', lang)}
              </div>
              <div className="mt-1 flex items-baseline justify-between">
                <span data-testid="att-stat-late" className="text-lg font-bold text-amber-950 font-mono-num tabular-nums">
                  {cardStats.late}
                </span>
                <span className="text-[11px] text-amber-700 font-mono-num">
                  {cardStats.totalRecords > 0
                    ? `${Math.round((cardStats.late / cardStats.totalRecords) * 100)}%`
                    : '0%'}
                </span>
              </div>
            </div>

            <div className="rounded-lg border border-slate-200 bg-slate-50/80 px-3 py-2.5">
              <div className="text-[11px] font-medium text-slate-700">
                {isDayMode
                  ? tri('ثبت شوي کسان', 'ثبت‌شده امروز', 'Marked Today')
                  : tri('غير حاضر کسان', 'افراد غایب', 'Absent People')}
              </div>
              <div className="mt-1 flex items-baseline justify-between">
                <span data-testid="att-stat-marked" className="text-lg font-bold text-slate-900 font-mono-num tabular-nums">
                  {isDayMode ? cardStats.totalRecords : cardStats.absentPeopleCount}
                </span>
                <span className="text-[11px] text-slate-500 font-mono-num">
                  / {cardStats.totalEntities}
                </span>
              </div>
            </div>

            <div
              className={`rounded-lg border px-3 py-2.5 ${
                tab === 'students' && cardStats.mahroomCount > 0
                  ? 'border-rose-300 bg-rose-100/70'
                  : 'border-slate-200 bg-slate-50/80'
              }`}
            >
              <div
                className={`text-[11px] font-semibold ${
                  tab === 'students' && cardStats.mahroomCount > 0
                    ? 'text-rose-900'
                    : 'text-slate-700'
                }`}
              >
                {tab === 'students'
                  ? tri('محروم کسان', 'افراد محروم', 'Mahroom Barred')
                  : tri('ټوله حاضري', 'فیصدی حاضری', 'Attendance Rate')}
              </div>
              <div className="mt-1 flex items-baseline justify-between">
                <span
                  data-testid="att-stat-mahroom"
                  className={`text-lg font-bold font-mono-num tabular-nums ${
                    tab === 'students' && cardStats.mahroomCount > 0
                      ? 'text-rose-950'
                      : 'text-slate-900'
                  }`}
                >
                  {tab === 'students' ? cardStats.mahroomCount : `${cardStats.attendanceRate}%`}
                </span>
                <span className="text-[11px] text-slate-600 font-mono-num">
                  {tab === 'students'
                    ? `${tri('ټیټه حاضري', 'حاضری پایین', 'Low')}: ${cardStats.lowAttendanceCount}`
                    : `${cardStats.totalRecords}`}
                </span>
              </div>
            </div>
          </div>

          {/* 3-Column Leaderboards: Daily lists when in 'day' mode, Annual rankings when in 'overall' mode */}
          {isDayMode ? (
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 pt-1">
              {/* Day Panel 1: Absent Today */}
              <div
                data-testid="panel-absent-mahroom"
                className="rounded-lg border border-slate-200 bg-slate-50/50 p-3.5 space-y-2.5"
              >
                <div className="flex items-center justify-between border-b border-slate-200/80 pb-2">
                  <div className="flex items-center gap-1.5 text-xs font-bold text-slate-900">
                    <Ban className="w-4 h-4 text-rose-600 shrink-0" />
                    <span>
                      {tab === 'students'
                        ? tri('د دې ورځې غیرحاضر شاګردان', 'شاگردان غایب امروز', 'Absent Students (Selected Day)')
                        : tri('د دې ورځې غیرحاضر کارکوونکي', 'پرسونل غایب امروز', 'Absent Personnel (Selected Day)')}
                    </span>
                  </div>
                  <span className="font-mono-num text-[11px] font-semibold text-rose-700">
                    {tab === 'students' ? dayStudentAbsent.length : dayPersonnelAbsent.length}
                  </span>
                </div>

                {tab === 'students' ? (
                  dayStudentAbsent.length === 0 ? (
                    <p className="text-xs text-slate-500 py-3 text-center">
                      {tri('په دې ورځ غیرحاضر نشته.', 'در این روز غیرحاضری ثبت نشده است.', 'No absences marked for this day.')}
                    </p>
                  ) : (
                    <div className="space-y-1.5 max-h-56 overflow-y-auto">
                      {dayStudentAbsent.map((rec) => {
                        const st = existingStudentMap.get(rec.StudentId);
                        return (
                          <div
                            key={rec.Id}
                            className="flex items-center justify-between gap-2 rounded-lg border border-rose-200 bg-white px-2.5 py-2 text-xs"
                          >
                            <div className="min-w-0">
                              <div className="font-semibold text-slate-900 truncate">
                                {st ? `${st.FirstName} ${st.FatherName}` : rec.StudentId}
                              </div>
                              <div className="text-[11px] text-slate-500 truncate">
                                {getCsName(rec.ClassSectionId)} · <span className="font-mono-num">{st?.StudentCode}</span>
                              </div>
                            </div>
                            <span className="rounded bg-rose-100 px-2 py-0.5 text-[10px] font-semibold text-rose-800 shrink-0">
                              {getAttendanceStatusLabel('Absent', lang)}
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  )
                ) : dayPersonnelAbsent.length === 0 ? (
                  <p className="text-xs text-slate-500 py-3 text-center">
                    {tri('په دې ورځ غیرحاضر نشته.', 'در این روز غیرحاضری ثبت نشده است.', 'No absences marked for this day.')}
                  </p>
                ) : (
                  <div className="space-y-1.5 max-h-56 overflow-y-auto">
                    {dayPersonnelAbsent.map((rec) => {
                      const p = existingPersonnelMap.get(rec.PersonnelId);
                      return (
                        <div
                          key={rec.Id}
                          className="flex items-center justify-between gap-2 rounded-lg border border-rose-200 bg-white px-2.5 py-2 text-xs"
                        >
                          <div className="min-w-0">
                            <div className="font-semibold text-slate-900 truncate">
                              {p ? `${p.FirstName} ${p.FatherName}` : rec.PersonnelId}
                            </div>
                            <div className="text-[11px] text-slate-500 truncate">
                              {p ? getPersonnelTypeLabel(p.PersonnelType, lang) : ''}
                            </div>
                          </div>
                          <span className="rounded bg-rose-100 px-2 py-0.5 text-[10px] font-semibold text-rose-800 shrink-0">
                            {getAttendanceStatusLabel('Absent', lang)}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Day Panel 2: Sick / Excused / Late Today */}
              <div
                data-testid="panel-top-absent"
                className="rounded-lg border border-slate-200 bg-slate-50/50 p-3.5 space-y-2.5"
              >
                <div className="flex items-center justify-between border-b border-slate-200/80 pb-2">
                  <div className="flex items-center gap-1.5 text-xs font-bold text-slate-900">
                    <UserX className="w-4 h-4 text-amber-700 shrink-0" />
                    <span>
                      {tri('ناروغ، رخصت او ناوخته (دا ورځ)', 'مریض، رخصت و تأخیر (امروز)', 'Sick, Excused & Late (Day)')}
                    </span>
                  </div>
                  <span className="font-mono-num text-[11px] font-semibold text-amber-800">
                    {tab === 'students' ? dayStudentExcuseOrLate.length : dayPersonnelExcuseOrLate.length}
                  </span>
                </div>

                {tab === 'students' ? (
                  dayStudentExcuseOrLate.length === 0 ? (
                    <p className="text-xs text-slate-500 py-3 text-center">
                      {tri('په دې ورځ ناروغ یا رخصت نشته.', 'در این روز مریض یا رخصت ثبت نشده است.', 'None marked for this day.')}
                    </p>
                  ) : (
                    <div className="space-y-1.5 max-h-56 overflow-y-auto">
                      {dayStudentExcuseOrLate.map((rec) => {
                        const st = existingStudentMap.get(rec.StudentId);
                        return (
                          <div
                            key={rec.Id}
                            className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-xs"
                          >
                            <div className="min-w-0">
                              <div className="font-semibold text-slate-900 truncate">
                                {st ? `${st.FirstName} ${st.FatherName}` : rec.StudentId}
                              </div>
                              <div className="text-[11px] text-slate-500 truncate">
                                {getCsName(rec.ClassSectionId)}
                              </div>
                            </div>
                            <span className="rounded bg-amber-100 px-2 py-0.5 text-[10px] font-semibold text-amber-800 shrink-0">
                              {getAttendanceStatusLabel(rec.Status, lang)}
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  )
                ) : dayPersonnelExcuseOrLate.length === 0 ? (
                  <p className="text-xs text-slate-500 py-3 text-center">
                    {tri('په دې ورځ ناروغ یا رخصت نشته.', 'در این روز مریض یا رخصت ثبت نشده است.', 'None marked for this day.')}
                  </p>
                ) : (
                  <div className="space-y-1.5 max-h-56 overflow-y-auto">
                    {dayPersonnelExcuseOrLate.map((rec) => {
                      const p = existingPersonnelMap.get(rec.PersonnelId);
                      return (
                        <div
                          key={rec.Id}
                          className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-xs"
                        >
                          <div className="min-w-0">
                            <div className="font-semibold text-slate-900 truncate">
                              {p ? `${p.FirstName} ${p.FatherName}` : rec.PersonnelId}
                            </div>
                          </div>
                          <span className="rounded bg-amber-100 px-2 py-0.5 text-[10px] font-semibold text-amber-800 shrink-0">
                            {getAttendanceStatusLabel(rec.Status, lang)}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Day Panel 3: Present Today */}
              <div
                data-testid="panel-top-present"
                className="rounded-lg border border-slate-200 bg-slate-50/50 p-3.5 space-y-2.5"
              >
                <div className="flex items-center justify-between border-b border-slate-200/80 pb-2">
                  <div className="flex items-center gap-1.5 text-xs font-bold text-slate-900">
                    <Award className="w-4 h-4 text-emerald-700 shrink-0" />
                    <span>
                      {tri('د دې ورځې حاضر کسان', 'حاضرین این روز', 'Present (Selected Day)')}
                    </span>
                  </div>
                  <span className="font-mono-num text-[11px] font-semibold text-emerald-700">
                    {tab === 'students' ? dayStudentPresent.length : dayPersonnelPresent.length}
                  </span>
                </div>

                {tab === 'students' ? (
                  dayStudentPresent.length === 0 ? (
                    <p className="text-xs text-slate-500 py-3 text-center">
                      {tri('په دې ورځ لا حاضري نده ثبت شوې.', 'برای این روز هنوز حاضری ثبت نشده است.', 'No attendance marked yet for this date.')}
                    </p>
                  ) : (
                    <div className="space-y-1.5 max-h-56 overflow-y-auto">
                      {dayStudentPresent.slice(0, 12).map((rec) => {
                        const st = existingStudentMap.get(rec.StudentId);
                        return (
                          <div
                            key={rec.Id}
                            className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-xs"
                          >
                            <div className="min-w-0">
                              <div className="font-semibold text-slate-900 truncate">
                                {st ? `${st.FirstName} ${st.FatherName}` : rec.StudentId}
                              </div>
                              <div className="text-[11px] text-slate-500 truncate">
                                {getCsName(rec.ClassSectionId)}
                              </div>
                            </div>
                            <span className="rounded bg-emerald-100 px-2 py-0.5 text-[10px] font-semibold text-emerald-800 shrink-0">
                              {getAttendanceStatusLabel('Present', lang)}
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  )
                ) : dayPersonnelPresent.length === 0 ? (
                  <p className="text-xs text-slate-500 py-3 text-center">
                    {tri('په دې ورځ لا حاضري نده ثبت شوې.', 'برای این روز هنوز حاضری ثبت نشده است.', 'No attendance marked yet for this date.')}
                  </p>
                ) : (
                  <div className="space-y-1.5 max-h-56 overflow-y-auto">
                    {dayPersonnelPresent.slice(0, 12).map((rec) => {
                      const p = existingPersonnelMap.get(rec.PersonnelId);
                      return (
                        <div
                          key={rec.Id}
                          className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-xs"
                        >
                          <div className="min-w-0">
                            <div className="font-semibold text-slate-900 truncate">
                              {p ? `${p.FirstName} ${p.FatherName}` : rec.PersonnelId}
                            </div>
                          </div>
                          <span className="rounded bg-emerald-100 px-2 py-0.5 text-[10px] font-semibold text-emerald-800 shrink-0">
                            {getAttendanceStatusLabel('Present', lang)}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          ) : (
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 pt-1">
            {/* Panel 1: Absent & Mahroom */}
            <div
              data-testid="panel-absent-mahroom"
              className="rounded-lg border border-slate-200 bg-slate-50/50 p-3.5 space-y-2.5"
            >
              <div className="flex items-center justify-between border-b border-slate-200/80 pb-2">
                <div className="flex items-center gap-1.5 text-xs font-bold text-slate-900">
                  <Ban className="w-4 h-4 text-rose-600 shrink-0" />
                  <span>
                    {tab === 'students'
                      ? tri('غير حاضر او محروم کسان', 'افراد غایب و محروم', 'Absent & Mahroom')
                      : tri('غير حاضر کارکوونکي', 'پرسونل غایب', 'Absent Personnel')}
                  </span>
                </div>
                {tab === 'students' && (
                  <span className="rounded-md border border-rose-200 bg-rose-100 px-2 py-0.5 text-[11px] font-semibold text-rose-800 font-mono-num">
                    {tri('محروم', 'محروم', 'Mahroom')}: {cardStats.mahroomCount}
                  </span>
                )}
              </div>

              {tab === 'students' && studentOverview ? (
                studentOverview.absentOrMahroomStudents.length === 0 ? (
                  <p className="text-xs text-slate-500 py-3 text-center">
                    {tri('هیڅ غير حاضر یا محروم شاګرد نشته.', 'هیچ شاگرد غایب یا محروم نیست.', 'No absent or barred students.')}
                  </p>
                ) : (
                  <div className="space-y-1.5 max-h-56 overflow-y-auto">
                    {studentOverview.absentOrMahroomStudents.map((item) => (
                      <div
                        key={item.studentId}
                        className={`flex items-center justify-between gap-2 rounded-lg border px-2.5 py-2 text-xs ${
                          item.isMahroom
                            ? 'border-rose-300 bg-rose-50'
                            : 'border-slate-200 bg-white'
                        }`}
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span className="font-semibold text-slate-900 truncate">{item.fullName}</span>
                            {item.isMahroom && (
                              <span className="rounded bg-rose-600 px-1.5 py-0.5 text-[10px] font-bold text-white">
                                {tri('محروم', 'محروم', 'Mahroom')}
                              </span>
                            )}
                            {!item.isMahroom && item.belowLowThreshold && (
                              <span className="rounded bg-amber-100 border border-amber-200 px-1.5 py-0.5 text-[10px] font-semibold text-amber-800">
                                {tri('اخطار', 'هشدار', 'Low %')}
                              </span>
                            )}
                          </div>
                          <div className="text-[11px] text-slate-500 truncate">
                            {item.className} · <span className="font-mono-num">{item.studentCode}</span>
                          </div>
                        </div>
                        <div className="text-end shrink-0">
                          <div className="font-bold text-rose-700 font-mono-num tabular-nums">
                            {item.absentDays} {tri('غير حاضر', 'غایب', 'abs')}
                          </div>
                          <div className="text-[10px] text-slate-500 font-mono-num tabular-nums">
                            {item.attendancePercentage}%
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                )
              ) : personnelOverview ? (
                personnelOverview.absentPersonnel.length === 0 ? (
                  <p className="text-xs text-slate-500 py-3 text-center">
                    {tri('هیڅ غير حاضر کارکوونکی نشته.', 'هیچ پرسونل غایب نیست.', 'No absent personnel.')}
                  </p>
                ) : (
                  <div className="space-y-1.5 max-h-56 overflow-y-auto">
                    {personnelOverview.absentPersonnel.map((item) => (
                      <div
                        key={item.personnelId}
                        className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-xs"
                      >
                        <div className="min-w-0">
                          <div className="font-semibold text-slate-900 truncate">{item.fullName}</div>
                          <div className="text-[11px] text-slate-500 truncate">
                            {getPersonnelTypeLabel(item.personnelType, lang)} ·{' '}
                            <span className="font-mono-num">{item.personnelCode}</span>
                          </div>
                        </div>
                        <div className="text-end shrink-0">
                          <div className="font-bold text-rose-700 font-mono-num tabular-nums">
                            {item.absentDays} {tri('غير حاضر', 'غایب', 'abs')}
                          </div>
                          <div className="text-[10px] text-slate-500 font-mono-num tabular-nums">
                            {item.attendancePercentage}%
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                )
              ) : null}
            </div>

            {/* Panel 2: Top 5 Most Absent */}
            <div
              data-testid="panel-top-absent"
              className="rounded-lg border border-slate-200 bg-slate-50/50 p-3.5 space-y-2.5"
            >
              <div className="flex items-center justify-between border-b border-slate-200/80 pb-2">
                <div className="flex items-center gap-1.5 text-xs font-bold text-slate-900">
                  <UserX className="w-4 h-4 text-amber-700 shrink-0" />
                  <span>
                    {tri(
                      '۵ کسان چې ډیره غير حاضري لري',
                      '۵ نفر با بیشترین غیرحاضری',
                      'Top 5 Most Absent',
                    )}
                  </span>
                </div>
                <span className="text-[11px] text-slate-500 font-mono-num">
                  {tri(
                    `${activeOverview?.topMostAbsent.length || 0} / ۵`,
                    `${activeOverview?.topMostAbsent.length || 0} / ۵`,
                    `Top ${activeOverview?.topMostAbsent.length || 0}`,
                  )}
                </span>
              </div>

              {tab === 'students' && studentOverview ? (
                studentOverview.topMostAbsent.length === 0 ? (
                  <p className="text-xs text-slate-500 py-3 text-center">
                    {tri('غير حاضري نده ثبت شوې.', 'غیرحاضری ثبت نشده است.', 'No absences recorded.')}
                  </p>
                ) : (
                  <div className="space-y-1.5">
                    {studentOverview.topMostAbsent.map((item, idx) => (
                      <div
                        key={item.studentId}
                        className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-xs"
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <span className="inline-flex items-center justify-center w-5 h-5 rounded bg-rose-100 text-rose-800 text-[11px] font-bold font-mono-num shrink-0">
                            {idx + 1}
                          </span>
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5">
                              <span className="font-semibold text-slate-900 truncate">{item.fullName}</span>
                              {item.isMahroom && (
                                <span className="rounded bg-rose-600 px-1.5 py-0.5 text-[10px] font-bold text-white shrink-0">
                                  {tri('محروم', 'محروم', 'Mahroom')}
                                </span>
                              )}
                            </div>
                            <div className="text-[11px] text-slate-500 truncate">
                              {item.className}
                              {item.sickDays > 0
                                ? ` · ${item.sickDays} ${getAttendanceStatusLabel('Sick', lang)}`
                                : ''}
                            </div>
                          </div>
                        </div>
                        <div className="text-end shrink-0">
                          <div className="font-bold text-rose-700 font-mono-num tabular-nums">
                            {item.absentDays} {tri('ورځې', 'روز', 'd')}
                          </div>
                          <div className="text-[10px] text-slate-500 font-mono-num tabular-nums">
                            {item.attendancePercentage}%
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                )
              ) : personnelOverview ? (
                personnelOverview.topMostAbsent.length === 0 ? (
                  <p className="text-xs text-slate-500 py-3 text-center">
                    {tri('غير حاضري نده ثبت شوې.', 'غیرحاضری ثبت نشده است.', 'No absences recorded.')}
                  </p>
                ) : (
                  <div className="space-y-1.5">
                    {personnelOverview.topMostAbsent.map((item, idx) => (
                      <div
                        key={item.personnelId}
                        className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-xs"
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <span className="inline-flex items-center justify-center w-5 h-5 rounded bg-rose-100 text-rose-800 text-[11px] font-bold font-mono-num shrink-0">
                            {idx + 1}
                          </span>
                          <div className="min-w-0">
                            <div className="font-semibold text-slate-900 truncate">{item.fullName}</div>
                            <div className="text-[11px] text-slate-500 truncate">
                              {getPersonnelTypeLabel(item.personnelType, lang)}
                            </div>
                          </div>
                        </div>
                        <div className="text-end shrink-0">
                          <div className="font-bold text-rose-700 font-mono-num tabular-nums">
                            {item.absentDays} {tri('ورځې', 'روز', 'd')}
                          </div>
                          <div className="text-[10px] text-slate-500 font-mono-num tabular-nums">
                            {item.attendancePercentage}%
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                )
              ) : null}
            </div>

            {/* Panel 3: Top 5 Most Present */}
            <div
              data-testid="panel-top-present"
              className="rounded-lg border border-slate-200 bg-slate-50/50 p-3.5 space-y-2.5"
            >
              <div className="flex items-center justify-between border-b border-slate-200/80 pb-2">
                <div className="flex items-center gap-1.5 text-xs font-bold text-slate-900">
                  <Award className="w-4 h-4 text-emerald-700 shrink-0" />
                  <span>
                    {tri(
                      '۵ کسان چې ډیره حاضري لري',
                      '۵ نفر با بیشترین حاضری',
                      'Top 5 Most Present',
                    )}
                  </span>
                </div>
                <span className="text-[11px] text-slate-500 font-mono-num">
                  {tri(
                    `${activeOverview?.topMostPresent.length || 0} / ۵`,
                    `${activeOverview?.topMostPresent.length || 0} / ۵`,
                    `Top ${activeOverview?.topMostPresent.length || 0}`,
                  )}
                </span>
              </div>

              {tab === 'students' && studentOverview ? (
                studentOverview.topMostPresent.length === 0 ? (
                  <p className="text-xs text-slate-500 py-3 text-center">
                    {tri('حاضري نده ثبت شوې.', 'حاضری ثبت نشده است.', 'No attendance recorded.')}
                  </p>
                ) : (
                  <div className="space-y-1.5">
                    {studentOverview.topMostPresent.map((item, idx) => (
                      <div
                        key={item.studentId}
                        className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-xs"
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <span className="inline-flex items-center justify-center w-5 h-5 rounded bg-emerald-100 text-emerald-800 text-[11px] font-bold font-mono-num shrink-0">
                            {idx + 1}
                          </span>
                          <div className="min-w-0">
                            <div className="font-semibold text-slate-900 truncate">{item.fullName}</div>
                            <div className="text-[11px] text-slate-500 truncate">{item.className}</div>
                          </div>
                        </div>
                        <div className="text-end shrink-0">
                          <div className="font-bold text-emerald-700 font-mono-num tabular-nums">
                            {item.presentDays} {tri('ورځې', 'روز', 'd')}
                          </div>
                          <div className="text-[10px] text-slate-500 font-mono-num tabular-nums">
                            {item.attendancePercentage}%
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                )
              ) : personnelOverview ? (
                personnelOverview.topMostPresent.length === 0 ? (
                  <p className="text-xs text-slate-500 py-3 text-center">
                    {tri('حاضري نده ثبت شوې.', 'حاضری ثبت نشده است.', 'No attendance recorded.')}
                  </p>
                ) : (
                  <div className="space-y-1.5">
                    {personnelOverview.topMostPresent.map((item, idx) => (
                      <div
                        key={item.personnelId}
                        className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-xs"
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <span className="inline-flex items-center justify-center w-5 h-5 rounded bg-emerald-100 text-emerald-800 text-[11px] font-bold font-mono-num shrink-0">
                            {idx + 1}
                          </span>
                          <div className="min-w-0">
                            <div className="font-semibold text-slate-900 truncate">{item.fullName}</div>
                            <div className="text-[11px] text-slate-500 truncate">
                              {getPersonnelTypeLabel(item.personnelType, lang)}
                            </div>
                          </div>
                        </div>
                        <div className="text-end shrink-0">
                          <div className="font-bold text-emerald-700 font-mono-num tabular-nums">
                            {item.presentDays} {tri('ورځې', 'روز', 'd')}
                          </div>
                          <div className="text-[10px] text-slate-500 font-mono-num tabular-nums">
                            {item.attendancePercentage}%
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                )
              ) : null}
            </div>
          </div>
          )}
        </section>
      )}

      {/* Daily Attendance Taking Table (Students) */}
      {tab === 'students' && (
        <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-slate-50/70 px-4 py-3 text-xs">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 font-semibold text-slate-800">
                <UserCheck className="w-4 h-4 text-teal-700" />
                {getCsName(currentCsId)}
              </span>
              <span className="text-slate-300">|</span>
              <span className="font-mono-num text-slate-600" dir="ltr">
                {selectedDate}
              </span>
              {studentOverview && (
                <span className="text-[11px] text-slate-500">
                  ({tri('ثبت شوي', 'ثبت‌شده', 'Marked')}: {studentOverview.dayStats.marked} ·{' '}
                  {getAttendanceStatusLabel('Present', lang)}: {studentOverview.dayStats.present} ·{' '}
                  {getAttendanceStatusLabel('Absent', lang)}: {studentOverview.dayStats.absent} ·{' '}
                  {getAttendanceStatusLabel('Sick', lang)}: {studentOverview.dayStats.sick})
                </span>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-2 no-print">
              {batchSaveStatus && (
                <span
                  data-testid="attendance-batch-status"
                  className="text-[11px] font-medium text-teal-800 bg-teal-50 border border-teal-200 rounded-md px-2 py-1"
                >
                  {batchSaveStatus}
                </span>
              )}
              <button
                type="button"
                data-testid="attendance-save-batch-btn"
                disabled={savingBatch}
                onClick={() => void handleFlushDailyBatch()}
                className="inline-flex items-center gap-1.5 rounded-lg border border-teal-200 bg-teal-50 px-3 py-1.5 text-[11px] font-semibold text-teal-800 hover:bg-teal-100 cursor-pointer transition-colors disabled:opacity-50"
              >
                <Save className="w-3.5 h-3.5" />
                <span>
                  {tri('د ورځې ثبت (۱ سند)', 'ذخیره روز (۱ سند)', 'Save Day Batch')}
                  {pendingBatchCount > 0 ? ` (${pendingBatchCount})` : ''}
                </span>
              </button>
              <button
                type="button"
                onClick={markAllStudentsPresent}
                className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-[11px] font-semibold text-emerald-800 hover:bg-emerald-100 cursor-pointer transition-colors"
              >
                <CheckCheck className="w-3.5 h-3.5" />
                <span>{tri('ټول حاضر کړئ', 'همه را حاضر کنید', 'Mark All Present')}</span>
              </button>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-start text-xs">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                <tr>
                  <th className="px-4 py-3 text-start font-semibold">{t.code}</th>
                  <th className="px-4 py-3 text-start font-semibold">{t.name}</th>
                  <th className="px-4 py-3 text-start font-semibold">
                    {tri('سلنه / کوایف', 'فیصدی / کوایف', 'Rate / Summary')}
                  </th>
                  <th className="px-4 py-3 text-end font-semibold">{t.status}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {enrolledStudents.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="px-4 py-8 text-center text-slate-400">
                      {t.noRecords}
                    </td>
                  </tr>
                ) : (
                  enrolledStudents.map((st) => {
                    const todayRec = db.studentAttendance.find(
                      (a) =>
                        a.StudentId === st.Id &&
                        a.SchoolYearId === activeYearId &&
                        a.ClassSectionId === currentCsId &&
                        a.Date === selectedDate,
                    );
                    const allRecs = db.studentAttendance.filter(
                      (a) => a.StudentId === st.Id && a.SchoolYearId === activeYearId,
                    );
                    const summary = evaluateStudentAttendance(allRecs, rule);

                    return (
                      <tr key={st.Id} className="hover:bg-slate-50/70">
                        <td className="px-4 py-3 font-mono-num text-slate-600">{st.StudentCode}</td>
                        <td className="px-4 py-3">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="font-medium text-slate-900">
                              {st.FirstName} {st.FatherName}
                            </span>
                            {summary.exceedsAbsenceLimit && (
                              <span className="rounded bg-rose-100 border border-rose-200 px-1.5 py-0.5 text-[10px] font-bold text-rose-800">
                                {tri('محروم', 'محروم', 'Mahroom')}
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="px-4 py-3 font-mono-num">
                          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px]">
                            <span className="font-semibold text-slate-800">
                              {summary.attendancePercentage}%
                            </span>
                            <span className="text-slate-300">·</span>
                            <span className="text-emerald-700">
                              {summary.presentDays} {getAttendanceStatusLabel('Present', lang)}
                            </span>
                            <span
                              className={
                                summary.exceedsAbsenceLimit
                                  ? 'text-rose-700 font-bold'
                                  : 'text-rose-600'
                              }
                            >
                              {summary.absentDays} {getAttendanceStatusLabel('Absent', lang)}
                            </span>
                            {summary.sickDays > 0 && (
                              <span className="text-indigo-700">
                                {summary.sickDays} {getAttendanceStatusLabel('Sick', lang)}
                              </span>
                            )}
                            {summary.excusedDays > 0 && (
                              <span className="text-sky-700">
                                {summary.excusedDays} {getAttendanceStatusLabel('Excused', lang)}
                              </span>
                            )}
                            {summary.lateDays > 0 && (
                              <span className="text-amber-700">
                                {summary.lateDays} {getAttendanceStatusLabel('Late', lang)}
                              </span>
                            )}
                            {summary.belowLowAttendanceThreshold && (
                              <AlertTriangle className="w-3.5 h-3.5 inline text-amber-600" />
                            )}
                          </div>
                        </td>
                        <td className="px-4 py-3 text-end">
                          <div className="inline-flex flex-wrap items-center justify-end gap-1 rounded-lg border border-slate-200 bg-slate-50 p-0.5">
                            {statuses.map((stOpt) => (
                              <button
                                key={stOpt.value}
                                type="button"
                                onClick={() => setStudentAttendance(st.Id, stOpt.value)}
                                className={`rounded-md px-2.5 py-1 text-[11px] font-medium cursor-pointer transition-colors ${
                                  todayRec?.Status === stOpt.value
                                    ? stOpt.activeClass
                                    : 'text-slate-600 hover:bg-white hover:text-slate-900'
                                }`}
                              >
                                {stOpt.label}
                              </button>
                            ))}
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Daily Attendance Taking Table (Personnel) */}
      {tab === 'personnel' && (
        <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-slate-50/70 px-4 py-3 text-xs">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 font-semibold text-slate-800">
                <UserCheck className="w-4 h-4 text-teal-700" />
                {tri('د کارکوونکو ورځنۍ حاضري', 'حاضری روزانه پرسونل', 'Daily Personnel Attendance')}
              </span>
              <span className="text-slate-300">|</span>
              <span className="font-mono-num text-slate-600" dir="ltr">
                {selectedDate}
              </span>
              {personnelOverview && (
                <span className="text-[11px] text-slate-500">
                  ({tri('ثبت شوي', 'ثبت‌شده', 'Marked')}: {personnelOverview.dayStats.marked} ·{' '}
                  {getAttendanceStatusLabel('Present', lang)}: {personnelOverview.dayStats.present} ·{' '}
                  {getAttendanceStatusLabel('Absent', lang)}: {personnelOverview.dayStats.absent} ·{' '}
                  {getAttendanceStatusLabel('Sick', lang)}: {personnelOverview.dayStats.sick})
                </span>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-2 no-print">
              <button
                type="button"
                data-testid="attendance-personnel-save-batch-btn"
                disabled={savingBatch}
                onClick={() => void handleFlushDailyBatch()}
                className="inline-flex items-center gap-1.5 rounded-lg border border-teal-200 bg-teal-50 px-3 py-1.5 text-[11px] font-semibold text-teal-800 hover:bg-teal-100 cursor-pointer transition-colors disabled:opacity-50"
              >
                <Save className="w-3.5 h-3.5" />
                <span>
                  {tri('د ورځې ثبت (۱ سند)', 'ذخیره روز (۱ سند)', 'Save Day Batch')}
                  {pendingBatchCount > 0 ? ` (${pendingBatchCount})` : ''}
                </span>
              </button>
              <button
                type="button"
                onClick={markAllPersonnelPresent}
                className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-[11px] font-semibold text-emerald-800 hover:bg-emerald-100 cursor-pointer transition-colors"
              >
                <CheckCheck className="w-3.5 h-3.5" />
                <span>{tri('ټول حاضر کړئ', 'همه را حاضر کنید', 'Mark All Present')}</span>
              </button>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-start text-xs">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                <tr>
                  <th className="px-4 py-3 text-start font-semibold">{t.code}</th>
                  <th className="px-4 py-3 text-start font-semibold">{t.name}</th>
                  <th className="px-4 py-3 text-start font-semibold">{tri('دنده', 'وظیفه', 'Role')}</th>
                  <th className="px-4 py-3 text-start font-semibold">
                    {tri('سلنه / کوایف', 'فیصدی / کوایف', 'Rate / Summary')}
                  </th>
                  <th className="px-4 py-3 text-end font-semibold">{t.status}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {db.personnel.map((p) => {
                  const rec = db.personnelAttendance.find(
                    (a) => a.PersonnelId === p.Id && a.Date === selectedDate,
                  );
                  const pRank = personnelOverview?.allRankings.find((x) => x.personnelId === p.Id);
                  return (
                    <tr key={p.Id} className="hover:bg-slate-50/70">
                      <td className="px-4 py-3 font-mono-num text-slate-600">{p.PersonnelCode}</td>
                      <td className="px-4 py-3 font-medium text-slate-900">
                        {p.FirstName} {p.FatherName}
                      </td>
                      <td className="px-4 py-3 text-slate-600">
                        {getPersonnelTypeLabel(p.PersonnelType, lang)}
                      </td>
                      <td className="px-4 py-3 font-mono-num text-[11px]">
                        <span className="font-semibold text-slate-800">
                          {pRank?.attendancePercentage ?? 100}%
                        </span>
                        <span className="mx-1.5 text-slate-300">·</span>
                        <span className="text-emerald-700">
                          {pRank?.presentDays || 0} {getAttendanceStatusLabel('Present', lang)}
                        </span>
                        {(pRank?.absentDays || 0) > 0 && (
                          <span className="ms-2 text-rose-600">
                            {pRank?.absentDays} {getAttendanceStatusLabel('Absent', lang)}
                          </span>
                        )}
                        {(pRank?.sickDays || 0) > 0 && (
                          <span className="ms-2 text-indigo-700">
                            {pRank?.sickDays} {getAttendanceStatusLabel('Sick', lang)}
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-end">
                        <div className="inline-flex flex-wrap items-center justify-end gap-1 rounded-lg border border-slate-200 bg-slate-50 p-0.5">
                          {statuses.map((stOpt) => (
                            <button
                              key={stOpt.value}
                              type="button"
                              onClick={() => setPersonnelAttendance(p.Id, stOpt.value)}
                              className={`rounded-md px-2.5 py-1 text-[11px] font-medium cursor-pointer transition-colors ${
                                rec?.Status === stOpt.value
                                  ? stOpt.activeClass
                                  : 'text-slate-600 hover:bg-white hover:text-slate-900'
                              }`}
                            >
                              {stOpt.label}
                            </button>
                          ))}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Attendance Rules Tab */}
      {tab === 'rules' && (
        <div className="rounded-xl border border-slate-200 bg-white p-6 space-y-4 max-w-2xl">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-slate-900">
              {tri('د حاضري او محرومیت قوانین', 'قوانین حاضری و محرومیت', 'Attendance & Exam Eligibility Rules')}
            </h3>
            <StatusText label={t.common.active} tone="success" />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Field label={tri('له ازموینې د محرومیت حد (ورځې)', 'حد غیبت برای امتحان', 'Exam Absence Limit (Days)')}>
              {(id) => (
                <input
                  id={id}
                  type="number"
                  className={inputClassName}
                  value={rule.ExamAbsenceLimit}
                  onChange={(e) => {
                    if (userAccess.attendanceStudentsOnly) return;
                    const val = Number(e.target.value);
                    updateDb(
                      (prev) => ({
                        ...prev,
                        attendanceRules: prev.attendanceRules.map((r) =>
                          r.Id === rule.Id ? { ...r, ExamAbsenceLimit: val } : r,
                        ),
                      }),
                      {
                        action: 'ATTENDANCE_RULE_UPDATE',
                        module: 'Attendance',
                        recordId: rule.Id,
                        details: `Updated ExamAbsenceLimit to ${val}`,
                      },
                    );
                  }}
                />
              )}
            </Field>
            <Field label={tri('د ټیټې حاضري خبرداری (٪)', 'هشدار حاضری پایین (%)', 'Low Attendance Threshold (%)')}>
              {(id) => (
                <input
                  id={id}
                  type="number"
                  className={inputClassName}
                  value={rule.LowAttendancePercentage}
                  onChange={(e) => {
                    if (userAccess.attendanceStudentsOnly) return;
                    const val = Number(e.target.value);
                    updateDb(
                      (prev) => ({
                        ...prev,
                        attendanceRules: prev.attendanceRules.map((r) =>
                          r.Id === rule.Id ? { ...r, LowAttendancePercentage: val } : r,
                        ),
                      }),
                      {
                        action: 'ATTENDANCE_RULE_UPDATE',
                        module: 'Attendance',
                        recordId: rule.Id,
                        details: `Updated LowAttendancePercentage to ${val}`,
                      },
                    );
                  }}
                />
              )}
            </Field>
          </div>
          <div className="text-xs text-slate-500 flex items-center gap-1.5">
            <Save className="w-3.5 h-3.5 text-teal-700" />
            <span>{tri('بدلونونه سمدلاسه خوندي کیږي.', 'تغییرات به طور خودکار ذخیره می‌شوند.', 'Changes are saved automatically.')}</span>
          </div>
        </div>
      )}
      <AttendanceReportModal
        open={reportModal.open}
        initialTab={reportModal.tab}
        initialScope={effectiveOverviewScope}
        initialClassSectionId={currentCsId}
        initialDate={selectedDate}
        onClose={() => setReportModal((prev) => ({ ...prev, open: false }))}
      />
    </div>
  );
};
