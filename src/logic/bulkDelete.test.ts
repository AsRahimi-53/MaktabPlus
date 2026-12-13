import test from 'node:test';
import assert from 'node:assert/strict';
import { createSeedDatabase } from '../db/seedData';
import {
  applyBulkDelete,
  getBulkDeletePreview,
  getDistinctInventoryCategories,
  getDistinctStationeryCategories,
} from './bulkDelete';

test('students bulk delete by classSection removes only students in that class and cascades linked data', () => {
  const db = createSeedDatabase();

  const previewClass1 = getBulkDeletePreview(
    db,
    { domain: 'students', scope: 'classSection', classSectionId: 'cs-7a' },
    'sy-1405',
  );
  assert.equal(previewClass1.primaryCount, 3);

  const { nextDb, deletedCount } = applyBulkDelete(
    db,
    { domain: 'students', scope: 'classSection', classSectionId: 'cs-7a' },
    'sy-1405',
  );
  assert.equal(deletedCount, 3);
  assert.deepEqual(
    nextDb.students.map((s) => s.Id),
    ['stu-4', 'stu-5'],
  );
  assert.equal(nextDb.studentEnrollments.some((e) => e.StudentId === 'stu-1'), false);
  assert.equal(nextDb.studentEnrollments.some((e) => e.StudentId === 'stu-4'), true);
  assert.equal(nextDb.studentEnrollments.some((e) => e.StudentId === 'stu-5'), true);
  assert.equal(nextDb.grades.some((g) => g.StudentId === 'stu-1'), false);
  assert.equal(nextDb.studentAttendance.some((a) => a.StudentId === 'stu-1'), false);
  // School, classes, personnel, and users must stay untouched
  assert.equal(nextDb.schools.length, 1);
  assert.equal(nextDb.users.length, db.users.length);
  assert.equal(nextDb.personnel.length, db.personnel.length);
});

test('students bulk delete all removes all students while keeping school setup intact', () => {
  const db = createSeedDatabase();
  const { nextDb, deletedCount } = applyBulkDelete(
    db,
    { domain: 'students', scope: 'all' },
    'sy-1405',
  );
  assert.equal(deletedCount, db.students.length);
  assert.equal(nextDb.students.length, 0);
  assert.equal(nextDb.studentEnrollments.length, 0);
  assert.equal(nextDb.studentGuardians.length, 0);
  assert.equal(nextDb.grades.length, 0);
  assert.equal(nextDb.schools.length, 1);
  assert.equal(nextDb.classes.length, db.classes.length);
});

test('personnel bulk delete by category removes only teachers and clears supervisor/teacher references cleanly', () => {
  const db = createSeedDatabase();
  const initialTeachers = db.personnel.filter((p) => p.PersonnelType === 'Teacher').length;
  assert.ok(initialTeachers > 0);

  const { nextDb, deletedCount } = applyBulkDelete(db, {
    domain: 'personnel',
    scope: 'Teacher',
  });
  assert.equal(deletedCount, initialTeachers);
  assert.equal(
    nextDb.personnel.some((p) => p.PersonnelType === 'Teacher'),
    false,
  );
  // Admin, Mudarris, and Support remain
  assert.equal(
    nextDb.personnel.some((p) => p.PersonnelType === 'Admin' || p.PersonnelType === 'Mudarris'),
    true,
  );
  // Supervisor reference on cs-7a (per-2 was Teacher) is cleared cleanly instead of leaving dangling id
  const cs7a = nextDb.classSections.find((cs) => cs.Id === 'cs-7a');
  assert.equal(cs7a?.SupervisorPersonnelId, '');
});

test('personnel bulk delete teachingAll removes both Teacher and Mudarris', () => {
  const db = createSeedDatabase();
  const expected = db.personnel.filter(
    (p) => p.PersonnelType === 'Teacher' || p.PersonnelType === 'Mudarris',
  ).length;
  const { nextDb, deletedCount } = applyBulkDelete(db, {
    domain: 'personnel',
    scope: 'teachingAll',
  });
  assert.equal(deletedCount, expected);
  assert.equal(
    nextDb.personnel.some((p) => p.PersonnelType === 'Teacher' || p.PersonnelType === 'Mudarris'),
    false,
  );
  assert.ok(nextDb.personnel.length > 0);
});

test('stationery bulk delete by category removes matching category, distributions, and syncs warehouse stock', () => {
  const db = createSeedDatabase();
  const cats = getDistinctStationeryCategories(db);
  assert.ok(cats.length >= 1);
  const targetCat = cats[0];
  const remainingOther = (db.stationeryItems || []).filter(
    (st) => st.Category.trim().toLowerCase() !== targetCat.trim().toLowerCase(),
  ).length;

  const { nextDb } = applyBulkDelete(db, {
    domain: 'stationery',
    scope: 'category',
    category: targetCat,
  });
  assert.equal((nextDb.stationeryItems || []).length, remainingOther);
  assert.equal(
    (nextDb.stationeryItems || []).some(
      (st) => st.Category.trim().toLowerCase() === targetCat.trim().toLowerCase(),
    ),
    false,
  );

  const allRes = applyBulkDelete(nextDb, { domain: 'stationery', scope: 'all' });
  assert.equal((allRes.nextDb.stationeryItems || []).length, 0);
  assert.equal(allRes.nextDb.stationeryDistribution.length, 0);
  assert.equal((allRes.nextDb.stationeryReturns || []).length, 0);
});

test('inventory bulk delete by category and all removes matching transactions and clears textbook/stationery links', () => {
  const db = createSeedDatabase();
  const cats = getDistinctInventoryCategories(db);
  assert.ok(cats.length >= 2);
  const targetCat = cats[0];

  const { nextDb } = applyBulkDelete(db, {
    domain: 'inventory',
    scope: 'category',
    category: targetCat,
  });
  assert.equal(
    nextDb.inventoryItems.some(
      (i) => i.Category.trim().toLowerCase() === targetCat.trim().toLowerCase(),
    ),
    false,
  );
  assert.ok(nextDb.inventoryItems.length > 0);

  const allRes = applyBulkDelete(nextDb, { domain: 'inventory', scope: 'all' });
  assert.equal(allRes.nextDb.inventoryItems.length, 0);
  assert.equal(allRes.nextDb.inventoryReceipts.length, 0);
  assert.equal(allRes.nextDb.inventoryIssues.length, 0);
  assert.equal(allRes.nextDb.inventoryConsumption.length, 0);
  assert.equal(allRes.nextDb.inventoryDepreciation.length, 0);
  assert.equal(
    allRes.nextDb.textbooks.some((tb) => Boolean(tb.InventoryItemId)),
    false,
  );
  assert.equal(
    (allRes.nextDb.stationeryItems || []).some((st) => Boolean(st.InventoryItemId)),
    false,
  );
});
