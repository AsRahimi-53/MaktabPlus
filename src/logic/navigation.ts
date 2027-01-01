import type { AppModuleKey, Language } from '../types/schema';
import {
  canAccessModule,
  canAccessSubTab,
  type EffectiveUserAccess,
} from './permissions';

export interface SubMenuItem {
  id: string;
  label: {
    ps: string;
    fa: string;
    en: string;
  };
}

export interface NavHistoryFrame {
  module: AppModuleKey;
  subTab?: string;
}

export const MODULE_SUBMENUS: Partial<Record<AppModuleKey, SubMenuItem[]>> = {
  school: [
    { id: 'profile', label: { ps: 'د مکتب / مدرسې پېژندنه', fa: 'مشخصات مکتب / مدرسه', en: 'School Profile' } },
    { id: 'years', label: { ps: 'تعلیمي کلونه', fa: 'سال‌های تعلیمی', en: 'Academic Years' } },
    { id: 'settings', label: { ps: 'سیستم تنظیمات', fa: 'تنظیمات سیستم', en: 'System Settings' } },
  ],
  personnel: [
    { id: 'directory', label: { ps: 'کارکوونکي او استادان', fa: 'کارمندان و اساتید', en: 'Personnel Directory' } },
    { id: 'positions', label: { ps: 'بستونه او تشکیلات', fa: 'بست‌ها و تشکیلات', en: 'Positions & Structure' } },
  ],
  classes: [
    { id: 'classSections', label: { ps: 'ټولګي او شعبې', fa: 'صنوف و شعبات', en: 'Classes & Sections' } },
    { id: 'subjects', label: { ps: 'مضامین', fa: 'مضامین', en: 'Subjects' } },
    { id: 'curriculum', label: { ps: 'د صنف نصاب', fa: 'نصاب صنف', en: 'Class Curriculum' } },
    { id: 'master', label: { ps: 'د ټولګیو اساسي ترتیب', fa: 'تنظیمات پایه صنوف', en: 'Master Setup' } },
  ],
  timetable: [
    { id: 'master', label: { ps: 'عمومي تقسیم اوقات', fa: 'تقسیم اوقات عمومی', en: 'Master Timetable' } },
    { id: 'class', label: { ps: 'د ټولګي تقسیم اوقات', fa: 'تقسیم اوقات صنف', en: 'Class Timetable' } },
    { id: 'teacher', label: { ps: 'د ښوونکي تقسیم اوقات', fa: 'تقسیم اوقات استاد', en: 'Teacher Timetable' } },
    { id: 'assignments', label: { ps: 'مضامین او ساعتونه', fa: 'مضامین و ساعات', en: 'Subject Assignments' } },
    { id: 'conflicts', label: { ps: 'تضادونه او چک', fa: 'تداخل‌ها و بررسی', en: 'Conflicts & Audit' } },
    { id: 'settings', label: { ps: 'د ساعتونو تنظیمات', fa: 'تنظیمات ساعات', en: 'Timetable Settings' } },
    { id: 'constraints', label: { ps: 'محدودیتونه', fa: 'محدودیت‌ها', en: 'Constraints' } },
    { id: 'versions', label: { ps: 'نسخې او تاریخچه', fa: 'نسخه‌ها', en: 'Versions' } },
  ],
  attendance: [
    { id: 'students', label: { ps: 'د زده‌کوونکو حاضري', fa: 'حاضری شاگردان', en: 'Student Attendance' } },
    { id: 'personnel', label: { ps: 'د کارکوونکو حاضري', fa: 'حاضری کارمندان', en: 'Personnel Attendance' } },
    { id: 'rules', label: { ps: 'د حاضري قوانین', fa: 'قوانین حاضری', en: 'Attendance Rules' } },
  ],
  exams: [
    { id: 'midterm', label: { ps: 'څلورنیم میاشتنۍ (۴۰)', fa: 'چهارونیم ماهه (۴۰)', en: 'Midterm (40)' } },
    { id: 'final', label: { ps: 'کلنۍ ازموینه (۶۰)', fa: 'امتحان سالانه (۶۰)', en: 'Final Exam (60)' } },
    {
      id: 'continuousEval',
      label: {
        ps: 'ارزونه، صنفي فعالیت او کورنۍ دنده',
        fa: 'ارزیابی، فعالیت صنفی و کارخانگی',
        en: 'Assessment, Activity & Homework',
      },
    },
    { id: 'finalResult', label: { ps: 'وروستۍ پایله (۱۰۰)', fa: 'نتیجه نهایی (۱۰۰)', en: 'Final Result (100)' } },
    { id: 'stats', label: { ps: 'عمومي احصایه او انفوګرافیک', fa: 'احصائیه و اینفوگرافیک', en: 'Statistics & Infographics' } },
    { id: 'promotion', label: { ps: 'ارتقا او راتلونکی کال', fa: 'ارتقا و سال آینده', en: 'Promotion' } },
    { id: 'exams', label: { ps: 'ازموینې او مهالویش', fa: 'امتحانات', en: 'Exams Schedule' } },
    { id: 'rules', label: { ps: 'د نمرو قوانین', fa: 'قوانین نمرات', en: 'Grade Rules' } },
    { id: 'audit', label: { ps: 'د بدلونونو تاریخچه', fa: 'تاریخچه تغییرات', en: 'Grade Changes' } },
  ],
  finance: [
    { id: 'income', label: { ps: 'عایدات', fa: 'عواید', en: 'Income' } },
    { id: 'expenses', label: { ps: 'مصارف', fa: 'مصارف', en: 'Expenses' } },
    { id: 'categories', label: { ps: 'مالي کټګورۍ', fa: 'دسته‌بندی مالی', en: 'Categories' } },
  ],
  inventory: [
    { id: 'items', label: { ps: 'د اجناسو لېست', fa: 'فهرست اجناس', en: 'Inventory Items' } },
    { id: 'receipts', label: { ps: 'رسید / جمع', fa: 'رسید / جمع', en: 'Receipts' } },
    { id: 'issues', label: { ps: 'حواله / وېش', fa: 'حواله / توزیع', en: 'Issues' } },
    { id: 'consumption', label: { ps: 'مصرف / استهلاک', fa: 'مصرف', en: 'Consumption' } },
    { id: 'depreciation', label: { ps: 'اسقاط / داغمه', fa: 'اسقاط / داغمه', en: 'Depreciation' } },
  ],
  library: [
    { id: 'books', label: { ps: 'کتابونه', fa: 'کتاب‌ها', en: 'Books Catalog' } },
    { id: 'circulation', label: { ps: 'امانت او بېرته سپارل', fa: 'امانت و بازگشت', en: 'Circulation' } },
    { id: 'reports', label: { ps: 'د کتابتون راپورونه', fa: 'گزارش‌های کتابخانه', en: 'Reports' } },
  ],
  textbooks: [
    { id: 'catalog', label: { ps: 'فهرست او موجودي', fa: 'فهرست و موجودی', en: 'Catalog & Stock' } },
    { id: 'distribution', label: { ps: 'وېش / توزیع', fa: 'توزیع', en: 'Distribution' } },
    { id: 'returns', label: { ps: 'بېرته راګرځول', fa: 'بازگشت', en: 'Returns' } },
    { id: 'reports', label: { ps: 'راپورونه او بیلانس', fa: 'گزارش‌ها و بیلانس', en: 'Reports & Balance' } },
  ],
  plans: [
    { id: 'annual', label: { ps: 'کلني پلانونه', fa: 'پلان‌های سالانه', en: 'Annual Plans' } },
    { id: 'monthly', label: { ps: 'میاشتني پلانونه', fa: 'پلان‌های ماهانه', en: 'Monthly Plans' } },
    { id: 'tasks', label: { ps: 'دندې او تعقیب', fa: 'وظایف و تعقیب', en: 'Tasks & Follow-up' } },
    { id: 'reports', label: { ps: 'د پلانونو راپورونه', fa: 'گزارش‌های پلان‌ها', en: 'Reports' } },
  ],
  correspondence: [
    { id: 'incoming', label: { ps: 'وارده مکتوبونه', fa: 'مکتوب‌های وارده', en: 'Incoming Letters' } },
    { id: 'outgoing', label: { ps: 'صادره مکتوبونه', fa: 'مکتوب‌های صادره', en: 'Outgoing Letters' } },
    { id: 'documents', label: { ps: 'نور اسناد او مصوبې', fa: 'سایر اسناد و مصوبات', en: 'Other Documents' } },
    { id: 'reports', label: { ps: 'راپورونه او تعقیب', fa: 'گزارش‌ها و تعقیب', en: 'Reports & Tracking' } },
  ],
  lessons: [
    { id: 'lessonPlan', label: { ps: 'ورځنی درسي پلان', fa: 'پلان درسی روزانه', en: 'Daily Lesson Plan' } },
    { id: 'questions', label: { ps: 'معیاري پوښتنې', fa: 'سوالات معیاری', en: 'Question Generator' } },
    { id: 'archive', label: { ps: 'آرشیف او مدیریت', fa: 'آرشیف و مدیریت', en: 'Archive & Saved' } },
  ],
  security: [
    { id: 'users', label: { ps: 'کاروونکي', fa: 'کاربران', en: 'Users' } },
    { id: 'roles', label: { ps: 'رولونه او صلاحیتونه', fa: 'نقش‌ها و صلاحیت‌ها', en: 'Roles & Permissions' } },
    { id: 'logs', label: { ps: 'د فعالیتونو تاریخچه', fa: 'تاریخچه فعالیت‌ها', en: 'Activity Logs' } },
  ],
  reports: [
    { id: 'comprehensive', label: { ps: 'جامع راپور', fa: 'گزارش جامع', en: 'Comprehensive' } },
    { id: 'students', label: { ps: 'د شاګردانو راپور', fa: 'گزارش شاگردان', en: 'Students' } },
    { id: 'personnel', label: { ps: 'د کارکوونکو راپور', fa: 'گزارش کارمندان', en: 'Personnel' } },
    { id: 'attendance', label: { ps: 'د حاضري راپور', fa: 'گزارش حاضری', en: 'Attendance' } },
    { id: 'exams', label: { ps: 'د ازموینو راپور', fa: 'گزارش امتحانات', en: 'Exams' } },
    { id: 'finance', label: { ps: 'مالي راپور', fa: 'گزارش مالی', en: 'Finance' } },
    { id: 'inventory_library', label: { ps: 'اجناس او کتابتون', fa: 'اجناس و کتابخانه', en: 'Inventory & Library' } },
  ],
};

