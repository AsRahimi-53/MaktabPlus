import test from 'node:test';
import assert from 'node:assert/strict';
import { buildPersonnelProfileFields, buildStudentProfileFields } from './profileSheet';
import type { Personnel, Student } from '../types/schema';

const samplePerson: Personnel = {
  Id: 'per-1',
  PersonnelCode: 'EMP-1001',
  FirstName: 'رحمت الله',
  FatherName: 'فضل الحق',
  GrandfatherName: 'محمد حسن',
  Gender: 'Male',
  TazkiraType: 'Electronic',
  TazkiraNumber: '1400-0201-00112',
  PhotoPath: '',
  PersonnelType: 'Teacher',
  EducationLevel: 'لیسانس',
  FieldOfStudy: 'ریاضی',
  Specialization: 'فزیک',
  PositionId: 'pos-1',
  BastCode: 'بست ۴',
  Qadam: 'قدم ۲',
  AppointmentDate: '1402-01-15',
  CurrentWorkplace: 'لیسه ابوحنیفه',
  WeeklyTeachingHours: 24,
  WorkShift: 'FullDay',
  Status: 'OnLeave',
  CreatedAt: '1402-01-15',
  UpdatedAt: '1405-01-01',
};

const sampleStudent: Student = {
  Id: 'stu-1',
  StudentCode: 'STU-1405-001',
  FirstName: 'بلال احمد',
  FatherName: 'عبدالولي',
  GrandfatherName: 'ګل محمد',
  Gender: 'Male',
  BirthDate: '1392-03-10',
  Province: 'کابل',
  District: 'ناحیه پنځمه',
  Village: 'خوشحال خان',
  TazkiraType: 'Paper',
  TazkiraNumber: '88412',
  PhotoPath: '',
  ContactPhone: '0700123456',
  Status: 'Active',
  CreatedAt: '1405-01-01',
  UpdatedAt: '1405-01-01',
};

test('buildPersonnelProfileFields localizes WorkShift, Status, PersonnelType, and formats subjects', () => {
  const fields = buildPersonnelProfileFields(samplePerson, {
    lang: 'ps',
    positionName: 'مسلکي ښوونکی',
    subjectNames: ['ریاضی', 'فزیک'],
  });
  const byLabel = new Map(fields.map((f) => [f.label, f.value]));
  assert.equal(byLabel.get('کوډ'), 'EMP-1001');
  assert.equal(byLabel.get('دنده ډول'), 'ښوونکی');
  assert.equal(byLabel.get('بست / وظیفه'), 'مسلکي ښوونکی');
  assert.equal(byLabel.get('کاري شفت'), 'بشپړه ورځ');
  assert.equal(byLabel.get('حالت'), 'رخصت');
  assert.equal(byLabel.get('تدریسي مضامین'), 'ریاضی، فزیک');
});

test('buildStudentProfileFields localizes student profile details in Pashto and English', () => {
  const psFields = buildStudentProfileFields(sampleStudent, {
    lang: 'ps',
    classSectionLabel: 'اووم ټولګی (الف)',
    guardianSummary: 'عبدالولي (پلار) · 0700123456',
    gradesSummary: '۹۰٪ · کامیاب',
    booksStationerySummary: '۲ کتابونه · ۴ قرطاسیه',
  });
  const psMap = new Map(psFields.map((f) => [f.label, f.value]));
  assert.equal(psMap.get('کوډ'), 'STU-1405-001');
  assert.equal(psMap.get('اوسنی ټولګی'), 'اووم ټولګی (الف)');
  assert.equal(psMap.get('حالت'), 'فعال');
  assert.equal(psMap.get('سرپرست / ولي'), 'عبدالولي (پلار) · 0700123456');
  assert.equal(psMap.get('د نمرو اوسط / پایله'), '۹۰٪ · کامیاب');
  assert.equal(psMap.get('کتابونه او قرطاسیه'), '۲ کتابونه · ۴ قرطاسیه');

  const enFields = buildStudentProfileFields(sampleStudent, {
    lang: 'en',
    classSectionLabel: 'Grade 7 (A)',
  });
  const enMap = new Map(enFields.map((f) => [f.label, f.value]));
  assert.equal(enMap.get('Gender'), 'Male');
  assert.equal(enMap.get('Status'), 'Active');
  assert.equal(enMap.get('Guardian'), '—');
});
