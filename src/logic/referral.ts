import { normalizeDigits, sha256Hex } from './licensing';
import type { ReferralSettingsRecord, SchoolLicenseRecord } from '../types/schema';

export const MAX_REFERRALS_PER_SCHOOL = 5;

export const DEFAULT_REFERRAL_SETTINGS: ReferralSettingsRecord = {
  id: 'global',
  defaultBaseFee: 5000,
  buyerDiscountPercent: 10,
  referrerDiscountPercent: 10,
  currencyLabel: 'AFN',
};

export function normalizeReferralCode(code: string | undefined | null): string {
  return normalizeDigits(code || '')
    .replace(/\s+/g, '')
    .replace(/[^A-Za-z0-9_-]/g, '')
    .trim()
    .toUpperCase()
    .slice(0, 32);
}

export function isValidReferralCodeFormat(code: string | undefined | null): boolean {
  const clean = normalizeReferralCode(code);
  return clean.length >= 4 && clean.length <= 32 && /^[A-Z0-9_-]+$/.test(clean);
}

export function generateReferralCode(seedPrefix = 'REF'): string {
  const cleanPrefix =
    normalizeReferralCode(seedPrefix)
      .replace(/[^A-Z]/g, '')
      .slice(0, 3) || 'REF';
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let part1 = '';
  let part2 = '';
  for (let i = 0; i < 4; i++) {
    part1 += chars[Math.floor(Math.random() * chars.length)];
    part2 += chars[Math.floor(Math.random() * chars.length)];
  }
  return `${cleanPrefix}-${part1}-${part2}`;
}

export function deriveDeterministicReferralCode(licenseId: string, province = ''): string {
  const prefix =
    normalizeReferralCode(province)
      .replace(/[^A-Z]/g, '')
      .slice(0, 3) || 'SCH';
  const hashPart = sha256Hex(`ref|${licenseId}`).slice(0, 6).toUpperCase();
  return `REF-${prefix}-${hashPart}`;
}

export interface ReferralPricingInput {
  baseFeeAmount: number;
  hasValidReferral: boolean;
  buyerDiscountPercent: number;
  referrerDiscountPercent: number;
  overrideDiscountPercent?: number | null;
}

export interface ReferralPricingBreakdown {
  baseFeeAmount: number;
  discountPercent: number;
  discountAmount: number;
  netFeeAmount: number;
  referrerRewardPercent: number;
  referrerRewardAmount: number;
}

function clampPercent(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, Math.min(100, Math.round(value * 100) / 100));
}

function clampMoney(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, Math.min(100_000_000, Math.round(value)));
}

export function calculateReferralPricing(input: ReferralPricingInput): ReferralPricingBreakdown {
  const baseFeeAmount = clampMoney(input.baseFeeAmount);
  const effectiveBuyerPercent =
    input.overrideDiscountPercent !== null && input.overrideDiscountPercent !== undefined
      ? clampPercent(input.overrideDiscountPercent)
      : input.hasValidReferral
        ? clampPercent(input.buyerDiscountPercent)
        : 0;

  const discountAmount = Math.min(
    baseFeeAmount,
    Math.round((baseFeeAmount * effectiveBuyerPercent) / 100),
  );
  const netFeeAmount = Math.max(0, baseFeeAmount - discountAmount);

  const referrerRewardPercent = input.hasValidReferral
    ? clampPercent(input.referrerDiscountPercent)
    : 0;
  const referrerRewardAmount = input.hasValidReferral
    ? Math.round((baseFeeAmount * referrerRewardPercent) / 100)
    : 0;

  return {
    baseFeeAmount,
    discountPercent: effectiveBuyerPercent,
    discountAmount,
    netFeeAmount,
    referrerRewardPercent,
    referrerRewardAmount,
  };
}

