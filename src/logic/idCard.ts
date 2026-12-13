import type { AppDatabase, Language, SchoolYear, Student } from '../types/schema';
import { todayShamsiISO } from '../utils/date';
import { formatClassSectionLabel } from './classLabels';

export type IdCardOrientation = 'landscape' | 'portrait';
export type IdCardThemeId = 'emerald' | 'navy' | 'forest' | 'crimson';

export interface IdCardTemplateOptions {
  orientation: IdCardOrientation;
  theme: IdCardThemeId;
  includeBackSide: boolean;
  showFatherName: boolean;
  showPhone: boolean;
  showBirthDate: boolean;
  showQrCode: boolean;
  schoolMotto: string;
  schoolPhone: string;
  issueDate: string;
  expiryDate: string;
  backNotice: string;
}

export interface StudentIdCardRecord {
  studentId: string;
  studentCode: string;
  firstName: string;
  fatherName: string;
  grandfatherName: string;
  gender: Student['Gender'];
  status: Student['Status'];
  birthDate: string;
  photoPath: string;
  className: string;
  sectionName: string;
  classLabel: string;
  academicYearName: string;
  schoolName: string;
  schoolCode: string;
  institutionType: 'School' | 'Madrasa';
  schoolLocation: string;
  emergencyPhone: string;
  address: string;
  issueDate: string;
  expiryDate: string;
  qrPayload: string;
}

export interface IdCardFilterOptions {
  search?: string;
  classSectionId?: string;
  status?: 'ALL' | Student['Status'];
  selectedStudentIds?: string[];
}

export interface IdCardThemePalette {
  id: IdCardThemeId;
  primaryHex: string;
  primaryDarkHex: string;
  accentHex: string;
  tintBgHex: string;
  borderHex: string;
}

export const ID_CARD_THEMES: Record<IdCardThemeId, IdCardThemePalette> = {
  emerald: {
    id: 'emerald',
    primaryHex: '#0F766E',
    primaryDarkHex: '#115E59',
    accentHex: '#14B8A6',
    tintBgHex: '#F0FDFA',
    borderHex: '#99F6E4',
  },
  navy: {
    id: 'navy',
    primaryHex: '#1E3A5F',
    primaryDarkHex: '#152A45',
    accentHex: '#3B82F6',
    tintBgHex: '#EFF6FF',
    borderHex: '#BFDBFE',
  },
  forest: {
    id: 'forest',
    primaryHex: '#14532D',
    primaryDarkHex: '#052E16',
    accentHex: '#22C55E',
    tintBgHex: '#F0FDF4',
    borderHex: '#BBF7D0',
  },
  crimson: {
    id: 'crimson',
    primaryHex: '#7F1D1D',
    primaryDarkHex: '#450A0A',
    accentHex: '#D97706',
    tintBgHex: '#FEF2F2',
    borderHex: '#FECACA',
  },
};

export function buildStudentQrPayload(input: {
  studentName: string;
  className: string;
  studentCode: string;
  schoolName: string;
  lang?: Language;
}): string {
  const clean = (val: string) => val.replace(/[\r\n]+/g, ' ').trim() || '—';
  const lang = input.lang || 'ps';
  const labels =
    lang === 'en'
      ? { name: 'Name', cls: 'Class', code: 'Code', school: 'School' }
      : lang === 'fa'
        ? { name: 'نام', cls: 'صنف', code: 'کد', school: 'مکتب' }
        : { name: 'نوم', cls: 'ټولګی', code: 'کوډ', school: 'ښوونځی' };

  return [
    `${labels.name}: ${clean(input.studentName)}`,
    `${labels.cls}: ${clean(input.className)}`,
    `${labels.code}: ${clean(input.studentCode)}`,
    `${labels.school}: ${clean(input.schoolName)}`,
  ].join('\n');
}

export function computeIdCardValidityRange(
  schoolYears: SchoolYear[],
  activeYearId: string,
): { issueDate: string; expiryDate: string; yearName: string } {
  const year =
    schoolYears.find((y) => y.Id === activeYearId) ||
    schoolYears.find((y) => y.IsCurrent) ||
    schoolYears[0];

  const today = todayShamsiISO();
  const issueDate = today || year?.StartDate || '1405-01-01';
  const expiryDate = year?.EndDate || '1405-12-29';
  const yearName = year?.YearName || '۱۴۰۵';

  return { issueDate, expiryDate, yearName };
}

