import type {
  AttendanceStatus,
  GradeResult,
  InventoryItem,
  Language,
  Personnel,
  Student,
  StudentEnrollment,
} from '../types/schema';
import { getShamsiMonths } from './date';

type LocalizedTriplet = { ps: string; fa: string; en: string };

const pick = (lang: Language, t: LocalizedTriplet): string => t[lang] || t.ps;

const WORK_SHIFT_MAP: Record<Personnel['WorkShift'], LocalizedTriplet> = {
  Morning: { ps: 'سهار', fa: 'صبح', en: 'Morning' },
  Afternoon: { ps: 'مازدیګر', fa: 'عصر', en: 'Afternoon' },
  FullDay: { ps: 'بشپړه ورځ', fa: 'تمام روز', en: 'Full Day' },
};

const PERSONNEL_STATUS_MAP: Record<Personnel['Status'], LocalizedTriplet> = {
  Active: { ps: 'فعال', fa: 'فعال', en: 'Active' },
  OnLeave: { ps: 'رخصت', fa: 'رخصت', en: 'On Leave' },
  Transferred: { ps: 'تبدیل شوی', fa: 'تبدیل‌شده', en: 'Transferred' },
  Retired: { ps: 'تقاعد', fa: 'متقاعد', en: 'Retired' },
};

const PERSONNEL_TYPE_MAP: Record<Personnel['PersonnelType'], LocalizedTriplet> = {
  Teacher: { ps: 'ښوونکی', fa: 'معلم', en: 'Teacher' },
  Mudarris: { ps: 'مدرس', fa: 'مدرس', en: 'Mudarris' },
  Admin: { ps: 'اداري', fa: 'اداری', en: 'Admin' },
  Support: { ps: 'خدماتي / تحویلدار', fa: 'خدماتی', en: 'Support' },
};

const STUDENT_STATUS_MAP: Record<Student['Status'], LocalizedTriplet> = {
  Active: { ps: 'فعال', fa: 'فعال', en: 'Active' },
  Suspended: { ps: 'تعلیق', fa: 'تعلیق', en: 'Suspended' },
  Graduated: { ps: 'فارغ', fa: 'فارغ', en: 'Graduated' },
  Transferred: { ps: 'تبدیل شوی', fa: 'تبدیل‌شده', en: 'Transferred' },
  Dropped: { ps: 'منفک', fa: 'منفک', en: 'Dropped' },
};

const ENROLLMENT_STATUS_MAP: Record<StudentEnrollment['Status'], LocalizedTriplet> = {
  Active: { ps: 'فعال', fa: 'فعال', en: 'Active' },
  Promoted: { ps: 'ارتقا شوی', fa: 'ارتقا یافته', en: 'Promoted' },
  Repeated: { ps: 'تکرار صنف', fa: 'تکرار صنف', en: 'Repeated' },
  Withdrawn: { ps: 'منفک', fa: 'منفک', en: 'Withdrawn' },
};

const EXAM_RESULT_MAP: Record<GradeResult, LocalizedTriplet> = {
  Pass: { ps: 'کامیاب', fa: 'کامیاب', en: 'Pass' },
  Conditional: { ps: 'مشروط', fa: 'مشروط', en: 'Conditional' },
  Fail: { ps: 'ناکام', fa: 'ناکام', en: 'Fail' },
};

const ATTENDANCE_STATUS_MAP: Record<AttendanceStatus, LocalizedTriplet> = {
  Present: { ps: 'حاضر', fa: 'حاضر', en: 'Present' },
  Absent: { ps: 'غير حاضر', fa: 'غایب', en: 'Absent' },
  Sick: { ps: 'ناروغ', fa: 'مریض', en: 'Sick' },
  Excused: { ps: 'رخصت', fa: 'رخصت', en: 'Excused' },
  Late: { ps: 'ناوخته', fa: 'تأخیر', en: 'Late' },
};

export function getWorkShiftLabel(shift: Personnel['WorkShift'] | string, lang: Language): string {
  const entry = WORK_SHIFT_MAP[shift as Personnel['WorkShift']];
  return entry ? pick(lang, entry) : shift;
}

export function getPersonnelStatusLabel(status: Personnel['Status'] | string, lang: Language): string {
  const entry = PERSONNEL_STATUS_MAP[status as Personnel['Status']];
  return entry ? pick(lang, entry) : status;
}

export function getPersonnelTypeLabel(type: Personnel['PersonnelType'] | string, lang: Language): string {
  const entry = PERSONNEL_TYPE_MAP[type as Personnel['PersonnelType']];
  return entry ? pick(lang, entry) : type;
}

