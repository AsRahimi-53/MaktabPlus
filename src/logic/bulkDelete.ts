import type { AppDatabase, AppModuleKey } from '../types/schema';
import { computeStationeryRemaining, computeTextbookRemaining } from './inventoryLibrary';

export type BulkDeleteDomain =
  | 'students'
  | 'personnel'
  | 'stationery'
  | 'textbooks'
  | 'inventory'
  | 'library'
  | 'attendance'
  | 'exams'
  | 'finance'
  | 'timetable'
  | 'plans';

export type BulkDeleteSpec =
  | { domain: 'students'; scope: 'all' | 'unassigned' | 'classSection'; classSectionId?: string }
  | { domain: 'personnel'; scope: 'all' | 'teachingAll' | 'Teacher' | 'Mudarris' | 'Admin' | 'Support' }
  | { domain: 'stationery'; scope: 'all' | 'category'; category?: string }
  | { domain: 'textbooks'; scope: 'all' | 'class'; classId?: string }
  | { domain: 'inventory'; scope: 'all' | 'category'; category?: string }
  | { domain: 'library'; scope: 'all' | 'category'; category?: string }
  | { domain: 'attendance'; scope: 'all' | 'students' | 'personnel' }
  | { domain: 'exams'; scope: 'all' }
  | { domain: 'finance'; scope: 'all' | 'income' | 'expenses' }
  | { domain: 'timetable'; scope: 'all' }
  | { domain: 'plans'; scope: 'all' | 'plans' | 'tasks' };

export interface BulkDeletePreview {
  primaryCount: number;
  linkedCount: number;
  studentIds?: Set<string>;
  personnelIds?: Set<string>;
  stationeryIds?: Set<string>;
  textbookIds?: Set<string>;
  inventoryIds?: Set<string>;
  libraryBookIds?: Set<string>;
}

function norm(val: string | undefined): string {
  return (val || '').trim().toLowerCase();
}

export function getModuleKeyForBulkDomain(domain: BulkDeleteDomain): AppModuleKey {
  switch (domain) {
    case 'students':
      return 'students';
    case 'personnel':
      return 'personnel';
    case 'stationery':
    case 'textbooks':
      return 'textbooks';
    case 'inventory':
      return 'inventory';
    case 'library':
      return 'library';
    case 'attendance':
      return 'attendance';
    case 'exams':
      return 'exams';
    case 'finance':
      return 'finance';
    case 'timetable':
      return 'timetable';
    case 'plans':
      return 'plans';
  }
}

export function getAuditModuleForBulkDomain(domain: BulkDeleteDomain): string {
  switch (domain) {
    case 'students':
      return 'Students';
    case 'personnel':
      return 'Personnel';
    case 'stationery':
      return 'Stationery';
    case 'textbooks':
      return 'Textbooks';
    case 'inventory':
      return 'Inventory';
    case 'library':
      return 'Library';
    case 'attendance':
      return 'Attendance';
    case 'exams':
      return 'Exams';
    case 'finance':
      return 'Finance';
    case 'timetable':
      return 'Timetable';
    case 'plans':
      return 'Plans';
  }
}

export function getDistinctStationeryCategories(db: AppDatabase): string[] {
  const seen = new Map<string, string>();
  for (const item of db.stationeryItems || []) {
    const raw = (item.Category || '').trim();
    if (!raw) continue;
    const key = raw.toLowerCase();
    if (!seen.has(key)) seen.set(key, raw);
  }
  return Array.from(seen.values());
}

export function getDistinctInventoryCategories(db: AppDatabase): string[] {
  const seen = new Map<string, string>();
  for (const item of db.inventoryItems) {
    const raw = (item.Category || '').trim();
    if (!raw) continue;
    const key = raw.toLowerCase();
    if (!seen.has(key)) seen.set(key, raw);
  }
  return Array.from(seen.values());
}

export function getDistinctLibraryCategories(db: AppDatabase): string[] {
  const seen = new Map<string, string>();
  for (const book of db.libraryBooks) {
    const raw = (book.Category || '').trim();
    if (!raw) continue;
    const key = raw.toLowerCase();
    if (!seen.has(key)) seen.set(key, raw);
  }
  return Array.from(seen.values());
}