export function buildStudentIdCardRecords(
  db: Pick<
    AppDatabase,
    | 'schools'
    | 'schoolYears'
    | 'students'
    | 'studentEnrollments'
    | 'studentGuardians'
    | 'classSections'
    | 'classes'
    | 'sections'
  >,
  activeYearId: string,
  filter: IdCardFilterOptions = {},
  validityOverride?: { issueDate?: string; expiryDate?: string },
  lang: Language = 'ps',
): StudentIdCardRecord[] {
  const school = db.schools[0];
  const schoolName = school?.Name || 'MaktabPlus';
  const schoolCode = school?.Code || 'SCH-001';
  const institutionType: 'School' | 'Madrasa' =
    school?.InstitutionType === 'Madrasa' ||
    school?.LevelType === 'Madrasa' ||
    school?.LevelType === 'DarulUloom'
      ? 'Madrasa'
      : 'School';
  const schoolLocation = [school?.District, school?.Province].filter(Boolean).join(' · ');
  const validity = computeIdCardValidityRange(db.schoolYears, activeYearId);
  const issueDate = validityOverride?.issueDate?.trim() || validity.issueDate;
  const expiryDate = validityOverride?.expiryDate?.trim() || validity.expiryDate;

  const query = (filter.search || '').trim().toLowerCase();
  const selectedSet =
    filter.selectedStudentIds && filter.selectedStudentIds.length > 0
      ? new Set(filter.selectedStudentIds)
      : null;

  const records: StudentIdCardRecord[] = [];

  for (const st of db.students) {
    if (selectedSet && !selectedSet.has(st.Id)) continue;
    if (filter.status && filter.status !== 'ALL' && st.Status !== filter.status) continue;

    const enrollment =
      db.studentEnrollments.find(
        (e) =>
          e.StudentId === st.Id &&
          e.SchoolYearId === activeYearId &&
          e.Status !== 'Withdrawn',
      ) ||
      db.studentEnrollments.find((e) => e.StudentId === st.Id && e.Status !== 'Withdrawn');

    if (
      filter.classSectionId &&
      filter.classSectionId !== 'ALL' &&
      enrollment?.ClassSectionId !== filter.classSectionId
    ) {
      continue;
    }

    if (query) {
      const hay = `${st.FirstName} ${st.FatherName} ${st.GrandfatherName} ${st.StudentCode} ${st.ContactPhone}`.toLowerCase();
      if (!hay.includes(query)) continue;
    }

    const cs = enrollment
      ? db.classSections.find((c) => c.Id === enrollment.ClassSectionId)
      : undefined;
    const className = cs ? db.classes.find((c) => c.Id === cs.ClassId)?.Name || '' : '';
    const sectionName = cs ? db.sections.find((s) => s.Id === cs.SectionId)?.Name || '' : '';
    const classLabel = formatClassSectionLabel(cs, db.classes, db.sections);

    const guardian =
      db.studentGuardians.find((g) => g.StudentId === st.Id && g.IsEmergencyContact) ||
      db.studentGuardians.find((g) => g.StudentId === st.Id);

    const emergencyPhone = st.ContactPhone?.trim() || guardian?.Phone?.trim() || '—';
    const address = [st.Province, st.District, st.Village].filter(Boolean).join('، ') || '—';

    records.push({
      studentId: st.Id,
      studentCode: st.StudentCode,
      firstName: st.FirstName,
      fatherName: st.FatherName,
      grandfatherName: st.GrandfatherName,
      gender: st.Gender,
      status: st.Status,
      birthDate: st.BirthDate,
      photoPath: st.PhotoPath,
      className,
      sectionName,
      classLabel,
      academicYearName: validity.yearName,
      schoolName,
      schoolCode,
      institutionType,
      schoolLocation,
      emergencyPhone,
      address,
      issueDate,
      expiryDate,
      qrPayload: buildStudentQrPayload({
        studentName: [st.FirstName, st.FatherName].filter(Boolean).join(' '),
        className: classLabel,
        studentCode: st.StudentCode,
        schoolName,
        lang,
      }),
    });
  }

  return records;
}

export function paginateIdCardsForPrint<T>(cards: T[], perPage: number): T[][] {
  const safePerPage = Math.max(1, Math.floor(perPage));
  if (cards.length === 0) return [];
  const pages: T[][] = [];
  for (let i = 0; i < cards.length; i += safePerPage) {
    pages.push(cards.slice(i, i + safePerPage));
  }
  return pages;
}