export function getSubMenuLabel(item: SubMenuItem, lang: Language): string {
  return item.label[lang] || item.label.ps;
}

export function getVisibleModuleSubMenus(
  moduleKey: AppModuleKey,
  access?: Pick<EffectiveUserAccess, 'attendanceStudentsOnly' | 'allowedSubTabs'>,
): SubMenuItem[] {
  const all = MODULE_SUBMENUS[moduleKey] || [];
  if (!access) return all;
  return all.filter((item) => canAccessSubTab(access, moduleKey, item.id));
}

export function getDefaultSubTab(
  moduleKey: AppModuleKey,
  access?: Pick<EffectiveUserAccess, 'attendanceStudentsOnly' | 'allowedSubTabs'>,
): string | undefined {
  const list = getVisibleModuleSubMenus(moduleKey, access);
  return list[0]?.id;
}

export function normalizeNavFrame(
  frame: NavHistoryFrame,
  access?: EffectiveUserAccess,
): NavHistoryFrame {
  const subMenus = getVisibleModuleSubMenus(frame.module, access);
  if (subMenus.length === 0) {
    return { module: frame.module };
  }
  const hasSub = frame.subTab && subMenus.some((s) => s.id === frame.subTab);
  return {
    module: frame.module,
    subTab: hasSub ? frame.subTab : subMenus[0].id,
  };
}

