import React, { useMemo, useState } from 'react';
import { Search } from 'lucide-react';
import { useDatabase, useModuleSubTab } from '../context/DatabaseContext';
import { useI18n } from '../context/I18nContext';
import { inputClassName, selectInlineClassName } from '../components/common/FormField';
import { ExportButtons } from '../components/common/ExportButtons';
import { StatusText } from '../components/common/StatusText';
import { computeDashboardAnalytics } from '../logic/analytics';
import { buildClassFinalResults } from '../logic/grades';
import { formatClassSectionLabel } from '../logic/classLabels';
import {
  computeStationeryRemaining,
  computeTextbookRemaining,
  evaluateStudentAttendance,
} from '../logic/inventoryLibrary';
import { formatShamsiDate } from '../utils/date';
import {
  getExamResultLabel,
  getExamTypeLabel,
  getFinalVerdictLabel,
  getPersonnelStatusLabel,
  getPersonnelTypeLabel,
  getStudentStatusLabel,
} from '../utils/labels';
import type { CellValue } from '../utils/exportUtils';
import { canAccessSubTab } from '../logic/permissions';

type ReportCategory =
  | 'comprehensive'
  | 'students'
  | 'personnel'
  | 'attendance'
  | 'exams'
  | 'finance'
  | 'inventory_library';

type ExamReportScope = 'combined' | 'midterm' | 'final' | 'classes';