export function getStudentStatusLabel(status: Student['Status'] | string, lang: Language): string {
  const entry = STUDENT_STATUS_MAP[status as Student['Status']];
  return entry ? pick(lang, entry) : status;
}

export function getEnrollmentStatusLabel(
  status: StudentEnrollment['Status'] | string,
  lang: Language,
): string {
  const entry = ENROLLMENT_STATUS_MAP[status as StudentEnrollment['Status']];
  return entry ? pick(lang, entry) : status;
}

const FINAL_VERDICT_MAP: Record<'Pass' | 'Conditional' | 'Repeat' | 'Pending', LocalizedTriplet> = {
  Pass: { ps: 'بریالی', fa: 'کامیاب', en: 'Passed' },
  Conditional: { ps: 'مشروط', fa: 'مشروط', en: 'Conditional' },
  Repeat: { ps: 'ټولګي تکرار', fa: 'تکرار صنف', en: 'Repeat Class' },
  Pending: { ps: 'بې نمرې', fa: 'بدون نمره', en: 'Pending' },
};

const EXAM_TYPE_MAP: Record<'Midterm' | 'Final' | 'Monthly' | 'Entrance', LocalizedTriplet> = {
  Midterm: { ps: 'څلورنیم میاشتنۍ ازموینه (۴۰)', fa: 'امتحان چهارونیم ماهه (۴۰)', en: 'Midterm Exam (40)' },
  Final: { ps: 'کلنۍ ازموینه (۶۰)', fa: 'امتحان سالانه (۶۰)', en: 'Final / Annual Exam (60)' },
  Monthly: { ps: 'میاشتنۍ ازموینه', fa: 'امتحان ماهوار', en: 'Monthly Exam' },
  Entrance: { ps: 'د شمولیت ازموینه', fa: 'امتحان شمولیت', en: 'Entrance Exam' },
};

export function getExamResultLabel(result: GradeResult | string, lang: Language): string {
  const entry = EXAM_RESULT_MAP[result as GradeResult];
  return entry ? pick(lang, entry) : result;
}

export function getFinalVerdictLabel(
  verdict: 'Pass' | 'Conditional' | 'Repeat' | 'Pending' | string,
  lang: Language,
): string {
  const entry = FINAL_VERDICT_MAP[verdict as 'Pass' | 'Conditional' | 'Repeat' | 'Pending'];
  return entry ? pick(lang, entry) : verdict;
}

export function getExamTypeLabel(
  examType: 'Midterm' | 'Final' | 'Monthly' | 'Entrance' | string,
  lang: Language,
): string {
  const entry = EXAM_TYPE_MAP[examType as 'Midterm' | 'Final' | 'Monthly' | 'Entrance'];
  return entry ? pick(lang, entry) : examType;
}

export function getAttendanceStatusLabel(status: AttendanceStatus | string, lang: Language): string {
  const entry = ATTENDANCE_STATUS_MAP[status as AttendanceStatus];
  return entry ? pick(lang, entry) : status;
}

const INVENTORY_CONDITION_MAP: Record<InventoryItem['Condition'], LocalizedTriplet> = {
  New: { ps: 'نوی', fa: 'جدید', en: 'New' },
  Good: { ps: 'ښه', fa: 'خوب', en: 'Good' },
  Fair: { ps: 'منځنی', fa: 'متوسط', en: 'Fair' },
  Damaged: { ps: 'خراب شوی', fa: 'خراب‌شده', en: 'Damaged' },
};

export function getInventoryConditionLabel(
  condition: InventoryItem['Condition'] | string,
  lang: Language,
): string {
  const entry = INVENTORY_CONDITION_MAP[condition as InventoryItem['Condition']];
  return entry ? pick(lang, entry) : condition;
}

const LIBRARY_BOOK_CONDITION_MAP: Record<'New' | 'Good' | 'Worn' | 'Damaged' | 'Lost', LocalizedTriplet> = {
  New: { ps: 'نوی', fa: 'جدید', en: 'New' },
  Good: { ps: 'ښه', fa: 'خوب', en: 'Good' },
  Worn: { ps: 'کارول شوی / زوړ', fa: 'کارکرده / کهنه', en: 'Worn' },
  Damaged: { ps: 'خراب شوی', fa: 'خراب‌شده', en: 'Damaged' },
  Lost: { ps: 'ورک شوی', fa: 'گم‌شده', en: 'Lost' },
};

export function getLibraryBookConditionLabel(condition: string, lang: Language): string {
  const entry = LIBRARY_BOOK_CONDITION_MAP[condition as keyof typeof LIBRARY_BOOK_CONDITION_MAP];
  return entry ? pick(lang, entry) : condition;
}