export function isSameNavFrame(a: NavHistoryFrame, b: NavHistoryFrame): boolean {
  return a.module === b.module && (a.subTab || '') === (b.subTab || '');
}

export function pushNavFrame(
  stack: NavHistoryFrame[],
  next: NavHistoryFrame,
  access?: EffectiveUserAccess,
): NavHistoryFrame[] {
  if (access && !canAccessModule(access, next.module)) {
    return stack;
  }
  const normalized = normalizeNavFrame(next, access);
  const top = stack[stack.length - 1];
  if (top && isSameNavFrame(top, normalized)) {
    return stack;
  }
  return [...stack, normalized];
}

export function popNavFrame(stack: NavHistoryFrame[]): NavHistoryFrame[] {
  if (stack.length <= 1) return stack;
  return stack.slice(0, -1);
}

export function sanitizeNavStack(
  stack: NavHistoryFrame[],
  access: EffectiveUserAccess,
): NavHistoryFrame[] {
  const fallbackMod: AppModuleKey =
    (access.allowedModules[0] as AppModuleKey) || 'dashboard';
  const filtered = stack
    .filter((f) => canAccessModule(access, f.module))
    .map((f) => normalizeNavFrame(f, access));

  if (filtered.length === 0) {
    return [normalizeNavFrame({ module: fallbackMod }, access)];
  }
  // Deduplicate adjacent entries after normalization
  const deduped: NavHistoryFrame[] = [];
  for (const frame of filtered) {
    const prev = deduped[deduped.length - 1];
    if (!prev || !isSameNavFrame(prev, frame)) {
      deduped.push(frame);
    }
  }
  return deduped;
}
