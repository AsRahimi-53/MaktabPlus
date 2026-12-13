import test from 'node:test';
import assert from 'node:assert/strict';
import {
  calculateReferralPricing,
  computeAdminReferralAnalytics,
  countReferralsForReferrer,
  deriveDeterministicReferralCode,
  generateReferralCode,
  isValidReferralCodeFormat,
  MAX_REFERRALS_PER_SCHOOL,
  normalizeReferralCode,
  validateReferralCandidate,
} from './referral';
import type { SchoolLicenseRecord } from '../types/schema';

test('normalizeReferralCode, validation, and generation follow strict format rules', () => {
  assert.equal(MAX_REFERRALS_PER_SCHOOL, 5);
  assert.equal(normalizeReferralCode(' ref-kbl-۱۲۳ '), 'REF-KBL-123');
  assert.equal(isValidReferralCodeFormat('REF-KBL-123'), true);
  assert.equal(isValidReferralCodeFormat('ab'), false);

  const generated = generateReferralCode('Kabul');
  assert.equal(isValidReferralCodeFormat(generated), true);
  assert.ok(generated.startsWith('KAB-'));

  const deterministic = deriveDeterministicReferralCode('a'.repeat(64), 'Kabul');
  assert.ok(deterministic.startsWith('REF-KAB-'));
  assert.equal(isValidReferralCodeFormat(deterministic), true);
});

test('calculateReferralPricing applies optional 10% buyer discount and referrer credit when referred, 0% when direct', () => {
  const direct = calculateReferralPricing({
    baseFeeAmount: 5000,
    hasValidReferral: false,
    buyerDiscountPercent: 10,
    referrerDiscountPercent: 10,
  });
  assert.equal(direct.discountPercent, 0);
  assert.equal(direct.discountAmount, 0);
  assert.equal(direct.netFeeAmount, 5000);
  assert.equal(direct.referrerRewardPercent, 0);
  assert.equal(direct.referrerRewardAmount, 0);

  const referred = calculateReferralPricing({
    baseFeeAmount: 5000,
    hasValidReferral: true,
    buyerDiscountPercent: 10,
    referrerDiscountPercent: 10,
  });
  assert.equal(referred.discountPercent, 10);
  assert.equal(referred.discountAmount, 500);
  assert.equal(referred.netFeeAmount, 4500);
  assert.equal(referred.referrerRewardPercent, 10);
  assert.equal(referred.referrerRewardAmount, 500);

  const customDiscount = calculateReferralPricing({
    baseFeeAmount: 6000,
    hasValidReferral: true,
    buyerDiscountPercent: 10,
    referrerDiscountPercent: 15,
    overrideDiscountPercent: 20,
  });
  assert.equal(customDiscount.discountPercent, 20);
  assert.equal(customDiscount.discountAmount, 1200);
  assert.equal(customDiscount.netFeeAmount, 4800);
  assert.equal(customDiscount.referrerRewardAmount, 900);
});

