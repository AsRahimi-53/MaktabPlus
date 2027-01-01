import type {
  AppDatabase,
  InventoryItem,
  Language,
  LibraryBook,
  Personnel,
  StationeryItem,
  Student,
  StudentAdmission,
  StudentEnrollment,
  StudentGuardian,
  StudentStatusHistory,
  Textbook,
  UserAccount,
} from '../types/schema';
import { formatClassSectionLabel } from './classLabels';
import { ensureHashedPassword } from './passwordSecurity';
import { dateToShamsiISO, ensureShamsiISO, todayShamsiDateTimeISO, todayShamsiISO } from '../utils/date';

export type ImportEntityKind =
  | 'personnel'
  | 'users'
  | 'students'
  | 'inventory'
  | 'libraryBooks'
  | 'textbooks'
  | 'stationery';

export interface LocalizedText {
  ps: string;
  fa: string;
  en: string;
}

export interface LocalizedCell {
  ps: string | number;
  fa: string | number;
  en: string | number;
}

export interface ImportColumnDef {
  key: string;
  required: boolean;
  headers: LocalizedText;
  aliases: string[];
  sample1: LocalizedCell;
  sample2: LocalizedCell;
  formatHint: LocalizedText;
}

export interface ImportSchemaDef {
  kind: ImportEntityKind;
  title: LocalizedText;
  sheetName: LocalizedText;
  filename: string;
  columns: ImportColumnDef[];
}

export interface ParsedImportRow<T = unknown> {
  rowNumber: number; // 1-based Excel row number (excluding header -> row 2, 3...)
  status: 'ready' | 'duplicate' | 'error';
  message?: string;
  displaySummary: string[];
  raw: Record<string, string>;
  payload?: T;
}

export interface ParsedImportResult<T = unknown> {
  kind: ImportEntityKind;
  totalRows: number;
  readyCount: number;
  duplicateCount: number;
  errorCount: number;
  rows: ParsedImportRow<T>[];
}

const PERSIAN_DIGIT_MAP: Record<string, string> = {
  '۰': '0',
  '۱': '1',
  '۲': '2',
  '۳': '3',
  '۴': '4',
  '۵': '5',
  '۶': '6',
  '۷': '7',
  '۸': '8',
  '۹': '9',
  '٠': '0',
  '١': '1',
  '٢': '2',
  '٣': '3',
  '٤': '4',
  '٥': '5',
  '٦': '6',
  '٧': '7',
  '٨': '8',
  '٩': '9',
};

export function normalizeDigits(value: unknown): string {
  if (value === null || value === undefined) return '';
  return String(value)
    .replace(/[۰-۹٠-٩]/g, (ch) => PERSIAN_DIGIT_MAP[ch] ?? ch)
    .trim();
}

