import type { ClassSubject, Subject } from '../types/schema';

export interface CurriculumChecklistItem {
  subjectId: string;
  subjectCode: string;
  subjectName: string;
  isActiveSubject: boolean;
  selected: boolean;
  weeklyPeriods: number;
  maxDailyPeriods: number;
  personnelId: string;
  isRequired: boolean;
}

export function buildCurriculumChecklist(
  subjects: Subject[],
  existingClassSubjects: ClassSubject[],
  classSectionId: string,
): CurriculumChecklistItem[] {
  const existingForClass = existingClassSubjects.filter(
    (cs) => cs.ClassSectionId === classSectionId,
  );
  const bySubjectId = new Map(existingForClass.map((cs) => [cs.SubjectId, cs]));

  return subjects.map((sub) => {
    const existing = bySubjectId.get(sub.Id);
    return {
      subjectId: sub.Id,
      subjectCode: sub.Code,
      subjectName: sub.Name,
      isActiveSubject: sub.IsActive,
      selected: Boolean(existing),
      weeklyPeriods: existing?.WeeklyPeriods ?? 4,
      maxDailyPeriods: existing?.MaxDailyPeriods ?? 1,
      personnelId: existing?.PersonnelId || '',
      isRequired: existing ? existing.IsRequired : true,
    };
  });
}

export function applyClassCurriculumSelection(
  existingClassSubjects: ClassSubject[],
  classSectionId: string,
  items: Pick<
    CurriculumChecklistItem,
    'subjectId' | 'selected' | 'weeklyPeriods' | 'maxDailyPeriods' | 'personnelId' | 'isRequired'
  >[],
  createId: () => string,
): ClassSubject[] {
  if (!classSectionId) return existingClassSubjects;

  const existingBySubjectId = new Map(
    existingClassSubjects
      .filter((cs) => cs.ClassSectionId === classSectionId)
      .map((cs) => [cs.SubjectId, cs]),
  );

  const otherClasses = existingClassSubjects.filter(
    (cs) => cs.ClassSectionId !== classSectionId,
  );

  const updatedForClass: ClassSubject[] = items
    .filter((item) => item.selected)
    .map((item) => {
      const prev = existingBySubjectId.get(item.subjectId);
      const weeklyPeriods = Math.max(1, Math.round(Number(item.weeklyPeriods) || 1));
      const maxDailyPeriods = Math.max(
        1,
        Math.min(weeklyPeriods, Math.round(Number(item.maxDailyPeriods) || 1)),
      );
      return {
        Id: prev?.Id || createId(),
        ClassSectionId: classSectionId,
        SubjectId: item.subjectId,
        PersonnelId: item.personnelId || undefined,
        WeeklyPeriods: weeklyPeriods,
        MaxDailyPeriods: maxDailyPeriods,
        IsRequired: item.isRequired,
      };
    });

  return [...otherClasses, ...updatedForClass];
}
