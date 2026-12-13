import test from 'node:test';
import assert from 'node:assert/strict';
import {
  getDistributionStatusLabel,
  getEnrollmentStatusLabel,
  getExamResultLabel,
  getInventoryConditionLabel,
  getLibraryBookConditionLabel,
  getLibraryLoanStatusLabel,
  getPersonnelStatusLabel,
  getPersonnelTypeLabel,
  getPlanPeriodLabel,
  getPlanStatusLabel,
  getPriorityLabel,
  getShamsiMonthLabel,
  getStudentStatusLabel,
  getTaskStatusLabel,
  getWorkShiftLabel,
} from './labels';

test('getWorkShiftLabel localizes Morning, Afternoon, FullDay in Pashto, Dari, and English', () => {
  assert.equal(getWorkShiftLabel('Morning', 'ps'), 'سهار');
  assert.equal(getWorkShiftLabel('Afternoon', 'ps'), 'مازدیګر');
  assert.equal(getWorkShiftLabel('FullDay', 'ps'), 'بشپړه ورځ');

  assert.equal(getWorkShiftLabel('Morning', 'fa'), 'صبح');
  assert.equal(getWorkShiftLabel('Afternoon', 'fa'), 'عصر');
  assert.equal(getWorkShiftLabel('FullDay', 'fa'), 'تمام روز');

  assert.equal(getWorkShiftLabel('FullDay', 'en'), 'Full Day');
});

test('getPersonnelStatusLabel localizes Active, OnLeave, Transferred, Retired', () => {
  assert.equal(getPersonnelStatusLabel('Active', 'ps'), 'فعال');
  assert.equal(getPersonnelStatusLabel('OnLeave', 'ps'), 'رخصت');
  assert.equal(getPersonnelStatusLabel('Transferred', 'ps'), 'تبدیل شوی');
  assert.equal(getPersonnelStatusLabel('Retired', 'ps'), 'تقاعد');

  assert.equal(getPersonnelStatusLabel('Retired', 'fa'), 'متقاعد');
  assert.equal(getPersonnelStatusLabel('OnLeave', 'en'), 'On Leave');
});

test('getPersonnelTypeLabel and getStudentStatusLabel localize all enum options', () => {
  assert.equal(getPersonnelTypeLabel('Teacher', 'ps'), 'ښوونکی');
  assert.equal(getPersonnelTypeLabel('Mudarris', 'ps'), 'مدرس');
  assert.equal(getPersonnelTypeLabel('Admin', 'ps'), 'اداري');
  assert.equal(getPersonnelTypeLabel('Support', 'ps'), 'خدماتي / تحویلدار');

  assert.equal(getStudentStatusLabel('Active', 'ps'), 'فعال');
  assert.equal(getStudentStatusLabel('Suspended', 'ps'), 'تعلیق');
  assert.equal(getStudentStatusLabel('Graduated', 'ps'), 'فارغ');
  assert.equal(getStudentStatusLabel('Transferred', 'ps'), 'تبدیل شوی');
  assert.equal(getStudentStatusLabel('Dropped', 'ps'), 'منفک');

  assert.equal(getEnrollmentStatusLabel('Promoted', 'ps'), 'ارتقا شوی');
  assert.equal(getExamResultLabel('Pass', 'ps'), 'کامیاب');
  assert.equal(getExamResultLabel('Conditional', 'ps'), 'مشروط');

  assert.equal(getInventoryConditionLabel('New', 'ps'), 'نوی');
  assert.equal(getInventoryConditionLabel('Good', 'ps'), 'ښه');
  assert.equal(getInventoryConditionLabel('Fair', 'ps'), 'منځنی');
  assert.equal(getInventoryConditionLabel('Damaged', 'ps'), 'خراب شوی');
  assert.equal(getInventoryConditionLabel('Damaged', 'fa'), 'خراب‌شده');
  assert.equal(getInventoryConditionLabel('Good', 'en'), 'Good');
});

test('library condition, loan status, and distribution status helpers localize cleanly', () => {
  assert.equal(getLibraryBookConditionLabel('Worn', 'ps'), 'کارول شوی / زوړ');
  assert.equal(getLibraryBookConditionLabel('Lost', 'fa'), 'گم‌شده');
  assert.equal(getLibraryLoanStatusLabel('Borrowed', 'ps'), 'امانت / توزیع شوی');
  assert.equal(getLibraryLoanStatusLabel('Overdue', 'ps'), 'وخت تېر / ناوخته');
  assert.equal(getDistributionStatusLabel('Distributed', 'ps'), 'توزیع شوی');
  assert.equal(getDistributionStatusLabel('Partial', 'fa'), 'برگشت جزئی');
  assert.equal(getDistributionStatusLabel('Returned', 'en'), 'Returned');
});

test('plan, task, priority, and Shamsi month helpers localize cleanly', () => {
  assert.equal(getPlanPeriodLabel('Annual', 'ps'), 'کلنی پلان');
  assert.equal(getPlanPeriodLabel('Monthly', 'ps'), 'میاشتینی پلان');
  assert.equal(getPlanPeriodLabel('Monthly', 'fa'), 'پلان ماهوار');
  assert.equal(getPlanStatusLabel('InProgress', 'ps'), 'په جریان کې');
  assert.equal(getPlanStatusLabel('OnHold', 'fa'), 'متوقف / تعویق');
  assert.equal(getPriorityLabel('High', 'ps'), 'لوړ لومړیتوب');
  assert.equal(getTaskStatusLabel('Overdue', 'ps'), 'وخت تېر / ناوخته');
  assert.equal(getShamsiMonthLabel(8, 'ps'), 'لړم');
  assert.equal(getShamsiMonthLabel(8, 'fa'), 'عقرب');
  assert.equal(getShamsiMonthLabel(0, 'ps'), '—');
});

test('label helpers fall back gracefully on unknown values', () => {
  assert.equal(getWorkShiftLabel('Night', 'ps'), 'Night');
  assert.equal(getPersonnelStatusLabel('Custom', 'ps'), 'Custom');
  assert.equal(getStudentStatusLabel('Unknown', 'en'), 'Unknown');
});