export function normalizeHeaderName(header: string): string {
  return normalizeDigits(header)
    .replace(/[*＊()（）:：]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

export function parseNumberCell(value: unknown, fallback = 0): number {
  const cleaned = normalizeDigits(value).replace(/[,،\s]/g, '');
  if (!cleaned) return fallback;
  const parsed = Number(cleaned);
  return Number.isFinite(parsed) ? parsed : fallback;
}

export function parseExcelDateToShamsi(value: unknown, fallback = ''): string {
  if (value === null || value === undefined || value === '') return fallback;
  if (typeof value === 'number' && value > 20000 && value < 80000) {
    const utcMs = Math.round((value - 25569) * 86400 * 1000);
    return dateToShamsiISO(new Date(utcMs));
  }
  const str = normalizeDigits(value).replace(/\./g, '-');
  if (!str) return fallback;
  if (/^\d{5}$/.test(str)) {
    const serial = Number(str);
    if (serial > 20000 && serial < 80000) {
      const utcMs = Math.round((serial - 25569) * 86400 * 1000);
      return dateToShamsiISO(new Date(utcMs));
    }
  }
  return ensureShamsiISO(str);
}

function makeUid(prefix: string, idx: number, existingIds: Set<string>): string {
  let counter = idx + 1;
  let candidate = `${prefix}-imp-${Date.now().toString(36)}-${counter}`;
  while (existingIds.has(candidate)) {
    counter += 1;
    candidate = `${prefix}-imp-${Date.now().toString(36)}-${counter}`;
  }
  existingIds.add(candidate);
  return candidate;
}

function parseGender(val: string): 'Male' | 'Female' {
  const v = val.trim().toLowerCase();
  if (['female', 'f', 'ښځینه', 'زن', 'دختر', 'نجلۍ'].some((k) => v.includes(k))) {
    return 'Female';
  }
  return 'Male';
}

function parseTazkiraType(val: string): 'Electronic' | 'Paper' {
  const v = val.trim().toLowerCase();
  if (['paper', 'کاغذي', 'کاغذی', 'ورقی'].some((k) => v.includes(k))) {
    return 'Paper';
  }
  return 'Electronic';
}

function parsePersonnelType(val: string): Personnel['PersonnelType'] {
  const v = val.trim().toLowerCase();
  if (['mudarris', 'مدرس'].some((k) => v.includes(k))) return 'Mudarris';
  if (['admin', 'اداري', 'اداری', 'مدیریت'].some((k) => v.includes(k))) return 'Admin';
  if (['support', 'خدماتي', 'خدماتی', 'تحویلدار', 'معتمد'].some((k) => v.includes(k))) {
    return 'Support';
  }
  return 'Teacher';
}

function parseWorkShift(val: string): Personnel['WorkShift'] {
  const v = val.trim().toLowerCase();
  if (['afternoon', 'مازدیګر', 'عصر', 'بعدازظهر'].some((k) => v.includes(k))) {
    return 'Afternoon';
  }
  if (['fullday', 'full', 'بشپړ', 'تمام'].some((k) => v.includes(k))) {
    return 'FullDay';
  }
  return 'Morning';
}

function parsePersonnelStatus(val: string): Personnel['Status'] {
  const v = val.trim().toLowerCase();
  if (['onleave', 'leave', 'رخصت'].some((k) => v.includes(k))) return 'OnLeave';
  if (['transferred', 'تبدیل'].some((k) => v.includes(k))) return 'Transferred';
  if (['retired', 'تقاعد'].some((k) => v.includes(k))) return 'Retired';
  return 'Active';
}

function parseStudentStatus(val: string): Student['Status'] {
  const v = val.trim().toLowerCase();
  if (['suspended', 'تعلیق'].some((k) => v.includes(k))) return 'Suspended';
  if (['graduated', 'فارغ'].some((k) => v.includes(k))) return 'Graduated';
  if (['transferred', 'تبدیل'].some((k) => v.includes(k))) return 'Transferred';
  if (['dropped', 'منفک', 'ترک'].some((k) => v.includes(k))) return 'Dropped';
  return 'Active';
}

function parseInventoryCondition(val: string): InventoryItem['Condition'] {
  const v = val.trim().toLowerCase();
  if (['good', 'ښه', 'خوب'].some((k) => v.includes(k))) return 'Good';
  if (['fair', 'منځنی', 'متوسط'].some((k) => v.includes(k))) return 'Fair';
  if (['damaged', 'خراب', 'فرسوده'].some((k) => v.includes(k))) return 'Damaged';
  return 'New';
}

function parseLibraryCondition(val: string): LibraryBook['Condition'] {
  const v = val.trim().toLowerCase();
  if (['good', 'ښه', 'خوب'].some((k) => v.includes(k))) return 'Good';
  if (['worn', 'زوړ', 'کارول', 'کارکرده', 'کهنه'].some((k) => v.includes(k))) return 'Worn';
  if (['damaged', 'خراب'].some((k) => v.includes(k))) return 'Damaged';
  return 'New';
}

function parseBoolCell(val: string, fallback = true): boolean {
  const v = val.trim().toLowerCase();
  if (!v) return fallback;
  if (['false', 'no', '0', 'نه', 'خیر', 'غیرفعال', 'inactive'].some((k) => v === k || v.includes(k))) {
    return false;
  }
  return true;
}

export const IMPORT_SCHEMAS: Record<ImportEntityKind, ImportSchemaDef> = {
  personnel: {
    kind: 'personnel',
    title: {
      ps: 'د کارکوونکو او استادانو اکسل واردول',
      fa: 'وارد کردن اکسل کارمندان و اساتید',
      en: 'Import Personnel & Teachers from Excel',
    },
    sheetName: {
      ps: 'کارکوونکي',
      fa: 'کارمندان',
      en: 'Personnel',
    },
    filename: 'personnel-import-template',
    columns: [
      {
        key: 'PersonnelCode',
        required: false,
        headers: { ps: 'کوډ', fa: 'کد', en: 'PersonnelCode' },
        aliases: ['personnelcode', 'code', 'empcode', 'کوډ', 'کد', 'کود', 'شماره کارمند'],
        sample1: { ps: 'EMP-201', fa: 'EMP-201', en: 'EMP-201' },
        sample2: { ps: 'EMP-202', fa: 'EMP-202', en: 'EMP-202' },
        formatHint: {
          ps: 'اختیاري (که خالي وي اتومات جوړېږي)، لکه EMP-201',
          fa: 'اختیاری (در صورت خالی بودن اتومات ساخته می‌شود)',
          en: 'Optional unique code (auto-generated if empty)',
        },
      },
      {
        key: 'FirstName',
        required: true,
        headers: { ps: 'نوم*', fa: 'نام*', en: 'FirstName*' },
        aliases: ['firstname', 'name', 'نوم', 'نام', 'اسم'],
        sample1: { ps: 'قاري محمد نبي', fa: 'قاری محمد نبی', en: 'Qari Mohammad Nabi' },
        sample2: { ps: 'سمیع الله', fa: 'سمیع الله', en: 'Samiullah' },
        formatHint: { ps: 'لازمي متن', fa: 'متن الزامی', en: 'Required text' },
      },
      {
        key: 'FatherName',
        required: true,
        headers: { ps: 'د پلار نوم*', fa: 'نام پدر*', en: 'FatherName*' },
        aliases: ['fathername', 'د پلار نوم', 'پلار نوم', 'نام پدر', 'ولد'],
        sample1: { ps: 'عبدالواحد', fa: 'عبدالواحد', en: 'Abdul Wahid' },
        sample2: { ps: 'حبیب الله', fa: 'حبیب الله', en: 'Habibullah' },
        formatHint: { ps: 'لازمي متن', fa: 'متن الزامی', en: 'Required text' },
      },
      {
        key: 'GrandfatherName',
        required: false,
        headers: { ps: 'د نیکه نوم', fa: 'نام پدرکلان', en: 'GrandfatherName' },
        aliases: ['grandfathername', 'د نیکه نوم', 'نیکه نوم', 'نام پدرکلان', 'ولدیت'],
        sample1: { ps: 'محمد گل', fa: 'محمد گل', en: 'Mohammad Gul' },
        sample2: { ps: 'غلام سرور', fa: 'غلام سرور', en: 'Ghulam Sarwar' },
        formatHint: { ps: 'اختیاري متن', fa: 'متن اختیاری', en: 'Optional text' },
      },
      {
        key: 'Gender',
        required: false,
        headers: { ps: 'جنس', fa: 'جنسیت', en: 'Gender' },
        aliases: ['gender', 'جنس', 'جنسیت'],
        sample1: { ps: 'نارینه', fa: 'مرد', en: 'Male' },
        sample2: { ps: 'نارینه', fa: 'مرد', en: 'Male' },
        formatHint: { ps: 'نارینه / ښځینه (یا Male / Female)', fa: 'مرد / زن (یا Male / Female)', en: 'Male / Female' },
      },
      {
        key: 'TazkiraType',
        required: false,
        headers: { ps: 'د تذکرې ډول', fa: 'نوع تذکره', en: 'TazkiraType' },
        aliases: ['tazkiratype', 'د تذکرې ډول', 'تذکرې ډول', 'نوع تذکره'],
        sample1: { ps: 'برېښنايي', fa: 'الکترونیکی', en: 'Electronic' },
        sample2: { ps: 'کاغذي', fa: 'کاغذی', en: 'Paper' },
        formatHint: { ps: 'برېښنايي / کاغذي', fa: 'الکترونیکی / کاغذی', en: 'Electronic / Paper' },
      },
      {
        key: 'TazkiraNumber',
        required: false,
        headers: { ps: 'د تذکرې شمېره', fa: 'شماره تذکره', en: 'TazkiraNumber' },
        aliases: ['tazkiranumber', 'tazkira', 'د تذکرې شمېره', 'تذکره', 'شماره تذکره'],
        sample1: { ps: '1401-0402-88211', fa: '1401-0402-88211', en: '1401-0402-88211' },
        sample2: { ps: '884120', fa: '884120', en: '884120' },
        formatHint: { ps: 'د تذکرې شمېره', fa: 'شماره تذکره', en: 'ID / Tazkira number' },
      },
      {
        key: 'PersonnelType',
        required: false,
        headers: { ps: 'د دندې ډول', fa: 'نوع وظیفه', en: 'PersonnelType' },
        aliases: ['personneltype', 'type', 'د دندې ډول', 'دنده ډول', 'نوع وظیفه'],
        sample1: { ps: 'مدرس', fa: 'مدرس', en: 'Mudarris' },
        sample2: { ps: 'ښوونکی', fa: 'معلم', en: 'Teacher' },
        formatHint: { ps: 'ښوونکی / مدرس / اداري / خدماتي', fa: 'معلم / مدرس / اداری / خدماتی', en: 'Teacher / Mudarris / Admin / Support' },
      },
      {
        key: 'EducationLevel',
        required: false,
        headers: { ps: 'تحصیلات', fa: 'سطح تحصیلات', en: 'EducationLevel' },
        aliases: ['educationlevel', 'education', 'تحصیلات', 'سطح تحصیلات', 'زده کړې'],
        sample1: { ps: 'ماستر', fa: 'ماستر', en: 'Masters' },
        sample2: { ps: 'لیسانس', fa: 'لیسانس', en: 'Bachelors' },
        formatHint: { ps: 'لکه لیسانس، ماستر، عالمیه', fa: 'مثلا لیسانس، ماستر، عالمیه', en: 'e.g. Bachelors, Masters' },
      },
      {
        key: 'FieldOfStudy',
        required: false,
        headers: { ps: 'رشته', fa: 'رشته تحصیلی', en: 'FieldOfStudy' },
        aliases: ['fieldofstudy', 'field', 'رشته', 'رشته تحصیلی'],
        sample1: { ps: 'تفسیر او حدیث', fa: 'تفسیر و حدیث', en: 'Tafsir & Hadith' },
        sample2: { ps: 'ریاضي', fa: 'ریاضی', en: 'Mathematics' },
        formatHint: { ps: 'تحصیلي رشته', fa: 'رشته تحصیلی', en: 'Study field' },
      },
      {
        key: 'BastCode',
        required: false,
        headers: { ps: 'بست', fa: 'کد بست', en: 'BastCode' },
        aliases: ['bastcode', 'bast', 'بست', 'کد بست', 'کود بست'],
        sample1: { ps: 'بست ۳', fa: 'بست ۳', en: 'Bast 3' },
        sample2: { ps: 'بست ۴', fa: 'بست ۴', en: 'Bast 4' },
        formatHint: { ps: 'لکه بست ۳ یا بست ۴', fa: 'مثلا بست ۳ یا بست ۴', en: 'e.g. Bast 3' },
      },
      {
        key: 'Qadam',
        required: false,
        headers: { ps: 'قدم', fa: 'قدم', en: 'Qadam' },
        aliases: ['qadam', 'قدم'],
        sample1: { ps: 'قدم ۲', fa: 'قدم ۲', en: 'Qadam 2' },
        sample2: { ps: 'قدم ۱', fa: 'قدم ۱', en: 'Qadam 1' },
        formatHint: { ps: 'لکه قدم ۱، قدم ۲', fa: 'مثلا قدم ۱، قدم ۲', en: 'e.g. Qadam 1' },
      },
      {
        key: 'AppointmentDate',
        required: false,
        headers: { ps: 'د تقرر نېټه', fa: 'تاریخ تقرر', en: 'AppointmentDate' },
        aliases: ['appointmentdate', 'د تقرر نېټه', 'تقرر نېټه', 'تاریخ تقرر'],
        sample1: { ps: '1405-01-15', fa: '1405-01-15', en: '1405-01-15' },
        sample2: { ps: '1404-06-01', fa: '1404-06-01', en: '1404-06-01' },
        formatHint: { ps: 'هجري شمسي نېټه (YYYY-MM-DD)', fa: 'تاریخ هجری شمسی (YYYY-MM-DD)', en: 'Date (YYYY-MM-DD)' },
      },
      {
        key: 'WeeklyTeachingHours',
        required: false,
        headers: { ps: 'هفته وار ساعتونه', fa: 'ساعات هفته‌وار', en: 'WeeklyHours' },
        aliases: ['weeklyteachinghours', 'weeklyhours', 'hours', 'هفته وار ساعتونه', 'ساعات هفته‌وار', 'ساعتونه'],
        sample1: { ps: 18, fa: 18, en: 18 },
        sample2: { ps: 20, fa: 20, en: 20 },
        formatHint: { ps: 'عدد (پیش‌فرض ۱۸)', fa: 'عدد (پیش‌فرض ۱۸)', en: 'Numeric hours (default 18)' },
      },
      {
        key: 'WorkShift',
        required: false,
        headers: { ps: 'کاري شفت', fa: 'شفت کاری', en: 'WorkShift' },
        aliases: ['workshift', 'shift', 'کاري شفت', 'شفت کاری', 'شفت'],
        sample1: { ps: 'سهار', fa: 'صبح', en: 'Morning' },
        sample2: { ps: 'مازدیګر', fa: 'عصر', en: 'Afternoon' },
        formatHint: { ps: 'سهار / مازدیګر / بشپړه ورځ', fa: 'صبح / عصر / تمام روز', en: 'Morning / Afternoon / FullDay' },
      },
      {
        key: 'Status',
        required: false,
        headers: { ps: 'حالت', fa: 'وضعیت', en: 'Status' },
        aliases: ['status', 'حالت', 'وضعیت'],
        sample1: { ps: 'فعال', fa: 'فعال', en: 'Active' },
        sample2: { ps: 'فعال', fa: 'فعال', en: 'Active' },
        formatHint: { ps: 'فعال / رخصت / تبدیل شوی / تقاعد', fa: 'فعال / رخصت / تبدیل‌شده / متقاعد', en: 'Active / OnLeave / Transferred / Retired' },
      },
    ],
  },

  users: {
    kind: 'users',
    title: {
      ps: 'د کاروونکو اکسل واردول',
      fa: 'وارد کردن اکسل کاربران',
      en: 'Import System Users from Excel',
    },
    sheetName: {
      ps: 'کاروونکي',
      fa: 'کاربران',
      en: 'Users',
    },
    filename: 'users-import-template',
    columns: [
      {
        key: 'Username',
        required: true,
        headers: { ps: 'کارن نوم*', fa: 'نام کاربری*', en: 'Username*' },
        aliases: ['username', 'user', 'کارن نوم', 'نام کاربری', 'اسم کاربر'],
        sample1: { ps: 'ustad.ahmad', fa: 'ustad.ahmad', en: 'ustad.ahmad' },
        sample2: { ps: 'finance.ali', fa: 'finance.ali', en: 'finance.ali' },
        formatHint: { ps: 'لازمي او بې ساری (لکه ustad.ahmad)', fa: 'الزامی و یکتا', en: 'Required unique username' },
      },
      {
        key: 'Password',
        required: true,
        headers: { ps: 'پټنوم*', fa: 'رمز عبور*', en: 'Password*' },
        aliases: ['password', 'passwordhash', 'pass', 'پټنوم', 'رمز عبور', 'رمز', 'پاسورډ'],
        sample1: { ps: 'Pass@1405', fa: 'Pass@1405', en: 'Pass@1405' },
        sample2: { ps: 'Fin@1405', fa: 'Fin@1405', en: 'Fin@1405' },
        formatHint: { ps: 'لازمي پټنوم', fa: 'رمز عبور الزامی', en: 'Required password' },
      },
      {
        key: 'RoleName',
        required: false,
        headers: { ps: 'رول / صلاحیت', fa: 'نقش / صلاحیت', en: 'Role' },
        aliases: ['rolename', 'role', 'رول', 'رول صلاحیت', 'نقش', 'نقش صلاحیت'],
        sample1: { ps: 'استاد / مدرس', fa: 'استاد / مدرس', en: 'Teacher' },
        sample2: { ps: 'مالي او تحویلدار', fa: 'مالی و تحویلدار', en: 'Finance' },
        formatHint: { ps: 'مدیر / استاد / مالي', fa: 'مدیر / استاد / مالی', en: 'Admin / Teacher / Finance' },
      },
      {
        key: 'PersonnelCode',
        required: false,
        headers: { ps: 'د کارکوونکي کوډ یا نوم', fa: 'کد یا نام کارمند', en: 'PersonnelCode' },
        aliases: ['personnelcode', 'personnel', 'د کارکوونکي کوډ یا نوم', 'کارکوونکی', 'کد کارمند', 'کارمند'],
        sample1: { ps: 'EMP-102', fa: 'EMP-102', en: 'EMP-102' },
        sample2: { ps: 'EMP-104', fa: 'EMP-104', en: 'EMP-104' },
        formatHint: { ps: 'اختیاري (د کارکوونکي کوډ لکه EMP-102)', fa: 'اختیاری (کد کارمند)', en: 'Optional matching PersonnelCode' },
      },
      {
        key: 'IsActive',
        required: false,
        headers: { ps: 'فعال حالت', fa: 'وضعیت فعال', en: 'IsActive' },
        aliases: ['isactive', 'active', 'فعال حالت', 'وضعیت فعال', 'حالت', 'وضعیت'],
        sample1: { ps: 'هو', fa: 'فعال', en: 'Yes' },
        sample2: { ps: 'هو', fa: 'فعال', en: 'Yes' },
        formatHint: { ps: 'هو / نه (یا Yes / No)', fa: 'فعال / غیرفعال (یا Yes / No)', en: 'Yes / No' },
      },
    ],
  },

  students: {
    kind: 'students',
    title: {
      ps: 'د زده کوونکو اکسل واردول',
      fa: 'وارد کردن اکسل شاگردان',
      en: 'Import Students from Excel',
    },
    sheetName: {
      ps: 'زده کوونکي',
      fa: 'شاگردان',
      en: 'Students',
    },
    filename: 'students-import-template',
    columns: [
      {
        key: 'StudentCode',
        required: false,
        headers: { ps: 'د شاګرد کوډ', fa: 'کد شاگرد', en: 'StudentCode' },
        aliases: ['studentcode', 'code', 'د شاګرد کوډ', 'شاګرد کوډ', 'کوډ', 'کد شاگرد', 'کد', 'اساس'],
        sample1: { ps: 'STU-1405-201', fa: 'STU-1405-201', en: 'STU-1405-201' },
        sample2: { ps: 'STU-1405-202', fa: 'STU-1405-202', en: 'STU-1405-202' },
        formatHint: {
          ps: 'اختیاري (که خالي وي اتومات جوړېږي)، لکه STU-1405-201',
          fa: 'اختیاری (در صورت خالی بودن اتومات ساخته می‌شود)',
          en: 'Optional unique student code',
        },
      },
      {
        key: 'FirstName',
        required: true,
        headers: { ps: 'نوم*', fa: 'نام*', en: 'FirstName*' },
        aliases: ['firstname', 'name', 'نوم', 'نام', 'اسم'],
        sample1: { ps: 'بلال احمد', fa: 'بلال احمد', en: 'Bilal Ahmad' },
        sample2: { ps: 'انس رحیمي', fa: 'انس رحیمی', en: 'Anas Rahimi' },
        formatHint: { ps: 'لازمي متن', fa: 'متن الزامی', en: 'Required text' },
      },
      {
        key: 'FatherName',
        required: true,
        headers: { ps: 'د پلار نوم*', fa: 'نام پدر*', en: 'FatherName*' },
        aliases: ['fathername', 'د پلار نوم', 'پلار نوم', 'نام پدر', 'ولد'],
        sample1: { ps: 'عتیق الله', fa: 'عتیق الله', en: 'Atiqullah' },
        sample2: { ps: 'نصیر احمد', fa: 'نصیر احمد', en: 'Nasir Ahmad' },
        formatHint: { ps: 'لازمي متن', fa: 'متن الزامی', en: 'Required text' },
      },
      {
        key: 'GrandfatherName',
        required: false,
        headers: { ps: 'د نیکه نوم', fa: 'نام پدرکلان', en: 'GrandfatherName' },
        aliases: ['grandfathername', 'د نیکه نوم', 'نام پدرکلان', 'ولدیت'],
        sample1: { ps: 'حاجي کریم', fa: 'حاجی کریم', en: 'Haji Karim' },
        sample2: { ps: 'گل محمد', fa: 'گل محمد', en: 'Gul Mohammad' },
        formatHint: { ps: 'اختیاري متن', fa: 'متن اختیاری', en: 'Optional text' },
      },
      {
        key: 'Gender',
        required: false,
        headers: { ps: 'جنس', fa: 'جنسیت', en: 'Gender' },
        aliases: ['gender', 'جنس', 'جنسیت'],
        sample1: { ps: 'نارینه', fa: 'مرد', en: 'Male' },
        sample2: { ps: 'نارینه', fa: 'مرد', en: 'Male' },
        formatHint: { ps: 'نارینه / ښځینه', fa: 'مرد / زن', en: 'Male / Female' },
      },
      {
        key: 'BirthDate',
        required: false,
        headers: { ps: 'د زېږون نېټه', fa: 'تاریخ تولد', en: 'BirthDate' },
        aliases: ['birthdate', 'dob', 'د زېږون نېټه', 'تاریخ تولد'],
        sample1: { ps: '1392-03-15', fa: '1392-03-15', en: '1392-03-15' },
        sample2: { ps: '1391-07-20', fa: '1391-07-20', en: '1391-07-20' },
        formatHint: { ps: 'هجري شمسي نېټه (YYYY-MM-DD)', fa: 'تاریخ هجری شمسی (YYYY-MM-DD)', en: 'YYYY-MM-DD' },
      },
      {
        key: 'Province',
        required: false,
        headers: { ps: 'ولایت', fa: 'ولایت', en: 'Province' },
        aliases: ['province', 'ولایت'],
        sample1: { ps: 'کابل', fa: 'کابل', en: 'Kabul' },
        sample2: { ps: 'ننګرهار', fa: 'ننگرهار', en: 'Nangarhar' },
        formatHint: { ps: 'د ولایت نوم', fa: 'نام ولایت', en: 'Province name' },
      },
      {
        key: 'District',
        required: false,
        headers: { ps: 'ولسوالۍ / ناحیه', fa: 'ولسوالی / ناحیه', en: 'District' },
        aliases: ['district', 'ولسوالۍ ناحیه', 'ولسوالۍ', 'ولسوالی ناحیه', 'ناحیه'],
        sample1: { ps: 'ناحیه ۵', fa: 'ناحیه ۵', en: 'District 5' },
        sample2: { ps: 'بهسود', fa: 'بهسود', en: 'Behsud' },
        formatHint: { ps: 'اختیاري', fa: 'اختیاری', en: 'Optional' },
      },
      {
        key: 'TazkiraNumber',
        required: false,
        headers: { ps: 'د تذکرې شمېره', fa: 'شماره تذکره', en: 'TazkiraNumber' },
        aliases: ['tazkiranumber', 'tazkira', 'د تذکرې شمېره', 'شماره تذکره', 'تذکره'],
        sample1: { ps: '1400-0912-33412', fa: '1400-0912-33412', en: '1400-0912-33412' },
        sample2: { ps: '774129', fa: '774129', en: '774129' },
        formatHint: { ps: 'د تذکرې شمېره', fa: 'شماره تذکره', en: 'Tazkira number' },
      },
      {
        key: 'ContactPhone',
        required: false,
        headers: { ps: 'تلیفون', fa: 'تلفن', en: 'Phone' },
        aliases: ['contactphone', 'phone', 'تلیفون', 'تلفن', 'شماره تماس', 'موبایل'],
        sample1: { ps: '0700112233', fa: '0700112233', en: '0700112233' },
        sample2: { ps: '0786445566', fa: '0786445566', en: '0786445566' },
        formatHint: { ps: 'د اړیکې شمېره', fa: 'شماره تماس', en: 'Phone number' },
      },
      {
        key: 'ClassName',
        required: false,
        headers: { ps: 'ټولګی', fa: 'صنف', en: 'Class' },
        aliases: ['classname', 'class', 'classsection', 'ټولګی', 'صنف'],
        sample1: { ps: 'اووم ټولګی (الف)', fa: 'اووم ټولګی (الف)', en: 'اووم ټولګی (الف)' },
        sample2: { ps: 'اتم ټولګی (الف)', fa: 'اتم ټولګی (الف)', en: 'اتم ټولګی (الف)' },
        formatHint: { ps: 'د فعال تعلیمي کال د ټولګي نوم', fa: 'نام صنف در سال تعلیمی جاری', en: 'Class section name' },
      },
      {
        key: 'GuardianName',
        required: false,
        headers: { ps: 'د ولي / سرپرست نوم', fa: 'نام ولی / سرپرست', en: 'GuardianName' },
        aliases: ['guardianname', 'guardian', 'د ولي سرپرست نوم', 'سرپرست', 'نام ولی سرپرست', 'ولی'],
        sample1: { ps: 'عتیق الله', fa: 'عتیق الله', en: 'Atiqullah' },
        sample2: { ps: 'نصیر احمد', fa: 'نصیر احمد', en: 'Nasir Ahmad' },
        formatHint: { ps: 'اختیاري', fa: 'اختیاری', en: 'Optional' },
      },
      {
        key: 'GuardianPhone',
        required: false,
        headers: { ps: 'د سرپرست تلیفون', fa: 'تلفن سرپرست', en: 'GuardianPhone' },
        aliases: ['guardianphone', 'د سرپرست تلیفون', 'تلفن سرپرست'],
        sample1: { ps: '0700112233', fa: '0700112233', en: '0700112233' },
        sample2: { ps: '0786445566', fa: '0786445566', en: '0786445566' },
        formatHint: { ps: 'اختیاري', fa: 'اختیاری', en: 'Optional' },
      },
      {
        key: 'AdmissionDate',
        required: false,
        headers: { ps: 'د شمولیت نېټه', fa: 'تاریخ شمولیت', en: 'AdmissionDate' },
        aliases: ['admissiondate', 'د شمولیت نېټه', 'تاریخ شمولیت'],
        sample1: { ps: '1405-01-05', fa: '1405-01-05', en: '1405-01-05' },
        sample2: { ps: '1405-01-06', fa: '1405-01-06', en: '1405-01-06' },
        formatHint: { ps: 'YYYY-MM-DD', fa: 'YYYY-MM-DD', en: 'YYYY-MM-DD' },
      },
      {
        key: 'Status',
        required: false,
        headers: { ps: 'حالت', fa: 'وضعیت', en: 'Status' },
        aliases: ['status', 'حالت', 'وضعیت'],
        sample1: { ps: 'فعال', fa: 'فعال', en: 'Active' },
        sample2: { ps: 'فعال', fa: 'فعال', en: 'Active' },
        formatHint: { ps: 'فعال / تعلیق / فارغ / تبدیل شوی / منفک', fa: 'فعال / تعلیق / فارغ / تبدیل / منفک', en: 'Active / Suspended / Graduated / Transferred / Dropped' },
      },
    ],
  },

  inventory: {
    kind: 'inventory',
    title: {
      ps: 'د ګدام اجناسو اکسل واردول',
      fa: 'وارد کردن اکسل اجناس تحویلخانه',
      en: 'Import Inventory Items from Excel',
    },
    sheetName: {
      ps: 'اجناس',
      fa: 'اجناس',
      en: 'Inventory',
    },
    filename: 'inventory-import-template',
    columns: [
      {
        key: 'Code',
        required: false,
        headers: { ps: 'کوډ', fa: 'کود', en: 'Code' },
        aliases: ['code', 'itemcode', 'کوډ', 'کد', 'کود'],
        sample1: { ps: 'AST-501', fa: 'AST-501', en: 'AST-501' },
        sample2: { ps: 'AST-502', fa: 'AST-502', en: 'AST-502' },
        formatHint: { ps: 'اختیاري بې ساری کوډ', fa: 'کود اختیاری یکتا', en: 'Optional unique code' },
      },
      {
        key: 'Name',
        required: true,
        headers: { ps: 'د جنس نوم*', fa: 'نام جنس*', en: 'Name*' },
        aliases: ['name', 'itemname', 'د جنس نوم', 'جنس', 'نام جنس', 'نوم'],
        sample1: { ps: 'د درس تخته (وایت‌بورډ)', fa: 'تخته سفید درسی', en: 'Classroom Whiteboard' },
        sample2: { ps: 'د شاګرد میز او چوکۍ', fa: 'میز و چوکی شاگرد', en: 'Student Desk & Chair' },
        formatHint: { ps: 'لازمي متن', fa: 'متن الزامی', en: 'Required text' },
      },
      {
        key: 'Category',
        required: false,
        headers: { ps: 'کټګوري', fa: 'کتگوری', en: 'Category' },
        aliases: ['category', 'کټګوري', 'کتگوری', 'ډول'],
        sample1: { ps: 'تدریسي وسایل', fa: 'وسایل درسی', en: 'Teaching Equipment' },
        sample2: { ps: 'فرنیچر', fa: 'فرنیچر', en: 'Furniture' },
        formatHint: { ps: 'د جنس کټګوري', fa: 'کتگوری جنس', en: 'Category' },
      },
      {
        key: 'Unit',
        required: false,
        headers: { ps: 'واحد', fa: 'واحد', en: 'Unit' },
        aliases: ['unit', 'واحد'],
        sample1: { ps: 'تخته', fa: 'تخته', en: 'Piece' },
        sample2: { ps: 'جوره', fa: 'جوره', en: 'Set' },
        formatHint: { ps: 'لکه عدد، بسته، جوره', fa: 'مثلا عدد، بسته، جوره', en: 'e.g. Piece, Box, Set' },
      },
      {
        key: 'CurrentQuantity',
        required: true,
        headers: { ps: 'تعداد / موجودي*', fa: 'تعداد / موجودی*', en: 'Quantity*' },
        aliases: ['currentquantity', 'quantity', 'qty', 'تعداد موجودي', 'تعداد', 'موجودي', 'موجودی', 'تعداد موجودی'],
        sample1: { ps: 12, fa: 12, en: 12 },
        sample2: { ps: 40, fa: 40, en: 40 },
        formatHint: { ps: 'مثبت عدد (۰ یا زیات)', fa: 'عدد مثبت', en: 'Number >= 0' },
      },
      {
        key: 'UnitPrice',
        required: false,
        headers: { ps: 'فی واحد قیمت', fa: 'قیمت فی واحد', en: 'UnitPrice' },
        aliases: ['unitprice', 'price', 'فی واحد قیمت', 'قیمت', 'قیمت فی واحد'],
        sample1: { ps: 3200, fa: 3200, en: 3200 },
        sample2: { ps: 2400, fa: 2400, en: 2400 },
        formatHint: { ps: 'په افغانۍ قیمت', fa: 'قیمت به افغانی', en: 'Unit price' },
      },
      {
        key: 'Condition',
        required: false,
        headers: { ps: 'حالت', fa: 'وضعیت', en: 'Condition' },
        aliases: ['condition', 'status', 'حالت', 'وضعیت'],
        sample1: { ps: 'نوی', fa: 'جدید', en: 'New' },
        sample2: { ps: 'ښه', fa: 'خوب', en: 'Good' },
        formatHint: { ps: 'نوی / ښه / منځنی / خراب شوی', fa: 'جدید / خوب / متوسط / خراب‌شده', en: 'New / Good / Fair / Damaged' },
      },
      {
        key: 'Notes',
        required: false,
        headers: { ps: 'ملاحظات', fa: 'ملاحظات', en: 'Notes' },
        aliases: ['notes', 'note', 'ملاحظات', 'یادونه'],
        sample1: { ps: 'د اووم ټولګي لپاره', fa: 'برای صنف هفتم', en: 'For Grade 7' },
        sample2: { ps: 'د نوي تعمیر سامان', fa: 'وسایل تعمیر جدید', en: 'New wing equipment' },
        formatHint: { ps: 'اختیاري', fa: 'اختیاری', en: 'Optional' },
      },
    ],
  },

  libraryBooks: {
    kind: 'libraryBooks',
    title: {
      ps: 'د عمومي کتابتون کتابونو اکسل واردول',
      fa: 'وارد کردن اکسل کتاب‌های کتابخانه عمومی',
      en: 'Import Library Books from Excel',
    },
    sheetName: {
      ps: 'عمومي کتابونه',
      fa: 'کتابخانه عمومی',
      en: 'LibraryBooks',
    },
    filename: 'library-books-import-template',
    columns: [
      {
        key: 'Code',
        required: false,
        headers: { ps: 'د کتاب کوډ', fa: 'کود کتاب', en: 'Code' },
        aliases: ['code', 'bookcode', 'د کتاب کوډ', 'کوډ', 'کود کتاب', 'کود', 'کد'],
        sample1: { ps: 'LIB-301', fa: 'LIB-301', en: 'LIB-301' },
        sample2: { ps: 'LIB-302', fa: 'LIB-302', en: 'LIB-302' },
        formatHint: { ps: 'اختیاري بې ساری کوډ', fa: 'کود اختیاری یکتا', en: 'Optional unique code' },
      },
      {
        key: 'Title',
        required: true,
        headers: { ps: 'د کتاب سرلیک*', fa: 'عنوان کتاب*', en: 'Title*' },
        aliases: ['title', 'bookname', 'name', 'د کتاب سرلیک', 'سرلیک', 'عنوان کتاب', 'عنوان', 'نام کتاب'],
        sample1: { ps: 'صحیح البخاري (مترجم)', fa: 'صحیح البخاری (ترجمه)', en: 'Sahih Al-Bukhari' },
        sample2: { ps: 'پښتو ادبیاتو تاریخ', fa: 'تاریخ ادبیات دری', en: 'History of Literature' },
        formatHint: { ps: 'لازمي متن', fa: 'متن الزامی', en: 'Required title' },
      },
      {
        key: 'Author',
        required: false,
        headers: { ps: 'لیکوال', fa: 'نویسنده', en: 'Author' },
        aliases: ['author', 'لیکوال', 'نویسنده', 'مولف'],
        sample1: { ps: 'امام محمد بن اسماعیل بخاري', fa: 'امام بخاری', en: 'Imam Al-Bukhari' },
        sample2: { ps: 'پوهاند عبدالحی حبیبي', fa: 'استاد خلیل‌الله خلیلی', en: 'Prof. Habibi' },
        formatHint: { ps: 'د لیکوال نوم', fa: 'نام نویسنده', en: 'Author name' },
      },
      {
        key: 'Category',
        required: false,
        headers: { ps: 'کټګوري / موضوع', fa: 'کتگوری / موضوع', en: 'Category' },
        aliases: ['category', 'subject', 'کټګوري موضوع', 'کټګوري', 'موضوع', 'کتگوری موضوع', 'کتگوری'],
        sample1: { ps: 'حدیث او علوم', fa: 'حدیث و علوم دینی', en: 'Hadith' },
        sample2: { ps: 'تاریخ او ادب', fa: 'تاریخ و ادبیات', en: 'History & Literature' },
        formatHint: { ps: 'موضوعي کټګوري', fa: 'کتگوری موضوعی', en: 'Category' },
      },
      {
        key: 'Language',
        required: false,
        headers: { ps: 'ژبه', fa: 'زبان', en: 'Language' },
        aliases: ['language', 'lang', 'ژبه', 'زبان'],
        sample1: { ps: 'عربي / پښتو', fa: 'عربی / دری', en: 'Arabic / Pashto' },
        sample2: { ps: 'پښتو', fa: 'دری', en: 'Pashto' },
        formatHint: { ps: 'لکه پښتو، دري، عربي', fa: 'مثلا دری، پشتو، عربی', en: 'Book language' },
      },
      {
        key: 'PublishYear',
        required: false,
        headers: { ps: 'د چاپ کال', fa: 'سال چاپ', en: 'PublishYear' },
        aliases: ['publishyear', 'year', 'د چاپ کال', 'چاپ کال', 'سال چاپ'],
        sample1: { ps: '1402', fa: '1402', en: '1402' },
        sample2: { ps: '1403', fa: '1403', en: '1403' },
        formatHint: { ps: 'لکه ۱۴۰۲', fa: 'مثلا ۱۴۰۲', en: 'Year' },
      },
      {
        key: 'Copies',
        required: true,
        headers: { ps: 'د نسخو شمېر*', fa: 'تعداد نسخ*', en: 'Copies*' },
        aliases: ['copies', 'quantity', 'qty', 'د نسخو شمېر', 'نسخې', 'تعداد', 'تعداد نسخ'],
        sample1: { ps: 10, fa: 10, en: 10 },
        sample2: { ps: 6, fa: 6, en: 6 },
        formatHint: { ps: 'لږ تر لږه ۱', fa: 'حداقل ۱', en: 'Integer >= 1' },
      },
      {
        key: 'UnitPrice',
        required: false,
        headers: { ps: 'قیمت', fa: 'قیمت', en: 'UnitPrice' },
        aliases: ['unitprice', 'price', 'قیمت', 'ارزښت', 'قیمت فی جلد'],
        sample1: { ps: 850, fa: 850, en: 850 },
        sample2: { ps: 450, fa: 450, en: 450 },
        formatHint: { ps: 'په افغانۍ قیمت', fa: 'قیمت به افغانی', en: 'Unit price' },
      },
      {
        key: 'Condition',
        required: false,
        headers: { ps: 'حالت', fa: 'وضعیت', en: 'Condition' },
        aliases: ['condition', 'حالت', 'وضعیت'],
        sample1: { ps: 'نوی', fa: 'جدید', en: 'New' },
        sample2: { ps: 'ښه', fa: 'خوب', en: 'Good' },
        formatHint: { ps: 'نوی / ښه / کارول شوی / خراب شوی', fa: 'جدید / خوب / کارکرده / خراب‌شده', en: 'New / Good / Worn / Damaged' },
      },
      {
        key: 'Shelf',
        required: false,
        headers: { ps: 'المارۍ / رف', fa: 'قفسه / رف', en: 'Shelf' },
        aliases: ['shelf', 'المارۍ رف', 'المارۍ', 'رف', 'قفسه رف', 'قفسه'],
        sample1: { ps: 'A-1', fa: 'A-1', en: 'A-1' },
        sample2: { ps: 'B-3', fa: 'B-3', en: 'B-3' },
        formatHint: { ps: 'د المارۍ شمېره', fa: 'شماره قفسه', en: 'Shelf code' },
      },
      {
        key: 'Source',
        required: false,
        headers: { ps: 'سرچینه', fa: 'منبع', en: 'Source' },
        aliases: ['source', 'سرچینه', 'منبع'],
        sample1: { ps: 'پیرودل شوی', fa: 'خریداری', en: 'Purchased' },
        sample2: { ps: 'وقفي ډالۍ', fa: 'اهدایی / وقف', en: 'Donated' },
        formatHint: { ps: 'اختیاري', fa: 'اختیاری', en: 'Optional' },
      },
      {
        key: 'Notes',
        required: false,
        headers: { ps: 'ملاحظات', fa: 'ملاحظات', en: 'Notes' },
        aliases: ['notes', 'note', 'ملاحظات'],
        sample1: { ps: 'د لسو جلدونو سیټ', fa: 'سیت ده جلدی', en: '10-volume set' },
        sample2: { ps: '', fa: '', en: '' },
        formatHint: { ps: 'اختیاري', fa: 'اختیاری', en: 'Optional' },
      },
    ],
  },

  textbooks: {
    kind: 'textbooks',
    title: {
      ps: 'د درسي کتابونو اکسل واردول',
      fa: 'وارد کردن اکسل کتب درسی',
      en: 'Import Textbooks from Excel',
    },
    sheetName: {
      ps: 'درسي کتابونه',
      fa: 'کتب درسی',
      en: 'Textbooks',
    },
    filename: 'textbooks-import-template',
    columns: [
      {
        key: 'BookName',
        required: true,
        headers: { ps: 'د درسي کتاب نوم*', fa: 'نام کتاب درسی*', en: 'BookName*' },
        aliases: ['bookname', 'title', 'name', 'د درسي کتاب نوم', 'کتاب نوم', 'نام کتاب درسی', 'نام کتاب'],
        sample1: { ps: 'فقه او عقائد (اووم)', fa: 'فقه و عقائد (هفتم)', en: 'Fiqh Grade 7' },
        sample2: { ps: 'ریاضي (اتم ټولګی)', fa: 'ریاضی (صنف هشتم)', en: 'Math Grade 8' },
        formatHint: { ps: 'لازمي متن', fa: 'متن الزامی', en: 'Required book title' },
      },
      {
        key: 'ClassName',
        required: true,
        headers: { ps: 'ټولګی*', fa: 'صنف*', en: 'ClassName*' },
        aliases: ['classname', 'class', 'ټولګی', 'صنف'],
        sample1: { ps: 'اووم ټولګی', fa: 'اووم ټولګی', en: 'اووم ټولګی' },
        sample2: { ps: 'اتم ټولګی', fa: 'اتم ټولګی', en: 'اتم ټولګی' },
        formatHint: { ps: 'په سیسټم کې ثبت شوی ټولګی (لکه اووم ټولګی)', fa: 'صنف ثبت‌شده در سیستم', en: 'Registered class name' },
      },
      {
        key: 'SubjectName',
        required: false,
        headers: { ps: 'مضمون', fa: 'مضمون', en: 'SubjectName' },
        aliases: ['subjectname', 'subject', 'مضمون'],
        sample1: { ps: 'فقه او عقائد', fa: 'فقه و عقائد', en: 'فقه او عقائد' },
        sample2: { ps: 'ریاضي', fa: 'ریاضی', en: 'ریاضي' },
        formatHint: { ps: 'اختیاري اړوند مضمون', fa: 'مضمون مرتبط (اختیاری)', en: 'Optional subject name' },
      },
      {
        key: 'ReceivedCount',
        required: true,
        headers: { ps: 'ترلاسه شوی شمېر*', fa: 'تعداد دریافتی*', en: 'ReceivedCount*' },
        aliases: ['receivedcount', 'quantity', 'qty', 'count', 'ترلاسه شوی شمېر', 'تعداد', 'تعداد دریافتی', 'شمېر'],
        sample1: { ps: 120, fa: 120, en: 120 },
        sample2: { ps: 95, fa: 95, en: 95 },
        formatHint: { ps: 'لږ تر لږه ۱ جلد', fa: 'حداقل ۱ جلد', en: 'Integer >= 1' },
      },
      {
        key: 'UnitPrice',
        required: false,
        headers: { ps: 'فی جلد قیمت', fa: 'قیمت فی جلد', en: 'UnitPrice' },
        aliases: ['unitprice', 'price', 'فی جلد قیمت', 'قیمت فی جلد', 'قیمت'],
        sample1: { ps: 110, fa: 110, en: 110 },
        sample2: { ps: 130, fa: 130, en: 130 },
        formatHint: { ps: 'په افغانۍ قیمت', fa: 'قیمت به افغانی', en: 'Unit price' },
      },
      {
        key: 'Source',
        required: false,
        headers: { ps: 'سرچینه', fa: 'منبع', en: 'Source' },
        aliases: ['source', 'سرچینه', 'منبع'],
        sample1: { ps: 'د پوهنې ریاست', fa: 'ریاست معارف', en: 'Ministry of Education' },
        sample2: { ps: 'د پوهنې ریاست', fa: 'ریاست معارف', en: 'Ministry of Education' },
        formatHint: { ps: 'اختیاري', fa: 'اختیاری', en: 'Optional' },
      },
      {
        key: 'ReceiptDate',
        required: false,
        headers: { ps: 'د رسید نېټه', fa: 'تاریخ رسید', en: 'ReceiptDate' },
        aliases: ['receiptdate', 'date', 'د رسید نېټه', 'تاریخ رسید', 'نېټه'],
        sample1: { ps: '1405-01-10', fa: '1405-01-10', en: '1405-01-10' },
        sample2: { ps: '1405-01-10', fa: '1405-01-10', en: '1405-01-10' },
        formatHint: { ps: 'YYYY-MM-DD', fa: 'YYYY-MM-DD', en: 'YYYY-MM-DD' },
      },
      {
        key: 'DocumentNumber',
        required: false,
        headers: { ps: 'د سند شمېره', fa: 'شماره سند', en: 'DocumentNumber' },
        aliases: ['documentnumber', 'docno', 'د سند شمېره', 'سند شمېره', 'شماره سند'],
        sample1: { ps: 'DOC-1405-11', fa: 'DOC-1405-11', en: 'DOC-1405-11' },
        sample2: { ps: 'DOC-1405-12', fa: 'DOC-1405-12', en: 'DOC-1405-12' },
        formatHint: { ps: 'اختیاري', fa: 'اختیاری', en: 'Optional' },
      },
      {
        key: 'Notes',
        required: false,
        headers: { ps: 'ملاحظات', fa: 'ملاحظات', en: 'Notes' },
        aliases: ['notes', 'note', 'ملاحظات'],
        sample1: { ps: 'د ۱۴۰۵ کال سهمیه', fa: 'سهمیه سال ۱۴۰۵', en: '1405 quota' },
        sample2: { ps: '', fa: '', en: '' },
        formatHint: { ps: 'اختیاري', fa: 'اختیاری', en: 'Optional' },
      },
    ],
  },

  stationery: {
    kind: 'stationery',
    title: {
      ps: 'د قرطاسيې اکسل واردول',
      fa: 'وارد کردن اکسل قرطاسیه',
      en: 'Import Stationery Items from Excel',
    },
    sheetName: {
      ps: 'قرطاسیه',
      fa: 'قرطاسیه',
      en: 'Stationery',
    },
    filename: 'stationery-import-template',
    columns: [
      {
        key: 'Code',
        required: false,
        headers: { ps: 'کوډ', fa: 'کود', en: 'Code' },
        aliases: ['code', 'کوډ', 'کود', 'کد'],
        sample1: { ps: 'STN-401', fa: 'STN-401', en: 'STN-401' },
        sample2: { ps: 'STN-402', fa: 'STN-402', en: 'STN-402' },
        formatHint: { ps: 'اختیاري بې ساری کوډ', fa: 'کود اختیاری یکتا', en: 'Optional unique code' },
      },
      {
        key: 'ItemName',
        required: true,
        headers: { ps: 'د قرطاسيې نوم*', fa: 'نام قرطاسیه*', en: 'ItemName*' },
        aliases: ['itemname', 'name', 'د قرطاسيې نوم', 'نوم', 'نام قرطاسیه', 'نام'],
        sample1: { ps: '۱۰۰ ورقي کتابچه', fa: 'کتابچه ۱۰۰ برگه', en: '100-page Notebook' },
        sample2: { ps: 'آبي بال‌پوین قلم (بسته)', fa: 'قلم خودکار آبی (بسته)', en: 'Blue Pen Box' },
        formatHint: { ps: 'لازمي متن', fa: 'متن الزامی', en: 'Required text' },
      },
      {
        key: 'Category',
        required: false,
        headers: { ps: 'کټګوري', fa: 'کتگوری', en: 'Category' },
        aliases: ['category', 'کټګوري', 'کتگوری'],
        sample1: { ps: 'کتابچې', fa: 'کتابچه‌ها', en: 'Notebooks' },
        sample2: { ps: 'قلم او لیکلو وسایل', fa: 'قلم و لوازم تحریر', en: 'Writing Supplies' },
        formatHint: { ps: 'د قرطاسيې ډول', fa: 'نوع قرطاسیه', en: 'Category' },
      },
      {
        key: 'Unit',
        required: false,
        headers: { ps: 'واحد', fa: 'واحد', en: 'Unit' },
        aliases: ['unit', 'واحد'],
        sample1: { ps: 'جلد / عدد', fa: 'جلد / عدد', en: 'Piece' },
        sample2: { ps: 'بسته', fa: 'بسته', en: 'Box' },
        formatHint: { ps: 'لکه عدد، بسته، درجن', fa: 'مثلا عدد، بسته، درجن', en: 'Unit' },
      },
      {
        key: 'ReceivedCount',
        required: true,
        headers: { ps: 'ترلاسه شوی شمېر*', fa: 'تعداد دریافتی*', en: 'ReceivedCount*' },
        aliases: ['receivedcount', 'quantity', 'qty', 'count', 'ترلاسه شوی شمېر', 'تعداد', 'تعداد دریافتی', 'شمېر'],
        sample1: { ps: 200, fa: 200, en: 200 },
        sample2: { ps: 50, fa: 50, en: 50 },
        formatHint: { ps: 'لږ تر لږه ۱', fa: 'حداقل ۱', en: 'Integer >= 1' },
      },
      {
        key: 'UnitPrice',
        required: false,
        headers: { ps: 'فی واحد قیمت', fa: 'قیمت فی واحد', en: 'UnitPrice' },
        aliases: ['unitprice', 'price', 'فی واحد قیمت', 'قیمت فی واحد', 'قیمت'],
        sample1: { ps: 35, fa: 35, en: 35 },
        sample2: { ps: 180, fa: 180, en: 180 },
        formatHint: { ps: 'په افغانۍ قیمت', fa: 'قیمت به افغانی', en: 'Unit price' },
      },
      {
        key: 'Source',
        required: false,
        headers: { ps: 'سرچینه', fa: 'منبع', en: 'Source' },
        aliases: ['source', 'سرچینه', 'منبع'],
        sample1: { ps: 'مرکزي بودیجه', fa: 'بودجه مرکزی', en: 'School Budget' },
        sample2: { ps: 'خیریه مرسته', fa: 'کمک خیریه', en: 'Donation' },
        formatHint: { ps: 'اختیاري', fa: 'اختیاری', en: 'Optional' },
      },
      {
        key: 'ReceiptDate',
        required: false,
        headers: { ps: 'د رسید نېټه', fa: 'تاریخ رسید', en: 'ReceiptDate' },
        aliases: ['receiptdate', 'date', 'د رسید نېټه', 'تاریخ رسید', 'نېټه'],
        sample1: { ps: '1405-01-12', fa: '1405-01-12', en: '1405-01-12' },
        sample2: { ps: '1405-01-12', fa: '1405-01-12', en: '1405-01-12' },
        formatHint: { ps: 'YYYY-MM-DD', fa: 'YYYY-MM-DD', en: 'YYYY-MM-DD' },
      },
      {
        key: 'DocumentNumber',
        required: false,
        headers: { ps: 'د سند شمېره', fa: 'شماره سند', en: 'DocumentNumber' },
        aliases: ['documentnumber', 'docno', 'د سند شمېره', 'سند شمېره', 'شماره سند'],
        sample1: { ps: 'STN-DOC-01', fa: 'STN-DOC-01', en: 'STN-DOC-01' },
        sample2: { ps: 'STN-DOC-02', fa: 'STN-DOC-02', en: 'STN-DOC-02' },
        formatHint: { ps: 'اختیاري', fa: 'اختیاری', en: 'Optional' },
      },
      {
        key: 'Notes',
        required: false,
        headers: { ps: 'ملاحظات', fa: 'ملاحظات', en: 'Notes' },
        aliases: ['notes', 'note', 'ملاحظات'],
        sample1: { ps: 'د مستحقو شاګردانو لپاره', fa: 'برای شاگردان مستحق', en: 'For eligible students' },
        sample2: { ps: '', fa: '', en: '' },
        formatHint: { ps: 'اختیاري', fa: 'اختیاری', en: 'Optional' },
      },
    ],
  },
};

export function getImportSchema(kind: ImportEntityKind): ImportSchemaDef {
  return IMPORT_SCHEMAS[kind];
}

export function buildTemplateWorkbookSheets(
  kind: ImportEntityKind,
  lang: Language,
): {
  filename: string;
  sheets: { sheetName: string; headers: string[]; rows: (string | number)[][] }[];
} {
  const schema = IMPORT_SCHEMAS[kind];
  const headers = schema.columns.map((c) => c.headers[lang]);
  const sampleRow1 = schema.columns.map((c) => c.sample1[lang]);
  const sampleRow2 = schema.columns.map((c) => c.sample2[lang]);

  const guideTitle =
    lang === 'ps'
      ? 'لارښود او جوړښت'
      : lang === 'fa'
        ? 'راهنما و ساختار'
        : 'Schema Guide';

  const guideHeaders =
    lang === 'ps'
      ? ['د ستون نوم', 'لازمي؟', 'نمونه', 'توضیح او بڼه']
      : lang === 'fa'
        ? ['نام ستون', 'الزامی؟', 'نمونه', 'توضیح و فرمت']
        : ['Column Header', 'Required?', 'Sample', 'Format / Notes'];

  const guideRows = schema.columns.map((col) => [
    col.headers[lang],
    col.required
      ? lang === 'ps'
        ? 'لازمي (*)'
        : lang === 'fa'
          ? 'الزامی (*)'
          : 'Required (*)'
      : lang === 'ps'
        ? 'اختیاري'
        : lang === 'fa'
          ? 'اختیاری'
          : 'Optional',
    col.sample1[lang],
    col.formatHint[lang],
  ]);

  return {
    filename: schema.filename,
    sheets: [
      {
        sheetName: schema.sheetName[lang],
        headers,
        rows: [sampleRow1, sampleRow2],
      },
      {
        sheetName: guideTitle,
        headers: guideHeaders,
        rows: guideRows,
      },
    ],
  };
}

/**
 * Maps a raw object array (from SheetJS `sheet_to_json`) into canonical key maps
 * using Pashto, Dari, English, and camelCase header aliases.
 */
export function mapSheetObjectsToCanonical(
  kind: ImportEntityKind,
  rawSheetRows: Record<string, unknown>[],
): {
  rowNumber: number;
  mapped: Record<string, unknown>;
  displayRaw: Record<string, string>;
}[] {
  const schema = IMPORT_SCHEMAS[kind];
  const aliasToKey = new Map<string, string>();
  for (const col of schema.columns) {
    aliasToKey.set(normalizeHeaderName(col.key), col.key);
    aliasToKey.set(normalizeHeaderName(col.headers.ps), col.key);
    aliasToKey.set(normalizeHeaderName(col.headers.fa), col.key);
    aliasToKey.set(normalizeHeaderName(col.headers.en), col.key);
    for (const a of col.aliases) {
      aliasToKey.set(normalizeHeaderName(a), col.key);
    }
  }

  const out: {
    rowNumber: number;
    mapped: Record<string, unknown>;
    displayRaw: Record<string, string>;
  }[] = [];

  rawSheetRows.forEach((rawRow, idx) => {
    const mapped: Record<string, unknown> = {};
    const displayRaw: Record<string, string> = {};
    let hasAnyValue = false;

    for (const [rawKey, rawVal] of Object.entries(rawRow)) {
      const normalizedKey = normalizeHeaderName(rawKey);
      const canonical = aliasToKey.get(normalizedKey);
      if (!canonical) continue;
      const valStr = normalizeDigits(rawVal);
      if (valStr !== '') hasAnyValue = true;
      mapped[canonical] = rawVal;
      displayRaw[canonical] = valStr;
    }

    if (hasAnyValue) {
      out.push({
        rowNumber: idx + 2, // Row 1 is header
        mapped,
        displayRaw,
      });
    }
  });

  return out;
}

const msg = (lang: Language, ps: string, fa: string, en: string): string =>
  lang === 'ps' ? ps : lang === 'fa' ? fa : en;

export interface StudentImportBundle {
  student: Student;
  enrollment?: StudentEnrollment;
  admission?: StudentAdmission;
  statusHistory: StudentStatusHistory;
  guardian?: StudentGuardian;
}

export function parseAndValidateImportRows(
  kind: ImportEntityKind,
  rawSheetRows: Record<string, unknown>[],
  db: AppDatabase,
  activeYearId: string,
  lang: Language,
): ParsedImportResult {
  const canonicalRows = mapSheetObjectsToCanonical(kind, rawSheetRows);
  const today = todayShamsiISO();
  const now = todayShamsiDateTimeISO();
  const usedIds = new Set<string>();

  const rows: ParsedImportRow[] = [];

  if (kind === 'personnel') {
    const existingCodes = new Set(db.personnel.map((p) => p.PersonnelCode.trim().toLowerCase()));
    const seenCodes = new Set<string>();

    canonicalRows.forEach((item, idx) => {
      const firstName = normalizeDigits(item.mapped.FirstName);
      const fatherName = normalizeDigits(item.mapped.FatherName);
      let code = normalizeDigits(item.mapped.PersonnelCode);
      if (!code) {
        let num = db.personnel.length + idx + 101;
        while (existingCodes.has(`emp-${num}`) || seenCodes.has(`emp-${num}`)) num += 1;
        code = `EMP-${num}`;
      }
      const codeLower = code.toLowerCase();

      if (!firstName || !fatherName) {
        rows.push({
          rowNumber: item.rowNumber,
          status: 'error',
          message: msg(lang, 'نوم او د پلار نوم لازمي دي', 'نام و نام پدر الزامی است', 'FirstName and FatherName are required'),
          displaySummary: [code, firstName || '—', fatherName || '—'],
          raw: item.displayRaw,
        });
        return;
      }

      if (existingCodes.has(codeLower) || seenCodes.has(codeLower)) {
        rows.push({
          rowNumber: item.rowNumber,
          status: 'duplicate',
          message: msg(lang, `کوډ (${code}) مخکې ثبت شوی دی`, `کد (${code}) قبلا ثبت است`, `Duplicate code (${code})`),
          displaySummary: [code, firstName, fatherName],
          raw: item.displayRaw,
        });
        return;
      }
      seenCodes.add(codeLower);

      const posHint = normalizeDigits(item.mapped.PositionName).toLowerCase();
      const pType = parsePersonnelType(normalizeDigits(item.mapped.PersonnelType));
      const matchedPos =
        (posHint
          ? db.positions.find((p) => p.Name.toLowerCase().includes(posHint))
          : undefined) ||
        db.positions.find((p) => p.PersonnelType === pType) ||
        db.positions[0];

      const person: Personnel = {
        Id: makeUid('per', idx, usedIds),
        PersonnelCode: code,
        FirstName: firstName,
        FatherName: fatherName,
        GrandfatherName: normalizeDigits(item.mapped.GrandfatherName),
        Gender: parseGender(normalizeDigits(item.mapped.Gender)),
        TazkiraType: parseTazkiraType(normalizeDigits(item.mapped.TazkiraType)),
        TazkiraNumber: normalizeDigits(item.mapped.TazkiraNumber),
        PhotoPath: '',
        PersonnelType: pType,
        EducationLevel: normalizeDigits(item.mapped.EducationLevel) || 'لیسانس',
        FieldOfStudy: normalizeDigits(item.mapped.FieldOfStudy),
        Specialization: normalizeDigits(item.mapped.Specialization),
        PositionId: matchedPos?.Id || '',
        BastCode: normalizeDigits(item.mapped.BastCode) || 'بست ۴',
        Qadam: normalizeDigits(item.mapped.Qadam) || 'قدم ۱',
        AppointmentDate: parseExcelDateToShamsi(item.mapped.AppointmentDate, today),
        CurrentWorkplace:
          normalizeDigits(item.mapped.CurrentWorkplace) || db.schools[0]?.Name || '',
        WeeklyTeachingHours: Math.max(
          0,
          parseNumberCell(item.mapped.WeeklyTeachingHours, 18),
        ),
        WorkShift: parseWorkShift(normalizeDigits(item.mapped.WorkShift)),
        Status: parsePersonnelStatus(normalizeDigits(item.mapped.Status)),
        CreatedAt: now,
        UpdatedAt: now,
      };

      rows.push({
        rowNumber: item.rowNumber,
        status: 'ready',
        displaySummary: [person.PersonnelCode, person.FirstName, person.FatherName, person.EducationLevel],
        raw: item.displayRaw,
        payload: person,
      });
    });
  } else if (kind === 'users') {
    const existingUsernames = new Set(db.users.map((u) => u.Username.trim().toLowerCase()));
    const seenUsernames = new Set<string>();

    canonicalRows.forEach((item, idx) => {
      const username = normalizeDigits(item.mapped.Username);
      const password = normalizeDigits(item.mapped.Password);
      const userLower = username.toLowerCase();

      if (!username || !password) {
        rows.push({
          rowNumber: item.rowNumber,
          status: 'error',
          message: msg(lang, 'کارن نوم او پټنوم لازمي دي', 'نام کاربری و رمز عبور الزامی است', 'Username and Password are required'),
          displaySummary: [username || '—', '—'],
          raw: item.displayRaw,
        });
        return;
      }

      if (existingUsernames.has(userLower) || seenUsernames.has(userLower)) {
        rows.push({
          rowNumber: item.rowNumber,
          status: 'duplicate',
          message: msg(lang, `کارن نوم (${username}) مخکې شته`, `نام کاربری (${username}) تکراری است`, `Duplicate username (${username})`),
          displaySummary: [username, '—'],
          raw: item.displayRaw,
        });
        return;
      }
      seenUsernames.add(userLower);

      const roleHint = normalizeDigits(item.mapped.RoleName).toLowerCase();
      const matchedRole =
        (roleHint
          ? db.roles.find((r) => r.Name.toLowerCase().includes(roleHint))
          : undefined) ||
        db.roles.find((r) => r.Id === 'role-teacher') ||
        db.roles[0];

      const perHint = normalizeDigits(item.mapped.PersonnelCode).toLowerCase();
      const matchedPerson = perHint
        ? db.personnel.find(
            (p) =>
              p.PersonnelCode.toLowerCase() === perHint ||
              `${p.FirstName} ${p.FatherName}`.toLowerCase().includes(perHint) ||
              p.FirstName.toLowerCase().includes(perHint),
          )
        : undefined;

      const user: UserAccount = {
        Id: makeUid('usr', idx, usedIds),
        Username: username,
        PasswordHash: ensureHashedPassword(password),
        RoleId: matchedRole?.Id || '',
        PersonnelId: matchedPerson?.Id || db.personnel[0]?.Id || '',
        IsActive: parseBoolCell(normalizeDigits(item.mapped.IsActive), true),
        LastLogin: now,
      };

      rows.push({
        rowNumber: item.rowNumber,
        status: 'ready',
        displaySummary: [user.Username, matchedRole?.Name || '—', matchedPerson?.FirstName || '—'],
        raw: item.displayRaw,
        payload: user,
      });
    });
  } else if (kind === 'students') {
    const existingCodes = new Set(db.students.map((s) => s.StudentCode.trim().toLowerCase()));
    const seenCodes = new Set<string>();
    const yearClassSections = db.classSections.filter((cs) => cs.SchoolYearId === activeYearId);

    canonicalRows.forEach((item, idx) => {
      const firstName = normalizeDigits(item.mapped.FirstName);
      const fatherName = normalizeDigits(item.mapped.FatherName);
      let code = normalizeDigits(item.mapped.StudentCode);
      if (!code) {
        let num = db.students.length + idx + 201;
        while (existingCodes.has(`stu-1405-${num}`) || seenCodes.has(`stu-1405-${num}`)) num += 1;
        code = `STU-1405-${num}`;
      }
      const codeLower = code.toLowerCase();

      if (!firstName || !fatherName) {
        rows.push({
          rowNumber: item.rowNumber,
          status: 'error',
          message: msg(lang, 'نوم او د پلار نوم لازمي دي', 'نام و نام پدر الزامی است', 'FirstName and FatherName are required'),
          displaySummary: [code, firstName || '—', fatherName || '—'],
          raw: item.displayRaw,
        });
        return;
      }

      if (existingCodes.has(codeLower) || seenCodes.has(codeLower)) {
        rows.push({
          rowNumber: item.rowNumber,
          status: 'duplicate',
          message: msg(lang, `کوډ (${code}) مخکې ثبت شوی دی`, `کد (${code}) قبلا ثبت است`, `Duplicate student code (${code})`),
          displaySummary: [code, firstName, fatherName],
          raw: item.displayRaw,
        });
        return;
      }
      seenCodes.add(codeLower);

      const stuId = makeUid('stu', idx, usedIds);
      const admDate = parseExcelDateToShamsi(item.mapped.AdmissionDate, today);
      const stuStatus = parseStudentStatus(normalizeDigits(item.mapped.Status));
      const province = normalizeDigits(item.mapped.Province) || 'کابل';
      const district = normalizeDigits(item.mapped.District);
      const phone = normalizeDigits(item.mapped.ContactPhone);

      const student: Student = {
        Id: stuId,
        StudentCode: code,
        FirstName: firstName,
        FatherName: fatherName,
        GrandfatherName: normalizeDigits(item.mapped.GrandfatherName),
        Gender: parseGender(normalizeDigits(item.mapped.Gender)),
        BirthDate: parseExcelDateToShamsi(item.mapped.BirthDate, '1392-01-01'),
        Province: province,
        District: district,
        Village: normalizeDigits(item.mapped.Village),
        TazkiraType: parseTazkiraType(normalizeDigits(item.mapped.TazkiraType)),
        TazkiraNumber: normalizeDigits(item.mapped.TazkiraNumber),
        PhotoPath: '',
        ContactPhone: phone,
        Status: stuStatus,
        CreatedAt: now,
        UpdatedAt: now,
      };

      const classHint = normalizeDigits(item.mapped.ClassName).toLowerCase();
      const matchedCs = classHint
        ? yearClassSections.find((cs) => {
            const clsName = db.classes.find((c) => c.Id === cs.ClassId)?.Name.toLowerCase() || '';
            const secName = db.sections.find((s) => s.Id === cs.SectionId)?.Name.toLowerCase() || '';
            const combined = `${clsName} (${secName})`;
            return (
              combined === classHint ||
              combined.includes(classHint) ||
              (clsName && classHint.includes(clsName) && (!secName || classHint.includes(secName) || !classHint.includes('(')))
            );
          }) ||
          yearClassSections.find((cs) => {
            const clsName = db.classes.find((c) => c.Id === cs.ClassId)?.Name.toLowerCase() || '';
            return clsName && (clsName.includes(classHint) || classHint.includes(clsName));
          })
        : yearClassSections[0];

      const enrollment: StudentEnrollment | undefined = matchedCs
        ? {
            Id: makeUid('se', idx, usedIds),
            StudentId: stuId,
            SchoolYearId: activeYearId,
            ClassSectionId: matchedCs.Id,
            EnrollmentDate: admDate,
            Status: 'Active',
            Notes: msg(lang, 'له اکسل فایل څخه وارد شوی', 'واردشده از اکسل', 'Imported from Excel'),
          }
        : undefined;

      const admission: StudentAdmission | undefined = matchedCs
        ? {
            Id: makeUid('sa', idx, usedIds),
            StudentId: stuId,
            AdmissionYearId: activeYearId,
            FirstClassId: matchedCs.ClassId,
            FirstSectionId: matchedCs.SectionId,
            AdmissionLetterNumber:
              normalizeDigits(item.mapped.AdmissionLetterNumber) || `ADM-${code}`,
            AdmissionDate: admDate,
            PreviousSchool: normalizeDigits(item.mapped.PreviousSchool),
            TransferLetterNumber: '',
            Notes: msg(lang, 'له اکسل وارد شوی', 'واردشده از اکسل', 'Excel import'),
          }
        : undefined;

      const statusHistory: StudentStatusHistory = {
        Id: makeUid('ssh', idx, usedIds),
        StudentId: stuId,
        Status: stuStatus,
        Date: admDate,
        Reason: msg(lang, 'له اکسل فایل څخه ثبت', 'ثبت از اکسل', 'Imported from Excel'),
        DocumentNumber: normalizeDigits(item.mapped.AdmissionLetterNumber),
        Notes: '',
      };

      const gName = normalizeDigits(item.mapped.GuardianName);
      const guardian: StudentGuardian | undefined = gName
        ? {
            Id: makeUid('sg', idx, usedIds),
            StudentId: stuId,
            Name: gName,
            Relation: normalizeDigits(item.mapped.GuardianRelation) || 'پلار',
            Phone: normalizeDigits(item.mapped.GuardianPhone) || phone,
            Address: `${province}${district ? `، ${district}` : ''}`,
            IsEmergencyContact: true,
          }
        : undefined;

      const clsLabel = formatClassSectionLabel(matchedCs, db.classes, db.sections);

      const bundle: StudentImportBundle = {
        student,
        enrollment,
        admission,
        statusHistory,
        guardian,
      };

      rows.push({
        rowNumber: item.rowNumber,
        status: 'ready',
        displaySummary: [student.StudentCode, student.FirstName, student.FatherName, clsLabel],
        raw: item.displayRaw,
        payload: bundle,
      });
    });
  } else if (kind === 'inventory') {
    const existingCodes = new Set(db.inventoryItems.map((i) => i.Code.trim().toLowerCase()));
    const seenCodes = new Set<string>();

    canonicalRows.forEach((item, idx) => {
      const name = normalizeDigits(item.mapped.Name);
      const qtyRaw = normalizeDigits(item.mapped.CurrentQuantity);
      const qty = parseNumberCell(item.mapped.CurrentQuantity, -1);
      let code = normalizeDigits(item.mapped.Code);
      if (!code) {
        let num = db.inventoryItems.length + idx + 501;
        while (existingCodes.has(`ast-${num}`) || seenCodes.has(`ast-${num}`)) num += 1;
        code = `AST-${num}`;
      }
      const codeLower = code.toLowerCase();

      if (!name || qtyRaw === '' || qty < 0) {
        rows.push({
          rowNumber: item.rowNumber,
          status: 'error',
          message: msg(lang, 'د جنس نوم او معتبر تعداد لازمي دي', 'نام جنس و تعداد معتبر الزامی است', 'Name and valid Quantity (>= 0) are required'),
          displaySummary: [code, name || '—', qtyRaw || '—'],
          raw: item.displayRaw,
        });
        return;
      }

      if (existingCodes.has(codeLower) || seenCodes.has(codeLower)) {
        rows.push({
          rowNumber: item.rowNumber,
          status: 'duplicate',
          message: msg(lang, `کوډ (${code}) مخکې ثبت دی`, `کد (${code}) قبلا ثبت است`, `Duplicate code (${code})`),
          displaySummary: [code, name, String(qty)],
          raw: item.displayRaw,
        });
        return;
      }
      seenCodes.add(codeLower);

      const inv: InventoryItem = {
        Id: makeUid('inv', idx, usedIds),
        Code: code,
        Name: name,
        Category: normalizeDigits(item.mapped.Category) || 'عمومي',
        Unit: normalizeDigits(item.mapped.Unit) || 'عدد',
        CurrentQuantity: qty,
        UnitPrice: Math.max(0, parseNumberCell(item.mapped.UnitPrice, 0)),
        Condition: parseInventoryCondition(normalizeDigits(item.mapped.Condition)),
        Notes: normalizeDigits(item.mapped.Notes),
      };

      rows.push({
        rowNumber: item.rowNumber,
        status: 'ready',
        displaySummary: [inv.Code, inv.Name, `${inv.CurrentQuantity} ${inv.Unit}`, String(inv.UnitPrice)],
        raw: item.displayRaw,
        payload: inv,
      });
    });
  } else if (kind === 'libraryBooks') {
    const existingCodes = new Set(db.libraryBooks.map((b) => b.Code.trim().toLowerCase()));
    const seenCodes = new Set<string>();

    canonicalRows.forEach((item, idx) => {
      const title = normalizeDigits(item.mapped.Title);
      const copies = parseNumberCell(item.mapped.Copies, 0);
      let code = normalizeDigits(item.mapped.Code);
      if (!code) {
        let num = db.libraryBooks.length + idx + 301;
        while (existingCodes.has(`lib-${num}`) || seenCodes.has(`lib-${num}`)) num += 1;
        code = `LIB-${num}`;
      }
      const codeLower = code.toLowerCase();

      if (!title || copies < 1) {
        rows.push({
          rowNumber: item.rowNumber,
          status: 'error',
          message: msg(lang, 'د کتاب سرلیک او د نسخو شمېر (>= ۱) لازمي دي', 'عنوان کتاب و تعداد نسخ (>= ۱) الزامی است', 'Title and Copies (>= 1) are required'),
          displaySummary: [code, title || '—', String(copies)],
          raw: item.displayRaw,
        });
        return;
      }

      if (existingCodes.has(codeLower) || seenCodes.has(codeLower)) {
        rows.push({
          rowNumber: item.rowNumber,
          status: 'duplicate',
          message: msg(lang, `کوډ (${code}) مخکې ثبت دی`, `کد (${code}) قبلا ثبت است`, `Duplicate code (${code})`),
          displaySummary: [code, title, String(copies)],
          raw: item.displayRaw,
        });
        return;
      }
      seenCodes.add(codeLower);

      const book: LibraryBook = {
        Id: makeUid('lb', idx, usedIds),
        Code: code,
        Title: title,
        Author: normalizeDigits(item.mapped.Author) || '—',
        Category: normalizeDigits(item.mapped.Category) || 'عمومي',
        Language: normalizeDigits(item.mapped.Language) || 'پښتو',
        PublishYear: normalizeDigits(item.mapped.PublishYear),
        Copies: Math.floor(copies),
        AvailableCopies: Math.floor(copies),
        UnitPrice: Math.max(0, parseNumberCell(item.mapped.UnitPrice, 0)),
        Condition: parseLibraryCondition(normalizeDigits(item.mapped.Condition)),
        Source: normalizeDigits(item.mapped.Source),
        Shelf: normalizeDigits(item.mapped.Shelf),
        Location: normalizeDigits(item.mapped.Location) || 'عمومي کتابتون',
        Notes: normalizeDigits(item.mapped.Notes),
      };

      rows.push({
        rowNumber: item.rowNumber,
        status: 'ready',
        displaySummary: [book.Code, book.Title, book.Author, String(book.Copies)],
        raw: item.displayRaw,
        payload: book,
      });
    });
  } else if (kind === 'textbooks') {
    const existingKeys = new Set(
      db.textbooks
        .filter((tb) => tb.SchoolYearId === activeYearId)
        .map((tb) => `${tb.BookName.trim().toLowerCase()}__${tb.ClassId}`),
    );
    const seenKeys = new Set<string>();

    canonicalRows.forEach((item, idx) => {
      const bookName = normalizeDigits(item.mapped.BookName);
      const classHint = normalizeDigits(item.mapped.ClassName).toLowerCase();
      const received = parseNumberCell(item.mapped.ReceivedCount, 0);

      const matchedClass = classHint
        ? db.classes.find(
            (c) =>
              c.Name.toLowerCase() === classHint ||
              c.Name.toLowerCase().includes(classHint) ||
              classHint.includes(c.Name.toLowerCase()),
          )
        : undefined;

      if (!bookName || !matchedClass || received < 1) {
        const why = !bookName
          ? msg(lang, 'د کتاب نوم لازمي دی', 'نام کتاب الزامی است', 'BookName is required')
          : !matchedClass
            ? msg(lang, `ټولګی (${normalizeDigits(item.mapped.ClassName) || 'خالي'}) ونه موندل شو`, `صنف (${normalizeDigits(item.mapped.ClassName) || 'خالی'}) یافت نشد`, 'Matching ClassName not found')
            : msg(lang, 'ترلاسه شوی شمېر باید لږ تر لږه ۱ وي', 'تعداد دریافتی باید حداقل ۱ باشد', 'ReceivedCount must be >= 1');
        rows.push({
          rowNumber: item.rowNumber,
          status: 'error',
          message: why,
          displaySummary: [bookName || '—', normalizeDigits(item.mapped.ClassName) || '—', String(received)],
          raw: item.displayRaw,
        });
        return;
      }

      const dupKey = `${bookName.toLowerCase()}__${matchedClass.Id}`;
      if (existingKeys.has(dupKey) || seenKeys.has(dupKey)) {
        rows.push({
          rowNumber: item.rowNumber,
          status: 'duplicate',
          message: msg(lang, `دا کتاب په (${matchedClass.Name}) کې مخکې ثبت دی`, `این کتاب در (${matchedClass.Name}) قبلا ثبت است`, 'Duplicate textbook for this class'),
          displaySummary: [bookName, matchedClass.Name, String(received)],
          raw: item.displayRaw,
        });
        return;
      }
      seenKeys.add(dupKey);

      const subHint = normalizeDigits(item.mapped.SubjectName).toLowerCase();
      const matchedSubject = subHint
        ? db.subjects.find(
            (s) =>
              s.Name.toLowerCase() === subHint ||
              s.Name.toLowerCase().includes(subHint) ||
              subHint.includes(s.Name.toLowerCase()),
          )
        : undefined;

      const textbook: Textbook = {
        Id: makeUid('tb', idx, usedIds),
        ClassId: matchedClass.Id,
        SubjectId: matchedSubject?.Id || db.subjects[0]?.Id || '',
        BookName: bookName,
        SchoolYearId: activeYearId,
        ReceivedCount: Math.floor(received),
        DistributedCount: 0,
        ReturnedCount: 0,
        LostDamagedCount: 0,
        RemainingCount: Math.floor(received),
        UnitPrice: Math.max(0, parseNumberCell(item.mapped.UnitPrice, 0)),
        Source: normalizeDigits(item.mapped.Source) || 'د پوهنې ریاست',
        ReceiptDate: parseExcelDateToShamsi(item.mapped.ReceiptDate, today),
        DocumentNumber: normalizeDigits(item.mapped.DocumentNumber),
        Notes: normalizeDigits(item.mapped.Notes),
      };

      rows.push({
        rowNumber: item.rowNumber,
        status: 'ready',
        displaySummary: [textbook.BookName, matchedClass.Name, String(textbook.ReceivedCount), String(textbook.UnitPrice || 0)],
        raw: item.displayRaw,
        payload: textbook,
      });
    });
  } else if (kind === 'stationery') {
    const existingList = db.stationeryItems || [];
    const existingCodes = new Set(existingList.map((s) => s.Code.trim().toLowerCase()));
    const seenCodes = new Set<string>();

    canonicalRows.forEach((item, idx) => {
      const itemName = normalizeDigits(item.mapped.ItemName);
      const received = parseNumberCell(item.mapped.ReceivedCount, 0);
      let code = normalizeDigits(item.mapped.Code);
      if (!code) {
        let num = existingList.length + idx + 401;
        while (existingCodes.has(`stn-${num}`) || seenCodes.has(`stn-${num}`)) num += 1;
        code = `STN-${num}`;
      }
      const codeLower = code.toLowerCase();

      if (!itemName || received < 1) {
        rows.push({
          rowNumber: item.rowNumber,
          status: 'error',
          message: msg(lang, 'د قرطاسيې نوم او شمېر (>= ۱) لازمي دي', 'نام قرطاسیه و تعداد (>= ۱) الزامی است', 'ItemName and ReceivedCount (>= 1) are required'),
          displaySummary: [code, itemName || '—', String(received)],
          raw: item.displayRaw,
        });
        return;
      }

      if (existingCodes.has(codeLower) || seenCodes.has(codeLower)) {
        rows.push({
          rowNumber: item.rowNumber,
          status: 'duplicate',
          message: msg(lang, `کوډ (${code}) مخکې ثبت دی`, `کد (${code}) قبلا ثبت است`, `Duplicate code (${code})`),
          displaySummary: [code, itemName, String(received)],
          raw: item.displayRaw,
        });
        return;
      }
      seenCodes.add(codeLower);

      const stItem: StationeryItem = {
        Id: makeUid('stn', idx, usedIds),
        Code: code,
        ItemName: itemName,
        Category: normalizeDigits(item.mapped.Category) || 'کتابچه او قلم',
        Unit: normalizeDigits(item.mapped.Unit) || 'عدد',
        ReceivedCount: Math.floor(received),
        DistributedCount: 0,
        ReturnedCount: 0,
        LostDamagedCount: 0,
        RemainingCount: Math.floor(received),
        UnitPrice: Math.max(0, parseNumberCell(item.mapped.UnitPrice, 0)),
        SchoolYearId: activeYearId,
        Source: normalizeDigits(item.mapped.Source),
        ReceiptDate: parseExcelDateToShamsi(item.mapped.ReceiptDate, today),
        DocumentNumber: normalizeDigits(item.mapped.DocumentNumber),
        Notes: normalizeDigits(item.mapped.Notes),
      };

      rows.push({
        rowNumber: item.rowNumber,
        status: 'ready',
        displaySummary: [stItem.Code, stItem.ItemName, `${stItem.ReceivedCount} ${stItem.Unit}`, String(stItem.UnitPrice)],
        raw: item.displayRaw,
        payload: stItem,
      });
    });
  }

  return {
    kind,
    totalRows: rows.length,
    readyCount: rows.filter((r) => r.status === 'ready').length,
    duplicateCount: rows.filter((r) => r.status === 'duplicate').length,
    errorCount: rows.filter((r) => r.status === 'error').length,
    rows,
  };
}

export function applyImportToDatabase(
  prev: AppDatabase,
  parsed: ParsedImportResult,
): AppDatabase {
  const readyPayloads = parsed.rows
    .filter((r) => r.status === 'ready' && r.payload)
    .map((r) => r.payload!);
  if (readyPayloads.length === 0) return prev;

  if (parsed.kind === 'personnel') {
    return {
      ...prev,
      personnel: [...(readyPayloads as Personnel[]), ...prev.personnel],
    };
  }
  if (parsed.kind === 'users') {
    return {
      ...prev,
      users: [...prev.users, ...(readyPayloads as UserAccount[])],
    };
  }
  if (parsed.kind === 'students') {
    const bundles = readyPayloads as StudentImportBundle[];
    const newStudents = bundles.map((b) => b.student);
    const newEnrollments = bundles
      .map((b) => b.enrollment)
      .filter((x): x is StudentEnrollment => Boolean(x));
    const newAdmissions = bundles
      .map((b) => b.admission)
      .filter((x): x is StudentAdmission => Boolean(x));
    const newHistories = bundles.map((b) => b.statusHistory);
    const newGuardians = bundles
      .map((b) => b.guardian)
      .filter((x): x is StudentGuardian => Boolean(x));

    return {
      ...prev,
      students: [...newStudents, ...prev.students],
      studentEnrollments: [...newEnrollments, ...prev.studentEnrollments],
      studentAdmissions: [...newAdmissions, ...prev.studentAdmissions],
      studentStatusHistory: [...newHistories, ...prev.studentStatusHistory],
      studentGuardians: [...newGuardians, ...prev.studentGuardians],
    };
  }
  if (parsed.kind === 'inventory') {
    return {
      ...prev,
      inventoryItems: [...(readyPayloads as InventoryItem[]), ...prev.inventoryItems],
    };
  }
  if (parsed.kind === 'libraryBooks') {
    return {
      ...prev,
      libraryBooks: [...(readyPayloads as LibraryBook[]), ...prev.libraryBooks],
    };
  }
  if (parsed.kind === 'textbooks') {
    return {
      ...prev,
      textbooks: [...(readyPayloads as Textbook[]), ...prev.textbooks],
    };
  }
  if (parsed.kind === 'stationery') {
    return {
      ...prev,
      stationeryItems: [
        ...(readyPayloads as StationeryItem[]),
        ...(prev.stationeryItems || []),
      ],
    };
  }
  return prev;
}