test('validateReferralCandidate blocks self-referral, inactive codes, and schools that reached 5 referrals', () => {
  const selfCheck = validateReferralCandidate({
    enteredCode: 'REF-SCH-1111',
    targetLicenseId: 'lic-1',
    targetReferralCode: 'REF-SCH-1111',
    targetIsActive: true,
    currentSchoolLicenseId: 'lic-1',
    currentSchoolReferralCode: 'REF-SCH-1111',
  });
  assert.deepEqual(selfCheck, { ok: false, reason: 'selfReferral' });

  const inactiveCheck = validateReferralCandidate({
    enteredCode: 'REF-SCH-2222',
    targetLicenseId: 'lic-2',
    targetReferralCode: 'REF-SCH-2222',
    targetIsActive: false,
    currentSchoolLicenseId: 'lic-1',
  });
  assert.deepEqual(inactiveCheck, { ok: false, reason: 'inactive' });

  const fourthAllowed = validateReferralCandidate({
    enteredCode: 'REF-SCH-2222',
    targetLicenseId: 'lic-2',
    targetReferralCode: 'REF-SCH-2222',
    targetIsActive: true,
    targetInvitedCount: 4,
    currentSchoolLicenseId: 'lic-1',
  });
  assert.deepEqual(fourthAllowed, { ok: true, normalizedCode: 'REF-SCH-2222' });

  const fifthReachedBlocked = validateReferralCandidate({
    enteredCode: 'REF-SCH-2222',
    targetLicenseId: 'lic-2',
    targetReferralCode: 'REF-SCH-2222',
    targetIsActive: true,
    targetInvitedCount: 5,
    currentSchoolLicenseId: 'lic-1',
  });
  assert.deepEqual(fifthReachedBlocked, { ok: false, reason: 'limitReached' });

  const validCheck = validateReferralCandidate({
    enteredCode: ' ref-sch-2222 ',
    targetLicenseId: 'lic-2',
    targetReferralCode: 'REF-SCH-2222',
    targetIsActive: true,
    currentSchoolLicenseId: 'lic-1',
  });
  assert.deepEqual(validCheck, { ok: true, normalizedCode: 'REF-SCH-2222' });
});

test('computeAdminReferralAnalytics and countReferralsForReferrer track the 5-school cap accurately', () => {
  const base: Omit<SchoolLicenseRecord, 'id' | 'schoolName' | 'uniqueCode'> = {
    province: 'Kabul',
    district: 'D1',
    institutionType: 'School',
    levelType: 'HighSchool',
    adminUsername: 'admin',
    adminPassword: 'pass',
    status: 'Active',
    planName: 'Annual',
    feeAmount: 5000,
    expiresAt: '',
    notes: '',
    ownerUid: 'admin-1',
  };

  const licenses: SchoolLicenseRecord[] = [
    {
      ...base,
      id: 'lic-a',
      schoolName: 'School Alpha',
      uniqueCode: 'MK-AAA',
      referralCode: 'REF-ALPHA-1',
      baseFeeAmount: 5000,
      discountPercent: 0,
      discountAmount: 0,
      feeAmount: 5000,
      referredByCode: '',
      referredByLicenseId: '',
      referrerRewardPercent: 0,
      referrerRewardAmount: 0,
      referralRewardSettled: false,
    },
    ...Array.from({ length: 5 }, (_, idx) => ({
      ...base,
      id: `lic-child-${idx + 1}`,
      schoolName: `School Child ${idx + 1}`,
      uniqueCode: `MK-CH-${idx + 1}`,
      referralCode: `REF-CHILD-${idx + 1}`,
      baseFeeAmount: 5000,
      discountPercent: 10,
      discountAmount: 500,
      feeAmount: 4500,
      referredByCode: 'REF-ALPHA-1',
      referredByLicenseId: 'lic-a',
      referrerRewardPercent: 10,
      referrerRewardAmount: 500,
      referralRewardSettled: idx < 2,
    })),
  ];

  assert.equal(countReferralsForReferrer(licenses, 'REF-ALPHA-1', 'lic-a'), 5);
  assert.equal(countReferralsForReferrer(licenses, 'REF-ALPHA-1', 'lic-a', 'lic-child-3'), 4);

  const stats = computeAdminReferralAnalytics(licenses);
  assert.equal(stats.totalSchools, 6);
  assert.equal(stats.activeSchools, 6);
  assert.equal(stats.directSchoolsCount, 1);
  assert.equal(stats.referredSchoolsCount, 5);
  assert.equal(stats.totalGrossRevenue, 30000);
  assert.equal(stats.totalBuyerDiscountsGiven, 2500);
  assert.equal(stats.totalNetRevenue, 27500);

  assert.equal(stats.referrerSummaries.length, 1);
  assert.equal(stats.referrerSummaries[0].referrerSchoolName, 'School Alpha');
  assert.equal(stats.referrerSummaries[0].invitedCount, 5);
  assert.equal(stats.referrerSummaries[0].remainingQuota, 0);
  assert.equal(stats.referrerSummaries[0].isLimitReached, true);
});
