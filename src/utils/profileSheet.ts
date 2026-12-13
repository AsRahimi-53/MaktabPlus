import { TRANSLATIONS } from '../i18n/translations';
import { formatShamsiDate } from './date';
import {
  getPersonnelStatusLabel,
  getPersonnelTypeLabel,
  getStudentStatusLabel,
  getWorkShiftLabel,
} from './labels';
import type { Language, Personnel, Student } from '../types/schema';

export interface ProfileFieldItem {
  label: string;
  value: string;
  mono?: boolean;
}

const tri = (lang: Language, ps: string, fa: string, en: string) =>
  lang === 'ps' ? ps : lang === 'fa' ? fa : en;

export function buildPersonnelProfileFields(
  person: Personnel,
  opts: {
    lang: Language;
    positionName?: string;
    subjectNames?: string[];
  },
): ProfileFieldItem[] {
  const { lang, positionName, subjectNames } = opts;
  const bundle = TRANSLATIONS[lang] || TRANSLATIONS.ps;

  return [
    { label: bundle.code, value: person.PersonnelCode, mono: true },
    { label: bundle.common.firstName, value: person.FirstName },
    { label: bundle.common.fatherName, value: person.FatherName },
    { label: bundle.common.grandfatherName, value: person.GrandfatherName || '—' },
    {
      label: bundle.common.gender,
      value: person.Gender === 'Male' ? bundle.common.male : bundle.common.female,
    },
    {
      label: bundle.common.tazkiraType,
      value:
        person.TazkiraType === 'Electronic'
          ? bundle.common.electronic
          : bundle.common.paper,
    },
    { label: bundle.common.tazkiraNumber, value: person.TazkiraNumber || '—', mono: true },
    {
      label: tri(lang, 'دنده ډول', 'نوع وظیفه', 'Personnel Type'),
      value: getPersonnelTypeLabel(person.PersonnelType, lang),
    },
    {
      label: tri(lang, 'بست / وظیفه', 'بست / وظیفه', 'Position'),
      value: positionName || getPersonnelTypeLabel(person.PersonnelType, lang),
    },
    {
      label: tri(lang, 'بست کوډ / قدم', 'کد بست / قدم', 'Bast / Qadam'),
      value: [person.BastCode, person.Qadam].filter(Boolean).join(' · ') || '—',
    },
    {
      label: tri(lang, 'تحصیلي سطحه', 'سطح تحصیلات', 'Education Level'),
      value: person.EducationLevel || '—',
    },
    {
      label: tri(lang, 'رشته / تخصص', 'رشته / تخصص', 'Field / Specialization'),
      value: [person.FieldOfStudy, person.Specialization].filter(Boolean).join(' · ') || '—',
    },
    {
      label: tri(lang, 'تقرر نېټه', 'تاریخ تقرر', 'Appointment Date'),
      value: formatShamsiDate(person.AppointmentDate, lang),
      mono: true,
    },
    {
      label: tri(lang, 'کاري ځای', 'محل وظیفه', 'Workplace'),
      value: person.CurrentWorkplace || '—',
    },
    {
      label: tri(lang, 'هفته وار ساعتونه', 'ساعات هفته‌وار', 'Weekly Hours'),
      value: String(person.WeeklyTeachingHours ?? 0),
      mono: true,
    },
    {
      label: tri(lang, 'کاري شفت', 'شفت کاری', 'Work Shift'),
      value: getWorkShiftLabel(person.WorkShift, lang),
    },
    {
      label: bundle.status,
      value: getPersonnelStatusLabel(person.Status, lang),
    },
    {
      label: tri(lang, 'تدریسي مضامین', 'مضامین تدریسی', 'Assigned Subjects'),
      value: subjectNames && subjectNames.length > 0 ? subjectNames.join('، ') : '—',
    },
  ];
}

export function buildStudentProfileFields(
  student: Student,
  opts: {
    lang: Language;
    classSectionLabel?: string;
    guardianSummary?: string;
    gradesSummary?: string;
    booksStationerySummary?: string;
  },
): ProfileFieldItem[] {
  const { lang, classSectionLabel, guardianSummary, gradesSummary, booksStationerySummary } = opts;
  const bundle = TRANSLATIONS[lang] || TRANSLATIONS.ps;

  const base: ProfileFieldItem[] = [
    { label: bundle.code, value: student.StudentCode, mono: true },
    { label: bundle.common.firstName, value: student.FirstName },
    { label: bundle.common.fatherName, value: student.FatherName },
    { label: bundle.common.grandfatherName, value: student.GrandfatherName || '—' },
    {
      label: bundle.common.gender,
      value: student.Gender === 'Male' ? bundle.common.male : bundle.common.female,
    },
    {
      label: tri(lang, 'زیږون نېټه', 'تاریخ تولد', 'Birth Date'),
      value: formatShamsiDate(student.BirthDate, lang),
      mono: true,
    },
    {
      label: tri(lang, 'اوسنی ټولګی', 'صنف فعلی', 'Class Section'),
      value: classSectionLabel || '—',
    },
    { label: bundle.common.province, value: student.Province || '—' },
    { label: bundle.common.district, value: student.District || '—' },
    { label: bundle.common.village, value: student.Village || '—' },
    {
      label: bundle.common.tazkiraType,
      value:
        student.TazkiraType === 'Electronic'
          ? bundle.common.electronic
          : bundle.common.paper,
    },
    { label: bundle.common.tazkiraNumber, value: student.TazkiraNumber || '—', mono: true },
    { label: bundle.common.phone, value: student.ContactPhone || '—', mono: true },
    {
      label: bundle.status,
      value: getStudentStatusLabel(student.Status, lang),
    },
    {
      label: tri(lang, 'سرپرست / ولي', 'ولی / سرپرست', 'Guardian'),
      value: guardianSummary || '—',
    },
  ];

  if (gradesSummary) {
    base.push({
      label: tri(lang, 'د نمرو اوسط / پایله', 'اوسط نمرات / نتیجه', 'Grades Summary'),
      value: gradesSummary,
    });
  }
  if (booksStationerySummary) {
    base.push({
      label: tri(lang, 'کتابونه او قرطاسیه', 'کتب و قرطاسیه', 'Books & Stationery'),
      value: booksStationerySummary,
    });
  }

  return base;
}
