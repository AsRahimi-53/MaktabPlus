import type { AppDatabase, ClassSection, SchoolClass, Section } from '../types/schema';

export function formatClassSectionLabel(
  cs: Pick<ClassSection, 'ClassId' | 'SectionId'> | undefined | null,
  classes: Pick<SchoolClass, 'Id' | 'Name'>[],
  sections: Pick<Section, 'Id' | 'Name'>[],
  fallback = '—',
): string {
  if (!cs) return fallback;
  const clsName = classes.find((c) => c.Id === cs.ClassId)?.Name?.trim() || '';
  const secName = sections.find((s) => s.Id === cs.SectionId)?.Name?.trim() || '';
  if (clsName && secName) return `${clsName} (${secName})`;
  if (clsName) return clsName;
  if (secName) return secName;
  return fallback;
}

export function repairClassSectionsData<
  T extends Pick<AppDatabase, 'classes' | 'sections' | 'classSections'>,
>(db: T): T {
  const classes = Array.isArray(db.classes) ? db.classes : [];
  const sections = Array.isArray(db.sections) ? db.sections : [];
  const classSections = Array.isArray(db.classSections) ? db.classSections : [];
  if (classSections.length === 0) return db;

  const validClassIds = new Set(classes.map((c) => c.Id));
  const validSectionIds = new Set(sections.map((s) => s.Id));
  const onlyClassId = classes.length === 1 ? classes[0].Id : '';
  const onlySectionId = sections.length === 1 ? sections[0].Id : '';

  let changed = false;
  const repaired = classSections.map((cs) => {
    const classValid = Boolean(cs.ClassId && validClassIds.has(cs.ClassId));
    const sectionValid = Boolean(cs.SectionId && validSectionIds.has(cs.SectionId));
    const nextClassId = classValid ? cs.ClassId : onlyClassId || cs.ClassId;
    const nextSectionId = sectionValid ? cs.SectionId : onlySectionId || cs.SectionId;
    if (nextClassId !== cs.ClassId || nextSectionId !== cs.SectionId) {
      changed = true;
      return { ...cs, ClassId: nextClassId, SectionId: nextSectionId };
    }
    return cs;
  });

  return changed ? { ...db, classSections: repaired } : db;
}
