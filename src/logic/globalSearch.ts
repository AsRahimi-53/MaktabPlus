import type { AppDatabase, ClassSection, Personnel, Student } from '../types/schema';
import { formatClassSectionLabel } from './classLabels';
import {
  canAccessModule,
  isClassSectionAllowedForUser,
  type EffectiveUserAccess,
} from './permissions';

export interface QuickSearchStudentHit {
  kind: 'student';
  id: string;
  code: string;
  title: string;
  subtitle: string;
  student: Student;
}

export interface QuickSearchPersonnelHit {
  kind: 'personnel';
  id: string;
  code: string;
  title: string;
  subtitle: string;
  personnel: Personnel;
}

export interface QuickSearchClassHit {
  kind: 'classSection';
  id: string;
  code: string;
  title: string;
  subtitle: string;
  classSection: ClassSection;
}

export type QuickSearchHit =
  | QuickSearchStudentHit
  | QuickSearchPersonnelHit
  | QuickSearchClassHit;

export interface GlobalSearchResults {
  students: QuickSearchStudentHit[];
  personnel: QuickSearchPersonnelHit[];
  classes: QuickSearchClassHit[];
  totalCount: number;
}

export function searchWorkspaceEntities(
  db: Pick<
    AppDatabase,
    | 'students'
    | 'studentEnrollments'
    | 'personnel'
    | 'positions'
    | 'classSections'
    | 'classes'
    | 'sections'
    | 'schoolYears'
  > | null,
  rawQuery: string,
  access: EffectiveUserAccess,
  activeYearId: string,
  limitPerGroup = 6,
): GlobalSearchResults {
  const q = rawQuery.trim().toLowerCase();
  if (!db || !q) {
    return { students: [], personnel: [], classes: [], totalCount: 0 };
  }

  const csLabelMap = new Map<string, string>();
  for (const cs of db.classSections) {
    csLabelMap.set(cs.Id, formatClassSectionLabel(cs, db.classes, db.sections));
  }

  const students: QuickSearchStudentHit[] = [];
  if (canAccessModule(access, 'students') || canAccessModule(access, 'idcards')) {
    for (const st of db.students) {
      const enrollment =
        db.studentEnrollments.find(
          (e) =>
            e.StudentId === st.Id &&
            e.SchoolYearId === activeYearId &&
            e.Status !== 'Withdrawn',
        ) ||
        db.studentEnrollments.find((e) => e.StudentId === st.Id && e.Status !== 'Withdrawn');

      if (
        access.assignedClassSectionIds.length > 0 &&
        (!enrollment || !isClassSectionAllowedForUser(access, enrollment.ClassSectionId))
      ) {
        continue;
      }

      const fullName = `${st.FirstName} ${st.FatherName} ${st.GrandfatherName}`.trim();
      const shortName = `${st.FirstName} ${st.FatherName}`.trim();
      const haystacks = [
        st.Id,
        st.StudentCode,
        st.FirstName,
        st.FatherName,
        st.GrandfatherName,
        shortName,
        fullName,
        st.TazkiraNumber,
        st.ContactPhone,
      ];

      if (haystacks.some((h) => h && h.toLowerCase().includes(q))) {
        const classLabel = enrollment ? csLabelMap.get(enrollment.ClassSectionId) || '' : '';
        students.push({
          kind: 'student',
          id: st.Id,
          code: st.StudentCode || st.Id,
          title: shortName || st.FirstName,
          subtitle: classLabel ? `${st.StudentCode} · ${classLabel}` : st.StudentCode,
          student: st,
        });
        if (students.length >= limitPerGroup) break;
      }
    }
  }

  const personnel: QuickSearchPersonnelHit[] = [];
  if (canAccessModule(access, 'personnel')) {
    const positionMap = new Map(db.positions.map((p) => [p.Id, p.Name]));
    for (const per of db.personnel) {
      const fullName = `${per.FirstName} ${per.FatherName} ${per.GrandfatherName}`.trim();
      const shortName = `${per.FirstName} ${per.FatherName}`.trim();
      const posTitle = positionMap.get(per.PositionId) || '';
      const haystacks = [
        per.Id,
        per.PersonnelCode,
        per.FirstName,
        per.FatherName,
        per.GrandfatherName,
        shortName,
        fullName,
        per.PersonnelType,
        per.Specialization,
        posTitle,
      ];
      if (haystacks.some((h) => h && h.toLowerCase().includes(q))) {
        personnel.push({
          kind: 'personnel',
          id: per.Id,
          code: per.PersonnelCode || per.Id,
          title: shortName || per.FirstName,
          subtitle: posTitle ? `${per.PersonnelCode} · ${posTitle}` : per.PersonnelCode,
          personnel: per,
        });
        if (personnel.length >= limitPerGroup) break;
      }
    }
  }

  const classes: QuickSearchClassHit[] = [];
  if (canAccessModule(access, 'classes') || canAccessModule(access, 'attendance')) {
    const yearMap = new Map(db.schoolYears.map((y) => [y.Id, y.YearName]));
    const prioritized = [...db.classSections].sort((a, b) => {
      const aActive = a.SchoolYearId === activeYearId ? 0 : 1;
      const bActive = b.SchoolYearId === activeYearId ? 0 : 1;
      return aActive - bActive;
    });

    for (const cs of prioritized) {
      if (!isClassSectionAllowedForUser(access, cs.Id)) continue;
      const label = csLabelMap.get(cs.Id) || cs.Id;
      const cls = db.classes.find((c) => c.Id === cs.ClassId);
      const sec = db.sections.find((s) => s.Id === cs.SectionId);
      const yearName = yearMap.get(cs.SchoolYearId) || '';
      const haystacks = [
        cs.Id,
        label,
        cs.ClassId,
        cs.SectionId,
        cls?.Name || '',
        sec?.Name || '',
        yearName,
      ];
      if (haystacks.some((h) => h && h.toLowerCase().includes(q))) {
        classes.push({
          kind: 'classSection',
          id: cs.Id,
          code: cs.Id,
          title: label,
          subtitle: yearName ? `${yearName} · ${cs.Shift}` : cs.Shift,
          classSection: cs,
        });
        if (classes.length >= limitPerGroup) break;
      }
    }
  }

  return {
    students,
    personnel,
    classes,
    totalCount: students.length + personnel.length + classes.length,
  };
}