export const ReportsView: React.FC = () => {
  const { db, activeYearId, userAccess } = useDatabase();
  const { lang, t, tri } = useI18n();

  const [category, setCategory] = useModuleSubTab<ReportCategory>('reports', 'comprehensive');
  const [examScope, setExamScope] = useState<ExamReportScope>('combined');
  const [search, setSearch] = useState('');
  const [classFilter, setClassFilter] = useState('ALL');
  const [statusFilter, setStatusFilter] = useState('ALL');

  const analytics = useMemo(
    () => (db ? computeDashboardAnalytics(db, activeYearId) : null),
    [db, activeYearId],
  );

  if (!db || !analytics) return null;

  const school = db.schools[0];
  const activeYearName = db.schoolYears.find((y) => y.Id === activeYearId)?.YearName || '';
  const yearClassSections = db.classSections.filter((cs) => cs.SchoolYearId === activeYearId);
  const attRule = db.attendanceRules.find((r) => r.SchoolYearId === activeYearId) || {
    ExamAbsenceLimit: 12,
    LowAttendancePercentage: 75,
  };

  const getCsName = (csId?: string) => {
    if (!csId) return '—';
    const cs = db.classSections.find((x) => x.Id === csId);
    return formatClassSectionLabel(cs, db.classes, db.sections);
  };

  const q = search.trim().toLowerCase();
  const examTotals = analytics.examAnalytics.totals;

  // Build tabular dataset per active report category
  const reportData = (() => {
    if (category === 'comprehensive') {
      const headers = [
        tri('برخه / شاخص', 'بخش / شاخص', 'Metric / Section'),
        tri('کچه / شمېر', 'مقدار / تعداد', 'Value / Count'),
        tri('توضیح', 'توضیح', 'Details'),
      ];
      const rows: CellValue[][] = [
        [
          tri('ښوونځی / مدرسه', 'مکتب / مدرسه', 'Institution'),
          school?.Name || t.appName,
          `${school?.Code || ''} · ${school?.Province || ''}`,
        ],
        [
          tri('فعلی تعلیمي کال', 'سال تعلیمی جاری', 'Academic Year'),
          activeYearName,
          `${analytics.classSummaries.length} ${tri('فعال ټولګي', 'صنف فعال', 'active sections')}`,
        ],
        [
          t.dashboard.totalStudents,
          db.students.length,
          `${db.students.filter((s) => s.Status === 'Active').length} ${t.common.active}`,
        ],
        [
          t.dashboard.totalPersonnel,
          db.personnel.length,
          `${db.personnel.filter((p) => p.PersonnelType === 'Teacher' || p.PersonnelType === 'Mudarris').length} ${tri('استادان او مدرسین', 'اساتید و مدرسین', 'Teachers & Mudarris')}`,
        ],
        [
          tri('د حاضري فیصدي', 'فیصدی حاضری', 'Attendance Rate'),
          `${analytics.attendanceStats.presentRate}%`,
          `${analytics.attendanceStats.present} ${tri('حاضر', 'حاضر', 'Present')} / ${analytics.attendanceStats.absent} ${tri('غیرحاضر', 'غیرحاضر', 'Absent')}`,
        ],
        [
          tri('څلورنیم میاشتنۍ ازموینې (۴۰)', 'امتحان چهارونیم ماهه (۴۰)', 'Midterm Exams (40)'),
          `${examTotals.midterm.avgPct}%`,
          `${examTotals.midterm.studentsPass} ${tri('کامیاب', 'کامیاب', 'Pass')} / ${examTotals.midterm.studentsFail} ${tri('ناکام', 'ناکام', 'Fail')} · ${examTotals.midterm.subjectEntries} ${tri('د مضمون ریکارډونه', 'ریکارډ مضمون', 'subject entries')}`,
        ],
        [
          tri('کلنۍ ازموینې (۶۰)', 'امتحان سالانه (۶۰)', 'Final Exams (60)'),
          `${examTotals.final.avgPct}%`,
          `${examTotals.final.studentsGraded} ${tri('ارزول شوي شاګردان', 'شاگرد ارزیابی‌شده', 'graded students')} · ${examTotals.final.subjectEntries} ${tri('د مضمون ریکارډونه', 'ریکارډ مضمون', 'subject entries')}`,
        ],
        [
          tri('وروستۍ عمومي پایله (۱۰۰)', 'نتیجه عمومی سالانه (۱۰۰)', 'Combined Annual Result (100)'),
          `${examTotals.combined.avgPct}%`,
          `${examTotals.combined.pass} ${tri('بریالي', 'کامیاب', 'Pass')} / ${examTotals.combined.conditional} ${tri('مشروط', 'مشروط', 'Conditional')} / ${examTotals.combined.repeat} ${tri('ټولګي تکرار', 'تکرار صنف', 'Repeat')}`,
        ],
        [
          t.dashboard.totalIncome,
          `${analytics.financeSummary.totalIncome.toLocaleString()} ${t.currency}`,
          `${db.income.length} ${tri('سندونه', 'سند', 'records')}`,
        ],
        [
          t.dashboard.totalExpenses,
          `${analytics.financeSummary.totalExpenses.toLocaleString()} ${t.currency}`,
          `${db.expenses.length} ${tri('سندونه', 'سند', 'records')}`,
        ],
        [
          t.dashboard.netBalance,
          `${analytics.financeSummary.netBalance.toLocaleString()} ${t.currency}`,
          tri('مالي خالص بیلانس', 'بیلانس خالص مالی', 'Net School Balance'),
        ],
        [
          tri('د ګدام ارزښت', 'ارزش موجودی تحویلخانه', 'Inventory Valuation'),
          `${analytics.operationsSummary.inventoryTotalValue.toLocaleString()} ${t.currency}`,
          `${analytics.operationsSummary.inventoryItemsCount} ${tri('اقلام', 'اقلام', 'items')}`,
        ],
        [
          tri('عمومي کتابتون', 'کتابخانه عمومی', 'General Library'),
          `${analytics.operationsSummary.availableBooks} / ${analytics.operationsSummary.totalBooks}`,
          `${tri('ارزښت', 'ارزش', 'Value')}: ${analytics.assetValuation.generalLibraryValue.toLocaleString()} ${t.currency}`,
        ],
        [
          tri('درسي کتابونه', 'کتب درسی', 'Textbooks'),
          `${analytics.operationsSummary.textbooksDistributed} / ${analytics.operationsSummary.textbooksRemaining}`,
          `${tri('د پاتې کتابونو ارزښت', 'ارزش کتب باقی‌مانده', 'Remaining Value')}: ${analytics.assetValuation.textbooksRemainingValue.toLocaleString()} ${t.currency}`,
        ],
        [
          tri('قرطاسیه', 'قرطاسیه', 'Stationery'),
          `${analytics.operationsSummary.stationeryDistributed} / ${analytics.operationsSummary.stationeryRemaining}`,
          `${tri('د پاتې قرطاسیې ارزښت', 'ارزش قرطاسیه باقی‌مانده', 'Remaining Value')}: ${analytics.assetValuation.stationeryRemainingValue.toLocaleString()} ${t.currency}`,
        ],
        [
          tri('عمومي شتمني / ارزښت', 'ارزش عمومی دارایی‌ها', 'Grand Total Asset Valuation'),
          `${analytics.assetValuation.grandTotalValuation.toLocaleString()} ${t.currency}`,
          tri('ګدام، کتابتون، درسي کتابونه او قرطاسیه', 'تحویلخانه، کتابخانه، کتب و قرطاسیه', 'Warehouse, Library, Textbooks & Stationery'),
        ],
        [
          tri('د پلانونو او دندو بشپړېدل', 'تکمیل پلان‌ها و وظایف', 'Plans & Tasks'),
          `${analytics.operationsSummary.avgPlanProgress}%`,
          `${analytics.operationsSummary.tasksCompleted}/${analytics.operationsSummary.tasksTotal} ${tri('دندې بشپړې', 'وظیفه تکمیل', 'tasks completed')}`,
        ],
      ];
      return {
        title: tri('جامع کلنی راپور', 'گزارش جامع سالانه', 'Comprehensive School Report'),
        filename: 'comprehensive-report',
        headers,
        rows,
        extraSheets: [
          {
            sheetName: tri('ټولګي', 'صنوف', 'Classes'),
            headers: [
              tri('ټولګی', 'صنف', 'Class Section'),
              tri('نګران', 'نگران', 'Supervisor'),
              tri('شاګردان', 'شاگردان', 'Students'),
              tri('مضامین', 'مضامین', 'Subjects'),
              tri('ساعتونه', 'ساعات', 'Periods'),
              tri('حاضري٪', 'حاضری٪', 'Attendance %'),
              tri('څلورنیم٪', 'چهارونیم٪', 'Midterm %'),
              tri('کلنۍ٪', 'سالانه٪', 'Final %'),
              tri('عمومي٪', 'عمومی٪', 'Combined %'),
            ],
            rows: analytics.classSummaries.map((c) => [
              c.name,
              c.supervisorName,
              c.studentCount,
              c.subjectCount,
              c.weeklyPeriods,
              `${c.attendanceRate}%`,
              `${c.midtermAvgPct}%`,
              `${c.finalAvgPct}%`,
              `${c.combinedAvgPct}%`,
            ]),
          },
        ],
      };
    }

    if (category === 'students') {
      const headers = [
        t.code,
        t.common.firstName,
        t.common.fatherName,
        tri('ټولګی', 'صنف', 'Class Section'),
        t.common.gender,
        t.common.province,
        t.common.phone,
        t.status,
      ];
      const rows = db.students
        .filter((st) => {
          const enr = db.studentEnrollments.find(
            (e) => e.StudentId === st.Id && e.SchoolYearId === activeYearId,
          );
          const matchClass = classFilter === 'ALL' || enr?.ClassSectionId === classFilter;
          const matchStatus = statusFilter === 'ALL' || st.Status === statusFilter;
          const matchQ =
            !q ||
            st.FirstName.toLowerCase().includes(q) ||
            st.FatherName.toLowerCase().includes(q) ||
            st.StudentCode.toLowerCase().includes(q);
          return matchClass && matchStatus && matchQ;
        })
        .map((st) => {
          const enr = db.studentEnrollments.find(
            (e) => e.StudentId === st.Id && e.SchoolYearId === activeYearId,
          );
          return [
            st.StudentCode,
            st.FirstName,
            st.FatherName,
            getCsName(enr?.ClassSectionId),
            st.Gender === 'Male' ? t.common.male : t.common.female,
            st.Province,
            st.ContactPhone || '—',
            getStudentStatusLabel(st.Status, lang),
          ];
        });
      return {
        title: tri('د شاګردانو تفصیلي راپور', 'گزارش تفصیلی شاگردان', 'Students Roster Report'),
        filename: 'students-report',
        headers,
        rows,
      };
    }

    if (category === 'personnel') {
      const headers = [
        t.code,
        t.common.firstName,
        t.common.fatherName,
        tri('دنده ډول', 'نوع وظیفه', 'Role Type'),
        tri('بست / قدم', 'بست / قدم', 'Bast / Qadam'),
        tri('تحصیلات', 'تحصیلات', 'Education'),
        tri('تقرر نېټه', 'تاریخ تقرر', 'Appointed'),
        tri('ساعتونه', 'ساعات', 'Weekly Hrs'),
        t.status,
      ];
      const rows = db.personnel
        .filter((p) => {
          const matchStatus = statusFilter === 'ALL' || p.Status === statusFilter;
          const matchQ =
            !q ||
            p.FirstName.toLowerCase().includes(q) ||
            p.FatherName.toLowerCase().includes(q) ||
            p.PersonnelCode.toLowerCase().includes(q);
          return matchStatus && matchQ;
        })
        .map((p) => [
          p.PersonnelCode,
          p.FirstName,
          p.FatherName,
          getPersonnelTypeLabel(p.PersonnelType, lang),
          `${p.BastCode} / ${p.Qadam}`,
          p.EducationLevel,
          formatShamsiDate(p.AppointmentDate, lang),
          p.WeeklyTeachingHours,
          getPersonnelStatusLabel(p.Status, lang),
        ]);
      return {
        title: tri('د کارکوونکو او استادانو راپور', 'گزارش پرسونل و اساتید', 'Personnel & Staff Report'),
        filename: 'personnel-report',
        headers,
        rows,
      };
    }

    if (category === 'attendance') {
      const headers = [
        t.code,
        t.common.firstName,
        tri('ټولګی', 'صنف', 'Class Section'),
        tri('حاضر', 'حاضر', 'Present'),
        tri('غير حاضر', 'غایب', 'Absent'),
        tri('ناروغ', 'مریض', 'Sick'),
        tri('رخصت', 'رخصت', 'Excused'),
        tri('ناوخته', 'تأخیر', 'Late'),
        tri('حاضري فیصدي', 'فیصدی حاضری', 'Attendance %'),
        tri('حالت / محرومیت', 'حالت / محرومیت', 'Status / Alert'),
      ];
      const rows = db.students
        .filter((st) => {
          const enr = db.studentEnrollments.find(
            (e) => e.StudentId === st.Id && e.SchoolYearId === activeYearId,
          );
          const matchClass = classFilter === 'ALL' || enr?.ClassSectionId === classFilter;
          const matchQ =
            !q ||
            st.FirstName.toLowerCase().includes(q) ||
            st.StudentCode.toLowerCase().includes(q);
          return matchClass && matchQ;
        })
        .map((st) => {
          const enr = db.studentEnrollments.find(
            (e) => e.StudentId === st.Id && e.SchoolYearId === activeYearId,
          );
          const summary = evaluateStudentAttendance(
            db.studentAttendance.filter((a) => a.StudentId === st.Id && a.SchoolYearId === activeYearId),
            attRule,
          );
          const flag = summary.exceedsAbsenceLimit
            ? tri('محروم (له ازموینې)', 'محروم (از امتحان)', 'Mahroom (Barred)')
            : summary.belowLowAttendanceThreshold
              ? tri('ټیټه حاضري', 'حاضری پایین', 'Low Attendance')
              : tri('عادي', 'عادی', 'Normal');
          return [
            st.StudentCode,
            `${st.FirstName} ${st.FatherName}`,
            getCsName(enr?.ClassSectionId),
            summary.presentDays,
            summary.absentDays,
            summary.sickDays,
            summary.excusedDays,
            summary.lateDays,
            `${summary.attendancePercentage}%`,
            flag,
          ];
        });
      return {
        title: tri('د حاضري او محرومیت راپور', 'گزارش حاضری و محرومیت', 'Attendance & Mahroom Report'),
        filename: 'attendance-report',
        headers,
        rows,
      };
    }

    if (category === 'exams') {
      const targetSections =
        classFilter === 'ALL'
          ? yearClassSections
          : yearClassSections.filter((cs) => cs.Id === classFilter);

      const finalStudentRows = targetSections.flatMap(
        (cs) => buildClassFinalResults(db, activeYearId, cs.Id).rows,
      );

      const classStatsRows: CellValue[][] = analytics.examAnalytics.classStats
        .filter((cs) => classFilter === 'ALL' || cs.classSectionId === classFilter)
        .filter((cs) => !q || cs.className.toLowerCase().includes(q))
        .map((cs) => [
          cs.className,
          cs.enrolledCount,
          `${cs.midterm.studentsPass} / ${cs.midterm.studentsFail}`,
          `${cs.midterm.avgPct}%`,
          cs.final.subjectEntries,
          `${cs.final.avgPct}%`,
          cs.combined.pass,
          cs.combined.conditional,
          cs.combined.repeat,
          `${cs.combined.avgPct}%`,
        ]);

      const classStatsSheet = {
        sheetName: tri('د ټولګیو احصایه', 'احصائیه صنوف', 'Class Exam Stats'),
        headers: [
          tri('ټولګی', 'صنف', 'Class Section'),
          tri('شاګردان', 'شاگردان', 'Enrolled'),
          tri('څلورنیم بریالي/ناکام', 'کامیاب/ناکام ۴.۵ ماهه', 'Midterm Pass/Fail'),
          tri('څلورنیم اوسط٪', 'اوسط ۴.۵ ماهه٪', 'Midterm Avg %'),
          tri('کلنۍ ریکارډونه', 'ریکارډ سالانه', 'Final Entries'),
          tri('کلنۍ اوسط٪', 'اوسط سالانه٪', 'Final Avg %'),
          tri('بریالي (۱۰۰)', 'کامیاب (۱۰۰)', 'Combined Pass'),
          tri('مشروط (۱-۳ < ۴۰)', 'مشروط (۱-۳ < ۴۰)', 'Conditional'),
          tri('تکرار (> ۳ < ۴۰)', 'تکرار (> ۳ < ۴۰)', 'Repeat'),
          tri('عمومي اوسط٪', 'اوسط عمومی٪', 'Combined Avg %'),
        ],
        rows: classStatsRows,
      };

      const buildExamTypeRows = (examType: 'Midterm' | 'Final'): CellValue[][] => {
        const yearExamIds = new Set(
          db.exams
            .filter((e) => e.SchoolYearId === activeYearId && e.ExamType === examType)
            .map((e) => e.Id),
        );
        const esMap = new Map(
          db.examSubjects
            .filter((es) => yearExamIds.has(es.ExamId))
            .map((es) => [es.Id, es]),
        );

        return db.grades
          .filter((g) => {
            const es = esMap.get(g.ExamSubjectId);
            if (!es) return false;
            const stu = db.students.find((s) => s.Id === g.StudentId);
            if (!stu) return false;
            const matchClass = classFilter === 'ALL' || es.ClassSectionId === classFilter;
            const passMark = examType === 'Midterm' ? 16 : 24;
            const derivedResult = g.Total >= passMark ? 'Pass' : 'Fail';
            const matchStatus =
              statusFilter === 'ALL' ||
              g.Result === statusFilter ||
              derivedResult === statusFilter;
            const matchQ =
              !q ||
              stu.FirstName.toLowerCase().includes(q) ||
              stu.FatherName.toLowerCase().includes(q) ||
              stu.StudentCode.toLowerCase().includes(q);
            return matchClass && matchStatus && matchQ;
          })
          .map((g) => {
            const es = esMap.get(g.ExamSubjectId)!;
            const stu = db.students.find((s) => s.Id === g.StudentId)!;
            const sub = db.subjects.find((s) => s.Id === es.SubjectId);
            const maxMarks = es.MaxMarks || (examType === 'Midterm' ? 40 : 60);
            const passMark = examType === 'Midterm' ? 16 : 24;
            const verdict =
              examType === 'Midterm'
                ? g.Total >= passMark
                  ? getExamResultLabel('Pass', lang)
                  : getExamResultLabel('Fail', lang)
                : getExamResultLabel(g.Result, lang);
            return [
              stu.StudentCode,
              `${stu.FirstName} ${stu.FatherName}`,
              getCsName(es.ClassSectionId),
              sub?.Name || '—',
              g.Written,
              g.Oral,
              g.ClassActivity,
              g.Homework,
              `${g.Total} / ${maxMarks}`,
              `${g.Percentage}%`,
              verdict,
            ];
          });
      };

      const detailHeaders = [
        t.code,
        tri('شاګرد', 'شاگرد', 'Student'),
        tri('ټولګی', 'صنف', 'Class Section'),
        tri('مضمون', 'مضمون', 'Subject'),
        tri('تحریري', 'تحریری', 'Written'),
        tri('تقریري', 'تقریری', 'Oral'),
        tri('صنفي فعالیت', 'فعالیت صنفی', 'Activity'),
        tri('کورنۍ دنده', 'کارخانگی', 'Homework'),
        tri('مجموعه', 'مجموع', 'Total'),
        tri('فیصدي', 'فیصدی', '%'),
        tri('نتیجه', 'نتیجه', 'Result'),
      ];

      if (examScope === 'classes') {
        return {
          title: tri('د ټولګیو د ازموینو احصایوي راپور', 'گزارش احصائیوی امتحانات صنوف', 'Class-by-Class Exam Statistics'),
          filename: 'exams-classes-report',
          headers: classStatsSheet.headers,
          rows: classStatsSheet.rows,
          extraSheets: [
            {
              sheetName: tri('څلورنیم میاشتنۍ (۴۰)', 'چهارونیم ماهه (۴۰)', 'Midterm (40)'),
              headers: detailHeaders,
              rows: buildExamTypeRows('Midterm'),
            },
            {
              sheetName: tri('کلنۍ (۶۰)', 'سالانه (۶۰)', 'Final (60)'),
              headers: detailHeaders,
              rows: buildExamTypeRows('Final'),
            },
          ],
        };
      }

      if (examScope === 'midterm' || examScope === 'final') {
        const isMid = examScope === 'midterm';
        const rows = buildExamTypeRows(isMid ? 'Midterm' : 'Final');
        return {
          title: isMid
            ? tri('د څلورنیم میاشتنۍ ازموینې راپور (۴۰ نمرې)', 'گزارش امتحان چهارونیم ماهه (۴۰ نمره)', 'Midterm Exam Report (40 Marks)')
            : tri('د کلنۍ ازموینې راپور (۶۰ نمرې)', 'گزارش امتحان سالانه (۶۰ نمره)', 'Final / Annual Exam Report (60 Marks)'),
          filename: isMid ? 'exams-midterm-report' : 'exams-final-report',
          headers: detailHeaders,
          rows,
          extraSheets: [classStatsSheet],
        };
      }

      // Default: 'combined' — directly matches ExamsGradesView annual 100-mark evaluation
      const combinedHeaders = [
        t.code,
        tri('شاګرد', 'شاگرد', 'Student'),
        tri('ټولګی', 'صنف', 'Class Section'),
        tri('ارزول شوي مضامین', 'مضامین ارزیابی‌شده', 'Graded Subjects'),
        tri('څلورنیم مجموعه (۴۰)', 'مجموع ۴.۵ ماهه', 'Midterm Sum'),
        tri('کلنۍ مجموعه (۶۰)', 'مجموع سالانه', 'Final Sum'),
        tri('عمومي مجموعه (۱۰۰)', 'مجموع عمومی', 'Combined Total'),
        tri('اوسط فیصدي', 'اوسط فیصدی', 'Avg %'),
        tri('ناکام مضامین (< ۴۰)', 'مضامین ناکام (< ۴۰)', 'Failed (< 40)'),
        tri('وروستۍ پایله', 'نتیجه نهایی', 'Final Verdict'),
      ];

      const combinedRows: CellValue[][] = finalStudentRows
        .filter((r) => {
          const matchStatus = statusFilter === 'ALL' || r.verdict === statusFilter;
          const matchQ =
            !q ||
            r.fullName.toLowerCase().includes(q) ||
            r.studentCode.toLowerCase().includes(q) ||
            r.className.toLowerCase().includes(q);
          return matchStatus && matchQ;
        })
        .map((r) => [
          r.studentCode,
          r.fullName,
          r.className,
          r.gradedSubjectCount,
          r.midtermSum,
          r.finalSum,
          `${r.grandTotal} / ${r.maxGrandTotal}`,
          `${r.averagePercentage}%`,
          r.failedSubjectCount,
          getFinalVerdictLabel(r.verdict, lang),
        ]);

      return {
        title: tri(
          'د ازموینو وروستۍ عمومي پایله (څلورنیم ۴۰ + کلنۍ ۶۰ = ۱۰۰)',
          'نتیجه عمومی امتحانات (چهارونیم ۴۰ + سالانه ۶۰ = ۱۰۰)',
          'Annual Combined Exam Results (Midterm 40 + Final 60 = 100)',
        ),
        filename: 'exams-combined-report',
        headers: combinedHeaders,
        rows: combinedRows,
        extraSheets: [
          classStatsSheet,
          {
            sheetName: tri('څلورنیم میاشتنۍ (۴۰)', 'چهارونیم ماهه (۴۰)', 'Midterm (40)'),
            headers: detailHeaders,
            rows: buildExamTypeRows('Midterm'),
          },
          {
            sheetName: tri('کلنۍ (۶۰)', 'سالانه (۶۰)', 'Final (60)'),
            headers: detailHeaders,
            rows: buildExamTypeRows('Final'),
          },
        ],
      };
    }

    if (category === 'finance') {
      const headers = [
        t.code,
        tri('ډول', 'نوع', 'Type'),
        tri('کټګوري', 'کتگوری', 'Category'),
        tri('مقصد / تفصیل', 'هدف / شرح', 'Purpose / Description'),
        t.date,
        tri('مبلغ', 'مبلغ', 'Amount'),
      ];
      const incRows: CellValue[][] = db.income.map((r) => [
        r.RecordNumber,
        tri('عاید', 'عاید', 'Income'),
        db.financeCategories.find((c) => c.Id === r.CategoryId)?.Name || '—',
        `${r.Purpose} (${r.DonorName})`,
        formatShamsiDate(r.Date, lang),
        `+${r.Amount.toLocaleString()} ${t.currency}`,
      ]);
      const expRows: CellValue[][] = db.expenses.map((r) => [
        r.RecordNumber,
        tri('لګښت', 'مصرف', 'Expense'),
        db.financeCategories.find((c) => c.Id === r.CategoryId)?.Name || '—',
        r.Purpose,
        formatShamsiDate(r.Date, lang),
        `-${r.Amount.toLocaleString()} ${t.currency}`,
      ]);
      const allRows = [...incRows, ...expRows].filter((row) => {
        if (!q) return true;
        return row.some((cell) => String(cell).toLowerCase().includes(q));
      });
      return {
        title: tri('مالي راپور (عایدات او لګښتونه)', 'گزارش مالی (عواید و مصارف)', 'Financial Ledger Report'),
        filename: 'finance-report',
        headers,
        rows: allRows,
      };
    }

    // inventory_library
    const headers = [
      tri('بخش', 'بخش', 'Module'),
      t.code,
      t.name,
      tri('تعداد / موجودي', 'تعداد / موجودی', 'Qty / Available'),
      tri('ارزښت / وضعیت', 'ارزش / وضعیت', 'Value / Status'),
    ];
    const invRows: CellValue[][] = db.inventoryItems.map((i) => [
      tri('ګدام', 'تحویلخانه', 'Inventory'),
      i.Code,
      i.Name,
      `${i.CurrentQuantity} ${i.Unit}`,
      `${(i.CurrentQuantity * i.UnitPrice).toLocaleString()} ${t.currency}`,
    ]);
    const libRows: CellValue[][] = db.libraryBooks.map((b) => [
      tri('عمومي کتابتون', 'کتابخانه عمومی', 'General Library'),
      b.Code,
      b.Title,
      `${b.AvailableCopies} / ${b.Copies}`,
      `${((b.Copies || 0) * (b.UnitPrice || 0)).toLocaleString()} ${t.currency} · ${b.Shelf}`,
    ]);
    const tbRows: CellValue[][] = db.textbooks.map((tb) => [
      tri('درسي کتابونه', 'کتب درسی', 'Textbooks'),
      tb.DocumentNumber || tb.Id,
      tb.BookName,
      `${computeTextbookRemaining(tb)} / ${tb.ReceivedCount}`,
      `${(computeTextbookRemaining(tb) * (tb.UnitPrice || 0)).toLocaleString()} ${t.currency} · ${tri('ویشلي', 'توزیع‌شده', 'Dist')}: ${tb.DistributedCount}`,
    ]);
    const stRows: CellValue[][] = (db.stationeryItems || []).map((st) => [
      tri('قرطاسیه', 'قرطاسیه', 'Stationery'),
      st.Code,
      st.ItemName,
      `${computeStationeryRemaining(st)} / ${st.ReceivedCount} ${st.Unit}`,
      `${(computeStationeryRemaining(st) * (st.UnitPrice || 0)).toLocaleString()} ${t.currency} · ${tri('ویشلي', 'توزیع‌شده', 'Dist')}: ${st.DistributedCount}`,
    ]);
    const combined = [...invRows, ...libRows, ...tbRows, ...stRows].filter((row) =>
      !q ? true : row.some((c) => String(c).toLowerCase().includes(q)),
    );
    return {
      title: tri(
        'د ګدام، کتابتون، درسي کتابونو او قرطاسیې راپور',
        'گزارش تحویلخانه، کتابخانه، کتب درسی و قرطاسیه',
        'Inventory, Library, Textbooks & Stationery Report',
      ),
      filename: 'inventory-library-report',
      headers,
      rows: combined,
    };
  })();

  const categories: { id: ReportCategory; label: string }[] = [
    { id: 'comprehensive', label: tri('جامع کلنی راپور', 'گزارش جامع', 'Comprehensive') },
    { id: 'students', label: tri('شاګردان', 'شاگردان', 'Students') },
    { id: 'personnel', label: tri('کارکوونکي', 'پرسونل', 'Personnel') },
    { id: 'attendance', label: tri('حاضري', 'حاضری', 'Attendance') },
    { id: 'exams', label: tri('ازموینې او نمرې', 'امتحانات و نمرات', 'Exams & Grades') },
    { id: 'finance', label: tri('مالي راپور', 'گزارش مالی', 'Finance') },
    { id: 'inventory_library', label: tri('ګدام، کتابتون او قرطاسیه', 'تحویلخانه، کتابخانه و قرطاسیه', 'Inventory, Library & Stationery') },
  ];

  return (
    <div className="space-y-5" data-testid="reports-view">
      {/* Header & Export Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3 no-print">
        <div className="flex flex-wrap items-center gap-1 rounded-lg border border-slate-200 bg-white p-1">
          {categories
            .filter((item) => canAccessSubTab(userAccess, 'reports', item.id))
            .map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                setCategory(item.id);
                setStatusFilter('ALL');
                setClassFilter('ALL');
                setSearch('');
              }}
              className={`rounded-md px-3 py-1.5 text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                category === item.id
                  ? 'bg-teal-700 text-white'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>

        <ExportButtons
          title={reportData.title}
          filename={reportData.filename}
          headers={reportData.headers}
          rows={reportData.rows}
          extraSheets={'extraSheets' in reportData ? reportData.extraSheets : undefined}
        />
      </div>

      {/* Quick KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="rounded-xl border border-slate-200/80 bg-white p-4">
          <div className="text-xs text-slate-500">{t.dashboard.totalStudents}</div>
          <div className="mt-1 text-xl font-bold text-slate-900 tabular-nums">
            {db.students.length}
          </div>
        </div>
        <div className="rounded-xl border border-slate-200/80 bg-white p-4">
          <div className="text-xs text-slate-500">{tri('حاضري فیصدي', 'فیصدی حاضری', 'Attendance Rate')}</div>
          <div className="mt-1 text-xl font-bold text-teal-800 tabular-nums">
            {analytics.attendanceStats.presentRate}%
          </div>
        </div>
        <div className="rounded-xl border border-slate-200/80 bg-white p-4">
          <div className="text-xs text-slate-500">{tri('د ازموینو اوسط (۱۰۰)', 'اوسط امتحانات (۱۰۰)', 'Exam Avg (100)')}</div>
          <div className="mt-1 text-xl font-bold text-sky-900 tabular-nums">
            {examTotals.combined.avgPct}%
          </div>
          <div className="mt-1 text-[11px] text-slate-500 tabular-nums">
            {tri('څلورنیم', 'چهارونیم', 'Mid')}: {examTotals.midterm.avgPct}% ·{' '}
            {tri('کلنۍ', 'سالانه', 'Final')}: {examTotals.final.avgPct}%
          </div>
        </div>
        <div className="rounded-xl border border-slate-200/80 bg-white p-4">
          <div className="text-xs text-slate-500">{t.dashboard.netBalance}</div>
          <div className="mt-1 text-xl font-bold text-emerald-800 tabular-nums">
            {analytics.financeSummary.netBalance.toLocaleString()} {t.currency}
          </div>
        </div>
      </div>

      {/* Direct Exam Sections Statistics Strip when viewing Exams */}
      {category === 'exams' && (
        <div className="space-y-3">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <div className="rounded-xl border border-sky-200 bg-sky-50/60 p-4 space-y-1.5">
              <div className="flex items-center justify-between text-xs font-semibold text-sky-900">
                <span>{getExamTypeLabel('Midterm', lang)}</span>
                <span className="font-mono-num">{examTotals.midterm.avgPct}%</span>
              </div>
              <div className="text-[11px] text-sky-800 flex flex-wrap gap-x-3 gap-y-1">
                <span>
                  {tri('ارزول شوي شاګردان', 'شاگردان ارزیابی‌شده', 'Graded')}:{' '}
                  <strong className="font-mono-num">{examTotals.midterm.studentsGraded}</strong>
                </span>
                <span className="text-emerald-700">
                  {tri('کامیاب (≥ ۱۶)', 'کامیاب (≥ ۱۶)', 'Pass')}:{' '}
                  <strong className="font-mono-num">{examTotals.midterm.studentsPass}</strong>
                </span>
                <span className="text-rose-700">
                  {tri('ناکام (< ۱۶)', 'ناکام (< ۱۶)', 'Fail')}:{' '}
                  <strong className="font-mono-num">{examTotals.midterm.studentsFail}</strong>
                </span>
              </div>
            </div>

            <div className="rounded-xl border border-indigo-200 bg-indigo-50/60 p-4 space-y-1.5">
              <div className="flex items-center justify-between text-xs font-semibold text-indigo-900">
                <span>{getExamTypeLabel('Final', lang)}</span>
                <span className="font-mono-num">{examTotals.final.avgPct}%</span>
              </div>
              <div className="text-[11px] text-indigo-800 flex flex-wrap gap-x-3 gap-y-1">
                <span>
                  {tri('ارزول شوي شاګردان', 'شاگردان ارزیابی‌شده', 'Graded')}:{' '}
                  <strong className="font-mono-num">{examTotals.final.studentsGraded}</strong>
                </span>
                <span>
                  {tri('ثبت شوي مضامین', 'مضامین ثبت‌شده', 'Subject Entries')}:{' '}
                  <strong className="font-mono-num">{examTotals.final.subjectEntries}</strong>
                </span>
              </div>
            </div>

            <div className="rounded-xl border border-teal-200 bg-teal-50/60 p-4 space-y-1.5">
              <div className="flex items-center justify-between text-xs font-semibold text-teal-900">
                <span>{tri('وروستۍ عمومي پایله (۱۰۰)', 'نتیجه عمومی سالانه (۱۰۰)', 'Combined Result (100)')}</span>
                <span className="font-mono-num">{examTotals.combined.avgPct}%</span>
              </div>
              <div className="text-[11px] text-teal-800 flex flex-wrap gap-x-3 gap-y-1">
                <span className="text-emerald-700">
                  {tri('بریالی', 'کامیاب', 'Pass')}:{' '}
                  <strong className="font-mono-num">{examTotals.combined.pass}</strong>
                </span>
                <span className="text-amber-700">
                  {tri('مشروط', 'مشروط', 'Conditional')}:{' '}
                  <strong className="font-mono-num">{examTotals.combined.conditional}</strong>
                </span>
                <span className="text-rose-700">
                  {tri('ټولګي تکرار', 'تکرار صنف', 'Repeat')}:{' '}
                  <strong className="font-mono-num">{examTotals.combined.repeat}</strong>
                </span>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5 rounded-lg border border-slate-200 bg-white p-1 w-fit no-print">
            {(
              [
                { id: 'combined', label: tri('وروستۍ پایله (۱۰۰)', 'نتیجه عمومی (۱۰۰)', 'Combined (100)') },
                { id: 'midterm', label: tri('څلورنیم میاشتنۍ (۴۰)', 'چهارونیم ماهه (۴۰)', 'Midterm (40)') },
                { id: 'final', label: tri('کلنۍ (۶۰)', 'سالانه (۶۰)', 'Final (60)') },
                { id: 'classes', label: tri('د ټولګیو احصایه', 'احصائیه صنوف', 'Class Stats') },
              ] as { id: ExamReportScope; label: string }[]
            ).map((sc) => (
              <button
                key={sc.id}
                type="button"
                onClick={() => {
                  setExamScope(sc.id);
                  setStatusFilter('ALL');
                }}
                className={`rounded-md px-3 py-1.5 text-xs font-medium cursor-pointer transition-colors ${
                  examScope === sc.id
                    ? 'bg-teal-700 text-white'
                    : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
                }`}
              >
                {sc.label}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Filter Toolbar */}
      <div className="flex flex-wrap items-center gap-3 rounded-xl border border-slate-200/80 bg-white p-3.5 no-print">
        <div className="relative flex-1 min-w-[200px]">
          <Search className="w-4 h-4 text-slate-400 absolute top-1/2 -translate-y-1/2 start-3 pointer-events-none" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={t.searchPlaceholder}
            aria-label={t.searchPlaceholder}
            className={`${inputClassName} ps-9`}
          />
        </div>
        {(category === 'students' || category === 'attendance' || category === 'exams') && (
          <select
            value={classFilter}
            onChange={(e) => setClassFilter(e.target.value)}
            aria-label={tri('ټولګی', 'صنف', 'Class Section')}
            className={selectInlineClassName}
          >
            <option value="ALL">{tri('ټول ټولګي', 'همه صنوف', 'All Classes')}</option>
            {yearClassSections.map((cs) => (
              <option key={cs.Id} value={cs.Id}>
                {getCsName(cs.Id)}
              </option>
            ))}
          </select>
        )}
        {category === 'students' && (
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            aria-label={t.status}
            className={selectInlineClassName}
          >
            <option value="ALL">{t.all}</option>
            <option value="Active">{getStudentStatusLabel('Active', lang)}</option>
            <option value="Graduated">{getStudentStatusLabel('Graduated', lang)}</option>
            <option value="Transferred">{getStudentStatusLabel('Transferred', lang)}</option>
            <option value="Suspended">{getStudentStatusLabel('Suspended', lang)}</option>
            <option value="Dropped">{getStudentStatusLabel('Dropped', lang)}</option>
          </select>
        )}
        {category === 'exams' && examScope === 'combined' && (
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            aria-label={tri('نتیجه', 'نتیجه', 'Result')}
            className={selectInlineClassName}
          >
            <option value="ALL">{t.all}</option>
            <option value="Pass">{getFinalVerdictLabel('Pass', lang)}</option>
            <option value="Conditional">{getFinalVerdictLabel('Conditional', lang)}</option>
            <option value="Repeat">{getFinalVerdictLabel('Repeat', lang)}</option>
            <option value="Pending">{getFinalVerdictLabel('Pending', lang)}</option>
          </select>
        )}
        {category === 'exams' && examScope === 'midterm' && (
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            aria-label={tri('نتیجه', 'نتیجه', 'Result')}
            className={selectInlineClassName}
          >
            <option value="ALL">{t.all}</option>
            <option value="Pass">{getExamResultLabel('Pass', lang)}</option>
            <option value="Fail">{getExamResultLabel('Fail', lang)}</option>
          </select>
        )}
      </div>

      {/* Report Data Table */}
      <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
        <div className="flex items-center justify-between border-b border-slate-100 px-5 py-3.5">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">{reportData.title}</h2>
            <p className="text-[11px] text-slate-500">
              {school?.Name} · {t.activeYear}: {activeYearName} · {reportData.rows.length}{' '}
              {tri('ریکارډونه', 'ریکارډ', 'records')}
            </p>
          </div>
          <StatusText
            label={tri('چمتو', 'آماده', 'Ready')}
            tone="success"
          />
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-start text-xs">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
              <tr>
                {reportData.headers.map((h, i) => (
                  <th key={i} className="px-4 py-3 text-start font-semibold whitespace-nowrap">
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {reportData.rows.length === 0 ? (
                <tr>
                  <td
                    colSpan={reportData.headers.length}
                    className="px-4 py-8 text-center text-slate-500"
                  >
                    {t.noRecords}
                  </td>
                </tr>
              ) : (
                reportData.rows.map((row, rIdx) => (
                  <tr key={rIdx} className="hover:bg-slate-50">
                    {row.map((cell, cIdx) => (
                      <td
                        key={cIdx}
                        className={`px-4 py-3 ${
                          cIdx === 0 ? 'font-medium text-slate-900' : 'text-slate-700'
                        } tabular-nums`}
                      >
                        {String(cell ?? '—')}
                      </td>
                    ))}
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};