export function getBulkDeletePreview(
  db: AppDatabase,
  spec: BulkDeleteSpec,
  activeYearId?: string,
): BulkDeletePreview {
  if (spec.domain === 'students') {
    let targetIds: Set<string>;
    if (spec.scope === 'all') {
      targetIds = new Set(db.students.map((s) => s.Id));
    } else if (spec.scope === 'classSection') {
      if (!spec.classSectionId) {
        targetIds = new Set();
      } else {
        targetIds = new Set(
          db.studentEnrollments
            .filter(
              (e) =>
                e.ClassSectionId === spec.classSectionId &&
                e.Status !== 'Withdrawn' &&
                (!activeYearId || e.SchoolYearId === activeYearId),
            )
            .map((e) => e.StudentId),
        );
      }
    } else {
      const assignedIds = new Set(
        db.studentEnrollments
          .filter(
            (e) =>
              e.Status !== 'Withdrawn' &&
              (!activeYearId || e.SchoolYearId === activeYearId),
          )
          .map((e) => e.StudentId),
      );
      targetIds = new Set(db.students.filter((s) => !assignedIds.has(s.Id)).map((s) => s.Id));
    }

    const studentsToDelete = db.students.filter((s) => targetIds.has(s.Id));
    const finalIds = new Set(studentsToDelete.map((s) => s.Id));
    const linkedCount =
      db.studentEnrollments.filter((e) => finalIds.has(e.StudentId)).length +
      db.studentAttendance.filter((a) => finalIds.has(a.StudentId)).length +
      db.grades.filter((g) => finalIds.has(g.StudentId)).length +
      (db.studentEvaluations || []).filter((ev) => finalIds.has(ev.StudentId)).length +
      db.textbookDistribution.filter((d) => finalIds.has(d.StudentId)).length +
      db.stationeryDistribution.filter((d) => finalIds.has(d.StudentId)).length;

    return {
      primaryCount: finalIds.size,
      linkedCount,
      studentIds: finalIds,
    };
  }

  if (spec.domain === 'personnel') {
    const targetList = db.personnel.filter((p) => {
      if (spec.scope === 'all') return true;
      if (spec.scope === 'teachingAll') {
        return p.PersonnelType === 'Teacher' || p.PersonnelType === 'Mudarris';
      }
      return p.PersonnelType === spec.scope;
    });
    const finalIds = new Set(targetList.map((p) => p.Id));
    const linkedCount =
      db.personnelEducation.filter((x) => finalIds.has(x.PersonnelId)).length +
      db.personnelWorkHistory.filter((x) => finalIds.has(x.PersonnelId)).length +
      db.personnelStatusHistory.filter((x) => finalIds.has(x.PersonnelId)).length +
      db.personnelSubjects.filter((x) => finalIds.has(x.PersonnelId)).length +
      db.personnelAttendance.filter((x) => finalIds.has(x.PersonnelId)).length;

    return {
      primaryCount: finalIds.size,
      linkedCount,
      personnelIds: finalIds,
    };
  }

  if (spec.domain === 'stationery') {
    const items = db.stationeryItems || [];
    const matchedItems =
      spec.scope === 'all'
        ? items
        : spec.category
          ? items.filter((st) => norm(st.Category) === norm(spec.category))
          : [];
    const stIds = new Set(matchedItems.map((st) => st.Id));
    const stNames = new Set(matchedItems.map((st) => norm(st.ItemName)));

    const distsCount =
      spec.scope === 'all'
        ? db.stationeryDistribution.length
        : db.stationeryDistribution.filter(
            (d) =>
              (d.StationeryItemId && stIds.has(d.StationeryItemId)) ||
              (!d.StationeryItemId && stNames.has(norm(d.ItemName))),
          ).length;

    const returnsCount =
      spec.scope === 'all'
        ? (db.stationeryReturns || []).length
        : (db.stationeryReturns || []).filter(
            (r) => r.StationeryItemId && stIds.has(r.StationeryItemId),
          ).length;

    return {
      primaryCount: matchedItems.length,
      linkedCount: distsCount + returnsCount,
      stationeryIds: stIds,
    };
  }

  if (spec.domain === 'textbooks') {
    const matched =
      spec.scope === 'all'
        ? db.textbooks
        : spec.classId
          ? db.textbooks.filter((tb) => tb.ClassId === spec.classId)
          : [];
    const tbIds = new Set(matched.map((tb) => tb.Id));
    const dists =
      spec.scope === 'all'
        ? db.textbookDistribution
        : db.textbookDistribution.filter((d) => tbIds.has(d.TextbookId));
    const distIds = new Set(dists.map((d) => d.Id));
    const retsCount =
      spec.scope === 'all'
        ? db.textbookReturns.length
        : db.textbookReturns.filter(
            (r) => distIds.has(r.DistributionId) || (r.TextbookId && tbIds.has(r.TextbookId)),
          ).length;

    return {
      primaryCount: matched.length,
      linkedCount: dists.length + retsCount,
      textbookIds: tbIds,
    };
  }

  if (spec.domain === 'inventory') {
    const matched =
      spec.scope === 'all'
        ? db.inventoryItems
        : spec.category
          ? db.inventoryItems.filter((item) => norm(item.Category) === norm(spec.category))
          : [];
    const invIds = new Set(matched.map((item) => item.Id));
    const linkedCount =
      db.inventoryReceipts.filter((r) => invIds.has(r.ItemId)).length +
      db.inventoryIssues.filter((i) => invIds.has(i.ItemId)).length +
      db.inventoryConsumption.filter((c) => invIds.has(c.ItemId)).length +
      db.inventoryDepreciation.filter((d) => invIds.has(d.ItemId)).length;

    return {
      primaryCount: matched.length,
      linkedCount,
      inventoryIds: invIds,
    };
  }

  if (spec.domain === 'library') {
    const matched =
      spec.scope === 'all'
        ? db.libraryBooks
        : spec.category
          ? db.libraryBooks.filter((b) => norm(b.Category) === norm(spec.category))
          : [];
    const bookIds = new Set(matched.map((b) => b.Id));
    const txCount =
      spec.scope === 'all'
        ? db.libraryTransactions.length
        : db.libraryTransactions.filter((tx) => bookIds.has(tx.BookId)).length;

    return {
      primaryCount: matched.length,
      linkedCount: txCount,
      libraryBookIds: bookIds,
    };
  }

  if (spec.domain === 'attendance') {
    const stuCount = spec.scope === 'personnel' ? 0 : db.studentAttendance.length;
    const perCount = spec.scope === 'students' ? 0 : db.personnelAttendance.length;
    return {
      primaryCount: stuCount + perCount,
      linkedCount: 0,
    };
  }

  if (spec.domain === 'exams') {
    return {
      primaryCount: db.exams.length,
      linkedCount: db.examSubjects.length + db.grades.length + db.gradeChanges.length,
    };
  }

  if (spec.domain === 'finance') {
    const inc = spec.scope === 'expenses' ? 0 : db.income.length;
    const exp = spec.scope === 'income' ? 0 : db.expenses.length;
    return {
      primaryCount: inc + exp,
      linkedCount: 0,
    };
  }

  if (spec.domain === 'timetable') {
    return {
      primaryCount: db.timetable.length,
      linkedCount:
        db.timetableVersions.length +
        db.teacherUnavailablePeriods.length +
        db.classUnavailablePeriods.length +
        (db.subjectUnavailablePeriods || []).length,
    };
  }

  // plans
  const plansCount = spec.scope === 'tasks' ? 0 : db.plans.length;
  const tasksCount = spec.scope === 'plans' ? 0 : db.tasks.length;
  const linked =
    (spec.scope === 'tasks' ? 0 : db.planProgress.length) +
    (spec.scope === 'plans' ? 0 : (db.taskFollowUps || []).length);

  return {
    primaryCount: plansCount + tasksCount,
    linkedCount: linked,
  };
}