const LIBRARY_LOAN_STATUS_MAP: Record<'Borrowed' | 'Returned' | 'Overdue' | 'Lost', LocalizedTriplet> = {
  Borrowed: { ps: 'امانت / توزیع شوی', fa: 'امانت / توزیع‌شده', en: 'Borrowed' },
  Returned: { ps: 'بیرته راټول شوی', fa: 'برگشت داده شده', en: 'Returned' },
  Overdue: { ps: 'وخت تېر / ناوخته', fa: 'تاریخ گذشته', en: 'Overdue' },
  Lost: { ps: 'ورک شوی', fa: 'گم‌شده', en: 'Lost' },
};

export function getLibraryLoanStatusLabel(status: string, lang: Language): string {
  const entry = LIBRARY_LOAN_STATUS_MAP[status as keyof typeof LIBRARY_LOAN_STATUS_MAP];
  return entry ? pick(lang, entry) : status;
}

const DISTRIBUTION_STATUS_MAP: Record<'Distributed' | 'Partial' | 'Returned', LocalizedTriplet> = {
  Distributed: { ps: 'توزیع شوی', fa: 'توزیع‌شده', en: 'Distributed' },
  Partial: { ps: 'نیمګړی راټول', fa: 'برگشت جزئی', en: 'Partial' },
  Returned: { ps: 'بیرته راټول شوی', fa: 'برگشت داده شده', en: 'Returned' },
};

export function getDistributionStatusLabel(status: string, lang: Language): string {
  const entry = DISTRIBUTION_STATUS_MAP[status as keyof typeof DISTRIBUTION_STATUS_MAP];
  return entry ? pick(lang, entry) : status;
}

const PLAN_PERIOD_MAP: Record<'Annual' | 'Monthly', LocalizedTriplet> = {
  Annual: { ps: 'کلنی پلان', fa: 'پلان سالانه', en: 'Annual Plan' },
  Monthly: { ps: 'میاشتینی پلان', fa: 'پلان ماهوار', en: 'Monthly Plan' },
};

export function getPlanPeriodLabel(period: 'Annual' | 'Monthly' | string, lang: Language): string {
  const entry = PLAN_PERIOD_MAP[period as keyof typeof PLAN_PERIOD_MAP];
  return entry ? pick(lang, entry) : period;
}

const PLAN_STATUS_MAP: Record<'Planned' | 'InProgress' | 'Completed' | 'OnHold', LocalizedTriplet> = {
  Planned: { ps: 'پلان شوی', fa: 'پلان‌شده', en: 'Planned' },
  InProgress: { ps: 'په جریان کې', fa: 'در حال اجرا', en: 'In Progress' },
  Completed: { ps: 'بشپړ شوی', fa: 'تکمیل‌شده', en: 'Completed' },
  OnHold: { ps: 'ځنډول شوی', fa: 'متوقف / تعویق', en: 'On Hold' },
};

export function getPlanStatusLabel(status: string, lang: Language): string {
  const entry = PLAN_STATUS_MAP[status as keyof typeof PLAN_STATUS_MAP];
  return entry ? pick(lang, entry) : status;
}

const PRIORITY_MAP: Record<'High' | 'Medium' | 'Low', LocalizedTriplet> = {
  High: { ps: 'لوړ لومړیتوب', fa: 'اولویت بالا', en: 'High' },
  Medium: { ps: 'منځنی', fa: 'متوسط', en: 'Medium' },
  Low: { ps: 'ټیټ', fa: 'پایین', en: 'Low' },
};

export function getPriorityLabel(priority: string, lang: Language): string {
  const entry = PRIORITY_MAP[priority as keyof typeof PRIORITY_MAP];
  return entry ? pick(lang, entry) : priority;
}

const TASK_STATUS_MAP: Record<'Pending' | 'InProgress' | 'Completed' | 'Overdue', LocalizedTriplet> = {
  Pending: { ps: 'پاتې / په تمه', fa: 'در انتظار', en: 'Pending' },
  InProgress: { ps: 'په جریان کې', fa: 'در حال اجرا', en: 'In Progress' },
  Completed: { ps: 'بشپړ شوی', fa: 'تکمیل‌شده', en: 'Completed' },
  Overdue: { ps: 'وخت تېر / ناوخته', fa: 'تأخیرشده', en: 'Overdue' },
};

export function getTaskStatusLabel(status: string, lang: Language): string {
  const entry = TASK_STATUS_MAP[status as keyof typeof TASK_STATUS_MAP];
  return entry ? pick(lang, entry) : status;
}

export function getShamsiMonthLabel(month: number | undefined, lang: Language): string {
  if (!month || month < 1 || month > 12) return '—';
  const months = getShamsiMonths(lang);
  return months[month - 1] || '—';
}
