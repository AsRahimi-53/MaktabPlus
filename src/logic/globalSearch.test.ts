import test from 'node:test';
import assert from 'node:assert/strict';
import { createSeedDatabase } from '../db/seedData';
import { resolveEffectiveUserAccess } from './permissions';
import { searchWorkspaceEntities } from './globalSearch';

test('searchWorkspaceEntities matches students, personnel, and classes by name or ID/code accurately', () => {
  const db = createSeedDatabase();
  const adminAccess = resolveEffectiveUserAccess(db.users[0], db.roles);

  // Match student by StudentCode or ID
  const firstStu = db.students[0];
  const byStuCode = searchWorkspaceEntities(db, firstStu.StudentCode, adminAccess, 'sy-1405');
  assert.ok(byStuCode.students.some((h) => h.id === firstStu.Id));

  // Match student by first name
  const byStuName = searchWorkspaceEntities(db, firstStu.FirstName, adminAccess, 'sy-1405');
  assert.ok(byStuName.students.some((h) => h.id === firstStu.Id));

  // Match personnel by PersonnelCode and name
  const firstStaff = db.personnel[0];
  const byStaffCode = searchWorkspaceEntities(db, firstStaff.PersonnelCode, adminAccess, 'sy-1405');
  assert.ok(byStaffCode.personnel.some((h) => h.id === firstStaff.Id));

  const byStaffName = searchWorkspaceEntities(db, firstStaff.FirstName, adminAccess, 'sy-1405');
  assert.ok(byStaffName.personnel.some((h) => h.id === firstStaff.Id));

  // Match class section by formatted label or ID
  const firstCs = db.classSections[0];
  const byCsId = searchWorkspaceEntities(db, firstCs.Id, adminAccess, 'sy-1405');
  assert.ok(byCsId.classes.some((h) => h.id === firstCs.Id));

  const byCsLabel = searchWorkspaceEntities(db, 'اووم', adminAccess, 'sy-1405');
  assert.ok(byCsLabel.classes.length >= 1);

  // Empty query returns nothing
  const empty = searchWorkspaceEntities(db, '   ', adminAccess, 'sy-1405');
  assert.equal(empty.totalCount, 0);
});

test('searchWorkspaceEntities respects user module permissions and class-section scoping', () => {
  const db = createSeedDatabase();
  const scopedTeacher = {
    Id: 'usr-scoped',
    Username: 'teacher_7a',
    PasswordHash: '123',
    RoleId: 'role-teacher',
    PersonnelId: 'per-1',
    IsActive: true,
    LastLogin: '1405-01-01',
    AllowedModules: ['attendance' as const],
    ReadOnlyModules: [],
    Restrictions: { canCreate: true, canEdit: true, canDelete: false, canExport: false },
    AssignedClassSectionIds: ['cs-7a'],
    AttendanceStudentsOnly: true,
  };
  const access = resolveEffectiveUserAccess(scopedTeacher, db.roles);

  // Should NOT return personnel or students outside cs-7a or classes outside cs-7a
  const resStaff = searchWorkspaceEntities(db, db.personnel[0].FirstName, access, 'sy-1405');
  assert.equal(resStaff.personnel.length, 0);

  const resCs8a = searchWorkspaceEntities(db, 'cs-8a', access, 'sy-1405');
  assert.equal(resCs8a.classes.length, 0);

  const resCs7a = searchWorkspaceEntities(db, 'cs-7a', access, 'sy-1405');
  assert.equal(resCs7a.classes.length, 1);
});