export function applyBulkDelete(
  prev: AppDatabase,
  spec: BulkDeleteSpec,
  activeYearId?: string,
): { nextDb: AppDatabase; deletedCount: number; details: string } {
  const preview = getBulkDeletePreview(prev, spec, activeYearId);

  if (spec.domain === 'students') {
    const ids = preview.studentIds || new Set<string>();
    if (ids.size === 0) {
      return { nextDb: prev, deletedCount: 0, details: 'No matching students deleted' };
    }
    const removedGradeIds = new Set(
      prev.grades.filter((g) => ids.has(g.StudentId)).map((g) => g.Id),
    );
    const nextDb: AppDatabase = {
      ...prev,
      students: prev.students.filter((s) => !ids.has(s.Id)),
      studentEnrollments: prev.studentEnrollments.filter((e) => !ids.has(e.StudentId)),
      studentAttendance: prev.studentAttendance.filter((a) => !ids.has(a.StudentId)),
      studentGuardians: prev.studentGuardians.filter((g) => !ids.has(g.StudentId)),
      studentRelatives: prev.studentRelatives.filter((r) => !ids.has(r.StudentId)),
      studentAdmissions: prev.studentAdmissions.filter((a) => !ids.has(a.StudentId)),
      studentStatusHistory: prev.studentStatusHistory.filter((h) => !ids.has(h.StudentId)),
      studentExitHistory: prev.studentExitHistory.filter((x) => !ids.has(x.StudentId)),
      grades: prev.grades.filter((gr) => !ids.has(gr.StudentId)),
      gradeChanges: prev.gradeChanges.filter((gc) => !removedGradeIds.has(gc.GradeId)),
      studentEvaluations: (prev.studentEvaluations || []).filter((ev) => !ids.has(ev.StudentId)),
      libraryTransactions: prev.libraryTransactions.filter((lt) => !ids.has(lt.StudentId)),
      textbookDistribution: prev.textbookDistribution.filter((td) => !ids.has(td.StudentId)),
      textbookReturns: prev.textbookReturns.filter((tr) => !tr.StudentId || !ids.has(tr.StudentId)),
      stationeryDistribution: prev.stationeryDistribution.filter((sd) => !ids.has(sd.StudentId)),
      stationeryReturns: (prev.stationeryReturns || []).filter((sr) => !ids.has(sr.StudentId)),
    };
    return {
      nextDb,
      deletedCount: ids.size,
      details: `Bulk deleted ${ids.size} student(s) [${spec.scope}${spec.classSectionId ? `:${spec.classSectionId}` : ''}]`,
    };
  }

  if (spec.domain === 'personnel') {
    const ids = preview.personnelIds || new Set<string>();
    if (ids.size === 0) {
      return { nextDb: prev, deletedCount: 0, details: 'No matching personnel deleted' };
    }
    const nextDb: AppDatabase = {
      ...prev,
      personnel: prev.personnel.filter((p) => !ids.has(p.Id)),
      personnelEducation: prev.personnelEducation.filter((x) => !ids.has(x.PersonnelId)),
      personnelWorkHistory: prev.personnelWorkHistory.filter((x) => !ids.has(x.PersonnelId)),
      personnelStatusHistory: prev.personnelStatusHistory.filter((x) => !ids.has(x.PersonnelId)),
      personnelSubjects: prev.personnelSubjects.filter((x) => !ids.has(x.PersonnelId)),
      personnelAttendance: prev.personnelAttendance.filter((x) => !ids.has(x.PersonnelId)),
      teacherUnavailablePeriods: prev.teacherUnavailablePeriods.filter(
        (x) => !ids.has(x.PersonnelId),
      ),
      libraryTransactions: prev.libraryTransactions.filter(
        (lt) => !lt.PersonnelId || !ids.has(lt.PersonnelId),
      ),
      classSections: prev.classSections.map((cs) =>
        ids.has(cs.SupervisorPersonnelId)
          ? { ...cs, SupervisorPersonnelId: '', SupervisorStartDate: '' }
          : cs,
      ),
      classSubjects: prev.classSubjects.map((csub) =>
        csub.PersonnelId && ids.has(csub.PersonnelId)
          ? { ...csub, PersonnelId: undefined }
          : csub,
      ),
      examSubjects: prev.examSubjects.map((es) =>
        ids.has(es.TeacherId) ? { ...es, TeacherId: '' } : es,
      ),
      timetable: prev.timetable.map((te) =>
        ids.has(te.PersonnelId) ? { ...te, PersonnelId: '' } : te,
      ),
      users: prev.users.map((u) =>
        ids.has(u.PersonnelId) ? { ...u, PersonnelId: '' } : u,
      ),
    };
    return {
      nextDb,
      deletedCount: ids.size,
      details: `Bulk deleted ${ids.size} personnel record(s) [${spec.scope}]`,
    };
  }

  if (spec.domain === 'stationery') {
    const items = prev.stationeryItems || [];
    if (spec.scope === 'all') {
      const invDeductions = new Map<string, number>();
      for (const st of items) {
        if (st.InventoryItemId) {
          invDeductions.set(
            st.InventoryItemId,
            (invDeductions.get(st.InventoryItemId) || 0) + computeStationeryRemaining(st),
          );
        }
      }
      const nextInv =
        invDeductions.size > 0
          ? prev.inventoryItems.map((inv) => {
              const dec = invDeductions.get(inv.Id);
              return dec ? { ...inv, CurrentQuantity: Math.max(0, inv.CurrentQuantity - dec) } : inv;
            })
          : prev.inventoryItems;

      const count = items.length + prev.stationeryDistribution.length;
      const nextDb: AppDatabase = {
        ...prev,
        stationeryItems: [],
        stationeryDistribution: [],
        stationeryReturns: [],
        inventoryItems: nextInv,
      };
      return {
        nextDb,
        deletedCount: items.length || count,
        details: `Bulk deleted all stationery items (${items.length}) and distributions (${prev.stationeryDistribution.length})`,
      };
    }

    const stIds = preview.stationeryIds || new Set<string>();
    if (stIds.size === 0) {
      return { nextDb: prev, deletedCount: 0, details: 'No matching stationery deleted' };
    }
    const deletedItems = items.filter((st) => stIds.has(st.Id));
    const deletedNames = new Set(deletedItems.map((st) => norm(st.ItemName)));
    const removedDistIds = new Set(
      prev.stationeryDistribution
        .filter(
          (d) =>
            (d.StationeryItemId && stIds.has(d.StationeryItemId)) ||
            (!d.StationeryItemId && deletedNames.has(norm(d.ItemName))),
        )
        .map((d) => d.Id),
    );
    const invDeductions = new Map<string, number>();
    for (const st of deletedItems) {
      if (st.InventoryItemId) {
        invDeductions.set(
          st.InventoryItemId,
          (invDeductions.get(st.InventoryItemId) || 0) + computeStationeryRemaining(st),
        );
      }
    }
    const nextDb: AppDatabase = {
      ...prev,
      stationeryItems: items.filter((st) => !stIds.has(st.Id)),
      stationeryDistribution: prev.stationeryDistribution.filter((d) => !removedDistIds.has(d.Id)),
      stationeryReturns: (prev.stationeryReturns || []).filter(
        (r) =>
          !removedDistIds.has(r.DistributionId) &&
          !(r.StationeryItemId && stIds.has(r.StationeryItemId)),
      ),
      inventoryItems:
        invDeductions.size > 0
          ? prev.inventoryItems.map((inv) => {
              const dec = invDeductions.get(inv.Id);
              return dec ? { ...inv, CurrentQuantity: Math.max(0, inv.CurrentQuantity - dec) } : inv;
            })
          : prev.inventoryItems,
    };
    return {
      nextDb,
      deletedCount: stIds.size,
      details: `Bulk deleted ${stIds.size} stationery item(s) in category "${spec.category || ''}"`,
    };
  }

  if (spec.domain === 'textbooks') {
    if (spec.scope === 'all') {
      const invDeductions = new Map<string, number>();
      for (const tb of prev.textbooks) {
        if (tb.InventoryItemId) {
          invDeductions.set(
            tb.InventoryItemId,
            (invDeductions.get(tb.InventoryItemId) || 0) + computeTextbookRemaining(tb),
          );
        }
      }
      const nextDb: AppDatabase = {
        ...prev,
        textbooks: [],
        textbookDistribution: [],
        textbookReturns: [],
        inventoryItems:
          invDeductions.size > 0
            ? prev.inventoryItems.map((inv) => {
                const dec = invDeductions.get(inv.Id);
                return dec ? { ...inv, CurrentQuantity: Math.max(0, inv.CurrentQuantity - dec) } : inv;
              })
            : prev.inventoryItems,
      };
      return {
        nextDb,
        deletedCount: prev.textbooks.length,
        details: `Bulk deleted all textbooks (${prev.textbooks.length})`,
      };
    }

    const tbIds = preview.textbookIds || new Set<string>();
    if (tbIds.size === 0) {
      return { nextDb: prev, deletedCount: 0, details: 'No matching textbooks deleted' };
    }
    const deletedBooks = prev.textbooks.filter((tb) => tbIds.has(tb.Id));
    const removedDistIds = new Set(
      prev.textbookDistribution.filter((d) => tbIds.has(d.TextbookId)).map((d) => d.Id),
    );
    const invDeductions = new Map<string, number>();
    for (const tb of deletedBooks) {
      if (tb.InventoryItemId) {
        invDeductions.set(
          tb.InventoryItemId,
          (invDeductions.get(tb.InventoryItemId) || 0) + computeTextbookRemaining(tb),
        );
      }
    }
    const nextDb: AppDatabase = {
      ...prev,
      textbooks: prev.textbooks.filter((tb) => !tbIds.has(tb.Id)),
      textbookDistribution: prev.textbookDistribution.filter((d) => !removedDistIds.has(d.Id)),
      textbookReturns: prev.textbookReturns.filter(
        (r) => !removedDistIds.has(r.DistributionId) && !(r.TextbookId && tbIds.has(r.TextbookId)),
      ),
      inventoryItems:
        invDeductions.size > 0
          ? prev.inventoryItems.map((inv) => {
              const dec = invDeductions.get(inv.Id);
              return dec ? { ...inv, CurrentQuantity: Math.max(0, inv.CurrentQuantity - dec) } : inv;
            })
          : prev.inventoryItems,
    };
    return {
      nextDb,
      deletedCount: tbIds.size,
      details: `Bulk deleted ${tbIds.size} textbook(s) for class ${spec.classId || ''}`,
    };
  }

  if (spec.domain === 'inventory') {
    const invIds = preview.inventoryIds || new Set<string>();
    if (invIds.size === 0 && spec.scope !== 'all') {
      return { nextDb: prev, deletedCount: 0, details: 'No matching inventory items deleted' };
    }
    const isAll = spec.scope === 'all';
    const nextDb: AppDatabase = {
      ...prev,
      inventoryItems: isAll ? [] : prev.inventoryItems.filter((i) => !invIds.has(i.Id)),
      inventoryReceipts: isAll
        ? []
        : prev.inventoryReceipts.filter((r) => !invIds.has(r.ItemId)),
      inventoryIssues: isAll
        ? []
        : prev.inventoryIssues.filter((i) => !invIds.has(i.ItemId)),
      inventoryConsumption: isAll
        ? []
        : prev.inventoryConsumption.filter((c) => !invIds.has(c.ItemId)),
      inventoryDepreciation: isAll
        ? []
        : prev.inventoryDepreciation.filter((d) => !invIds.has(d.ItemId)),
      textbooks: prev.textbooks.map((tb) =>
        tb.InventoryItemId && (isAll || invIds.has(tb.InventoryItemId))
          ? { ...tb, InventoryItemId: undefined }
          : tb,
      ),
      stationeryItems: (prev.stationeryItems || []).map((st) =>
        st.InventoryItemId && (isAll || invIds.has(st.InventoryItemId))
          ? { ...st, InventoryItemId: undefined }
          : st,
      ),
    };
    return {
      nextDb,
      deletedCount: isAll ? prev.inventoryItems.length : invIds.size,
      details: isAll
        ? `Bulk deleted all inventory items (${prev.inventoryItems.length}) and transactions`
        : `Bulk deleted ${invIds.size} inventory item(s) in category "${spec.category || ''}"`,
    };
  }

  if (spec.domain === 'library') {
    if (spec.scope === 'all') {
      return {
        nextDb: { ...prev, libraryBooks: [], libraryTransactions: [] },
        deletedCount: prev.libraryBooks.length,
        details: `Bulk deleted all library books (${prev.libraryBooks.length}) and transactions`,
      };
    }
    const bookIds = preview.libraryBookIds || new Set<string>();
    return {
      nextDb: {
        ...prev,
        libraryBooks: prev.libraryBooks.filter((b) => !bookIds.has(b.Id)),
        libraryTransactions: prev.libraryTransactions.filter((tx) => !bookIds.has(tx.BookId)),
      },
      deletedCount: bookIds.size,
      details: `Bulk deleted ${bookIds.size} library book(s) in category "${spec.category || ''}"`,
    };
  }

  if (spec.domain === 'attendance') {
    const clearStudents = spec.scope === 'all' || spec.scope === 'students';
    const clearPersonnel = spec.scope === 'all' || spec.scope === 'personnel';
    const count =
      (clearStudents ? prev.studentAttendance.length : 0) +
      (clearPersonnel ? prev.personnelAttendance.length : 0);
    return {
      nextDb: {
        ...prev,
        studentAttendance: clearStudents ? [] : prev.studentAttendance,
        personnelAttendance: clearPersonnel ? [] : prev.personnelAttendance,
      },
      deletedCount: count,
      details: `Bulk deleted ${count} attendance record(s) [${spec.scope}]`,
    };
  }

  if (spec.domain === 'exams') {
    const count = prev.exams.length;
    return {
      nextDb: {
        ...prev,
        exams: [],
        examSubjects: [],
        grades: [],
        gradeChanges: [],
      },
      deletedCount: count,
      details: `Bulk deleted all exams (${count}), exam subjects, and grades`,
    };
  }

  if (spec.domain === 'finance') {
    const clearInc = spec.scope === 'all' || spec.scope === 'income';
    const clearExp = spec.scope === 'all' || spec.scope === 'expenses';
    const count = (clearInc ? prev.income.length : 0) + (clearExp ? prev.expenses.length : 0);
    return {
      nextDb: {
        ...prev,
        income: clearInc ? [] : prev.income,
        expenses: clearExp ? [] : prev.expenses,
      },
      deletedCount: count,
      details: `Bulk deleted ${count} finance record(s) [${spec.scope}]`,
    };
  }

  if (spec.domain === 'timetable') {
    const count = prev.timetable.length;
    return {
      nextDb: {
        ...prev,
        timetable: [],
        timetableVersions: [],
        teacherUnavailablePeriods: [],
        classUnavailablePeriods: [],
        subjectUnavailablePeriods: [],
      },
      deletedCount: count,
      details: `Bulk deleted all timetable entries (${count}) and constraints`,
    };
  }

  // plans
  const clearPlans = spec.scope === 'all' || spec.scope === 'plans';
  const clearTasks = spec.scope === 'all' || spec.scope === 'tasks';
  const count = (clearPlans ? prev.plans.length : 0) + (clearTasks ? prev.tasks.length : 0);
  return {
    nextDb: {
      ...prev,
      plans: clearPlans ? [] : prev.plans,
      planProgress: clearPlans ? [] : prev.planProgress,
      tasks: clearTasks
        ? []
        : clearPlans
          ? prev.tasks.map((task) => ({ ...task, PlanId: undefined }))
          : prev.tasks,
      taskFollowUps: clearTasks ? [] : prev.taskFollowUps,
    },
    deletedCount: count,
    details: `Bulk deleted ${count} plan/task record(s) [${spec.scope}]`,
  };
}
