import test from 'node:test';
import assert from 'node:assert/strict';
import QRCode from 'qrcode';
import {
  buildStudentIdCardRecords,
  buildStudentQrPayload,
  computeIdCardValidityRange,
  paginateIdCardsForPrint,
} from './idCard';
import { createEmptyDatabase, initializeInstitutionDatabase } from '../db/emptyDatabase';

test('buildStudentQrPayload includes student name, class, code, and school name and encodes via QRCode', () => {
  const payload = buildStudentQrPayload({
    studentName: 'احمد محمود',
    className: 'لسم ټولګی (الف)',
    studentCode: 'STU-1405-101',
    schoolName: 'خوشحال خان عالي لېسه',
  });
  assert.equal(
    payload,
    'نوم: احمد محمود\nټولګی: لسم ټولګی (الف)\nکوډ: STU-1405-101\nښوونځی: خوشحال خان عالي لېسه',
  );
  const qr = QRCode.create(payload, { errorCorrectionLevel: 'L' });
  assert.ok(qr.modules.size >= 21);
});

test('buildStudentIdCardRecords resolves school, class/section, guardian emergency phone, and filters properly', () => {
  const base = createEmptyDatabase();
  const { nextDb, yearId } = initializeInstitutionDatabase(base, {
    code: 'KH-101',
    name: 'خوشحال خان عالي لېسه',
    institutionType: 'School',
    levelType: 'HighSchool',
    ownershipType: 'Public',
    genderType: 'Boys',
    establishmentYear: 1380,
    province: 'کابل',
    district: 'پنځمه ناحیه',
    address: 'کابل',
    academicYearName: '۱۴۰۵',
    yearStartDate: '1405-01-01',
    yearEndDate: '1405-12-29',
    todayIso: '1405-02-15',
    nowIso: '1405-02-15T09:00:00',
  });

  nextDb.classes.push({
    Id: 'cls-10',
    Name: 'لسم ټولګی',
    Level: 10,
    IsActive: true,
  });
  nextDb.sections.push({ Id: 'sec-a', Name: 'الف', IsActive: true });
  nextDb.classSections.push({
    Id: 'cs-10-a',
    SchoolYearId: yearId,
    ClassId: 'cls-10',
    SectionId: 'sec-a',
    Shift: 'Morning',
    SupervisorPersonnelId: '',
    SupervisorStartDate: '1405-01-01',
    Status: 'Active',
    Notes: '',
  });
  nextDb.students.push(
    {
      Id: 'stu-1',
      StudentCode: 'STU-001',
      FirstName: 'احمد',
      FatherName: 'محمود',
      GrandfatherName: 'کریم',
      Gender: 'Male',
      BirthDate: '1389-03-10',
      Province: 'کابل',
      District: 'پنځمه ناحیه',
      Village: 'خوشحال مېنه',
      TazkiraType: 'Electronic',
      TazkiraNumber: '1400-1122-3344',
      PhotoPath: '',
      ContactPhone: '',
      Status: 'Active',
      CreatedAt: '1405-01-01',
      UpdatedAt: '1405-01-01',
    },
    {
      Id: 'stu-2',
      StudentCode: 'STU-002',
      FirstName: 'بلال',
      FatherName: 'سلیم',
      GrandfatherName: '',
      Gender: 'Male',
      BirthDate: '1390-01-01',
      Province: 'کندهار',
      District: '',
      Village: '',
      TazkiraType: 'Paper',
      TazkiraNumber: '',
      PhotoPath: '',
      ContactPhone: '0700111222',
      Status: 'Graduated',
      CreatedAt: '1405-01-01',
      UpdatedAt: '1405-01-01',
    },
  );
  nextDb.studentEnrollments.push({
    Id: 'enr-1',
    StudentId: 'stu-1',
    SchoolYearId: yearId,
    ClassSectionId: 'cs-10-a',
    EnrollmentDate: '1405-01-01',
    Status: 'Active',
    Notes: '',
  });
  nextDb.studentGuardians.push({
    Id: 'grd-1',
    StudentId: 'stu-1',
    Name: 'محمود',
    Relation: 'پلار',
    Phone: '0799888777',
    Address: 'کابل',
    IsEmergencyContact: true,
  });

  const activeOnly = buildStudentIdCardRecords(nextDb, yearId, { status: 'Active' });
  assert.equal(activeOnly.length, 1);
  assert.equal(activeOnly[0].firstName, 'احمد');
  assert.equal(activeOnly[0].classLabel, 'لسم ټولګی (الف)');
  assert.equal(activeOnly[0].emergencyPhone, '0799888777');
  assert.equal(activeOnly[0].schoolName, 'خوشحال خان عالي لېسه');
  assert.equal(activeOnly[0].expiryDate, '1405-12-29');
  assert.ok(activeOnly[0].qrPayload.includes('احمد محمود'));
  assert.ok(activeOnly[0].qrPayload.includes('لسم ټولګی (الف)'));
  assert.ok(activeOnly[0].qrPayload.includes('STU-001'));
  assert.ok(activeOnly[0].qrPayload.includes('خوشحال خان عالي لېسه'));

  const bySearch = buildStudentIdCardRecords(nextDb, yearId, { search: 'بلال' });
  assert.equal(bySearch.length, 1);
  assert.equal(bySearch[0].studentId, 'stu-2');
  assert.equal(bySearch[0].classLabel, '—');

  const byClass = buildStudentIdCardRecords(nextDb, yearId, { classSectionId: 'cs-10-a' });
  assert.equal(byClass.length, 1);
  assert.equal(byClass[0].studentId, 'stu-1');
});

test('computeIdCardValidityRange and paginateIdCardsForPrint compute clean pages', () => {
  const range = computeIdCardValidityRange(
    [
      {
        Id: 'sy-1405',
        YearName: '۱۴۰۵',
        StartDate: '1405-01-01',
        EndDate: '1405-12-29',
        IsCurrent: true,
        Status: 'Active',
      },
    ],
    'sy-1405',
  );
  assert.equal(range.yearName, '۱۴۰۵');
  assert.equal(range.expiryDate, '1405-12-29');

  const items = [1, 2, 3, 4, 5, 6, 7, 8, 9];
  const pages8 = paginateIdCardsForPrint(items, 8);
  assert.equal(pages8.length, 2);
  assert.equal(pages8[0].length, 8);
  assert.equal(pages8[1].length, 1);
  assert.deepEqual(paginateIdCardsForPrint([], 8), []);
});