export function validateReferralCandidate(params: {
  enteredCode: string;
  targetLicenseId?: string;
  targetReferralCode?: string;
  targetIsActive: boolean;
  targetInvitedCount?: number;
  currentSchoolLicenseId?: string;
  currentSchoolReferralCode?: string;
}):
  | { ok: true; normalizedCode: string }
  | { ok: false; reason: 'empty' | 'invalidFormat' | 'inactive' | 'selfReferral' | 'limitReached' } {
  const normalized = normalizeReferralCode(params.enteredCode);
  if (!normalized) {
    return { ok: false, reason: 'empty' };
  }
  if (!isValidReferralCodeFormat(normalized)) {
    return { ok: false, reason: 'invalidFormat' };
  }
  if (!params.targetIsActive) {
    return { ok: false, reason: 'inactive' };
  }
  if (
    (params.currentSchoolLicenseId &&
      params.targetLicenseId &&
      params.currentSchoolLicenseId === params.targetLicenseId) ||
    (params.currentSchoolReferralCode &&
      normalizeReferralCode(params.currentSchoolReferralCode) === normalized) ||
    (params.targetReferralCode &&
      params.currentSchoolReferralCode &&
      normalizeReferralCode(params.targetReferralCode) ===
        normalizeReferralCode(params.currentSchoolReferralCode))
  ) {
    return { ok: false, reason: 'selfReferral' };
  }
  if (
    typeof params.targetInvitedCount === 'number' &&
    params.targetInvitedCount >= MAX_REFERRALS_PER_SCHOOL
  ) {
    return { ok: false, reason: 'limitReached' };
  }
  return { ok: true, normalizedCode: normalized };
}

export function countReferralsForReferrer(
  licenses: SchoolLicenseRecord[],
  referrerCode: string,
  referrerLicenseId?: string,
  excludeLicenseId?: string,
): number {
  const cleanCode = normalizeReferralCode(referrerCode);
  if (!cleanCode && !referrerLicenseId) return 0;
  return licenses.filter((other) => {
    if (excludeLicenseId && other.id === excludeLicenseId) return false;
    if (referrerLicenseId && other.id === referrerLicenseId) return false;
    const byCode = cleanCode && normalizeReferralCode(other.referredByCode) === cleanCode;
    const byId = referrerLicenseId && other.referredByLicenseId === referrerLicenseId;
    return Boolean(byCode || byId);
  }).length;
}

export interface ReferrerSummaryItem {
  referrerCode: string;
  referrerLicenseId: string;
  referrerSchoolName: string;
  referrerProvince: string;
  referrerStatus: string;
  invitedCount: number;
  remainingQuota: number;
  isLimitReached: boolean;
  referredSchools: SchoolLicenseRecord[];
  generatedNetRevenue: number;
  earnedDiscountTotal: number;
  earnedDiscountPending: number;
  earnedDiscountSettled: number;
}

export interface AdminReferralAnalytics {
  totalSchools: number;
  activeSchools: number;
  referredSchoolsCount: number;
  directSchoolsCount: number;
  totalGrossRevenue: number;
  totalBuyerDiscountsGiven: number;
  totalNetRevenue: number;
  referredNetRevenue: number;
  directNetRevenue: number;
  totalReferrerRewardsEarned: number;
  totalReferrerRewardsPending: number;
  totalReferrerRewardsSettled: number;
  referrerSummaries: ReferrerSummaryItem[];
}

export function computeAdminReferralAnalytics(
  licenses: SchoolLicenseRecord[],
): AdminReferralAnalytics {
  const byId = new Map<string, SchoolLicenseRecord>();
  const byRefCode = new Map<string, SchoolLicenseRecord>();

  for (const lic of licenses) {
    byId.set(lic.id, lic);
    const code = normalizeReferralCode(lic.referralCode);
    if (code) byRefCode.set(code, lic);
  }

  let activeSchools = 0;
  let referredSchoolsCount = 0;
  let directSchoolsCount = 0;
  let totalGrossRevenue = 0;
  let totalBuyerDiscountsGiven = 0;
  let totalNetRevenue = 0;
  let referredNetRevenue = 0;
  let directNetRevenue = 0;
  let totalReferrerRewardsEarned = 0;
  let totalReferrerRewardsPending = 0;
  let totalReferrerRewardsSettled = 0;

  const grouped = new Map<string, ReferrerSummaryItem>();

  // Initialize buckets for every school that has a referralCode so zero-referral schools or active referrers are easy to track
  for (const lic of licenses) {
    const ownCode = normalizeReferralCode(lic.referralCode);
    if (ownCode) {
      grouped.set(ownCode, {
        referrerCode: ownCode,
        referrerLicenseId: lic.id,
        referrerSchoolName: lic.schoolName,
        referrerProvince: lic.province,
        referrerStatus: lic.status,
        invitedCount: 0,
        remainingQuota: MAX_REFERRALS_PER_SCHOOL,
        isLimitReached: false,
        referredSchools: [],
        generatedNetRevenue: 0,
        earnedDiscountTotal: 0,
        earnedDiscountPending: 0,
        earnedDiscountSettled: 0,
      });
    }
  }

  for (const lic of licenses) {
    if (lic.status === 'Active') activeSchools++;

    const netFee = clampMoney(lic.feeAmount || 0);
    const baseFee =
      lic.baseFeeAmount !== undefined && lic.baseFeeAmount >= netFee
        ? clampMoney(lic.baseFeeAmount)
        : clampMoney(netFee + (lic.discountAmount || 0));
    const buyerDiscount =
      lic.discountAmount !== undefined
        ? clampMoney(lic.discountAmount)
        : Math.max(0, baseFee - netFee);

    totalGrossRevenue += baseFee;
    totalBuyerDiscountsGiven += buyerDiscount;
    totalNetRevenue += netFee;

    const refCode = normalizeReferralCode(lic.referredByCode);
    const referrerFromId = lic.referredByLicenseId ? byId.get(lic.referredByLicenseId) : undefined;
    const referrerFromCode = refCode ? byRefCode.get(refCode) : undefined;
    const matchedReferrer = referrerFromId || referrerFromCode;

    if (refCode || matchedReferrer) {
      referredSchoolsCount++;
      referredNetRevenue += netFee;

      const rewardAmt = clampMoney(lic.referrerRewardAmount || 0);
      totalReferrerRewardsEarned += rewardAmt;
      if (lic.referralRewardSettled) {
        totalReferrerRewardsSettled += rewardAmt;
      } else {
        totalReferrerRewardsPending += rewardAmt;
      }

      const bucketKey =
        normalizeReferralCode(matchedReferrer?.referralCode) || refCode || lic.referredByLicenseId || 'EXTERNAL';
      const existingBucket = grouped.get(bucketKey) || {
        referrerCode: bucketKey,
        referrerLicenseId: matchedReferrer?.id || lic.referredByLicenseId || '',
        referrerSchoolName: matchedReferrer?.schoolName || bucketKey,
        referrerProvince: matchedReferrer?.province || '',
        referrerStatus: matchedReferrer?.status || 'Active',
        invitedCount: 0,
        remainingQuota: MAX_REFERRALS_PER_SCHOOL,
        isLimitReached: false,
        referredSchools: [],
        generatedNetRevenue: 0,
        earnedDiscountTotal: 0,
        earnedDiscountPending: 0,
        earnedDiscountSettled: 0,
      };

      existingBucket.invitedCount += 1;
      existingBucket.remainingQuota = Math.max(
        0,
        MAX_REFERRALS_PER_SCHOOL - existingBucket.invitedCount,
      );
      existingBucket.isLimitReached = existingBucket.invitedCount >= MAX_REFERRALS_PER_SCHOOL;
      existingBucket.referredSchools.push(lic);
      existingBucket.generatedNetRevenue += netFee;
      existingBucket.earnedDiscountTotal += rewardAmt;
      if (lic.referralRewardSettled) {
        existingBucket.earnedDiscountSettled += rewardAmt;
      } else {
        existingBucket.earnedDiscountPending += rewardAmt;
      }
      grouped.set(bucketKey, existingBucket);
    } else {
      directSchoolsCount++;
      directNetRevenue += netFee;
    }
  }

  const referrerSummaries = Array.from(grouped.values())
    .filter((item) => item.invitedCount > 0)
    .sort((a, b) => {
      if (b.invitedCount !== a.invitedCount) return b.invitedCount - a.invitedCount;
      return b.generatedNetRevenue - a.generatedNetRevenue;
    });

  return {
    totalSchools: licenses.length,
    activeSchools,
    referredSchoolsCount,
    directSchoolsCount,
    totalGrossRevenue,
    totalBuyerDiscountsGiven,
    totalNetRevenue,
    referredNetRevenue,
    directNetRevenue,
    totalReferrerRewardsEarned,
    totalReferrerRewardsPending,
    totalReferrerRewardsSettled,
    referrerSummaries,
  };
}
