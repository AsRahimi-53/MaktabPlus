import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Award,
  Building2,
  Check,
  CheckCircle2,
  ClipboardList,
  Copy,
  Edit2,
  Gift,
  LogOut,
  Plus,
  RefreshCw,
  Save,
  Search,
  Trash2,
  TrendingUp,
  Users,
  XCircle,
} from 'lucide-react';
import { useDatabase } from '../context/DatabaseContext';
import { useI18n } from '../context/I18nContext';
import { BrandLogo } from './common/BrandLogo';
import { Field, inputClassName, selectClassName } from './common/FormField';
import { ConfirmModal, Modal } from './common/Modal';
import { StatusText } from './common/StatusText';
import {
  deleteLicensedSchool,
  deleteRegistrationRequestOnline,
  fetchReferralSettingsOnline,
  listLicensedSchools,
  listRegistrationRequestsOnline,
  saveLicensedSchool,
  saveReferralSettingsOnline,
  signInSuperAdminWithEmailPassword,
  signOutSuperAdmin,
  syncReferralCodeAggregatesOnline,
  updateRegistrationRequestStatusOnline,
} from '../firebase/client';
import {
  checkLicenseStatus,
  classifySuperAdminAuthError,
  durationPresetToDays,
  generateOfflineSignedCode,
  generateUniqueLicenseCode,
  isValidShamsiExpiryDate,
  normalizeShamsiExpiryInput,
  normalizeUniqueCode,
  type LicenseDurationPreset,
} from '../logic/licensing';
import {
  calculateReferralPricing,
  computeAdminReferralAnalytics,
  countReferralsForReferrer,
  DEFAULT_REFERRAL_SETTINGS,
  generateReferralCode,
  isValidReferralCodeFormat,
  MAX_REFERRALS_PER_SCHOOL,
  normalizeReferralCode,
} from '../logic/referral';
import { addDaysShamsi, formatShamsiDate, todayShamsiISO } from '../utils/date';
import type {
  LicenseStatus,
  ReferralSettingsRecord,
  SchoolLicenseRecord,
  SchoolRegistrationRequestRecord,
} from '../types/schema';

interface LicenseFormState {
  previousId?: string;
  previousReferralCode?: string;
  approvingRequestId?: string;
  province: string;
  district: string;
  schoolName: string;
  institutionType: 'School' | 'Madrasa';
  uniqueCode: string;
  referralCode: string;
  referredByCode: string;
  referredByLicenseId: string;
  baseFeeAmount: number;
  discountPercent: number;
  feeAmount: number;
  referrerRewardPercent: number;
  referrerRewardAmount: number;
  referralRewardSettled: boolean;
  status: LicenseStatus;
  durationPreset: LicenseDurationPreset;
  expiresAt: string;
  notes: string;
}

const EMPTY_FORM: LicenseFormState = {
  province: '',
  district: '',
  schoolName: '',
  institutionType: 'School',
  uniqueCode: '',
  referralCode: '',
  referredByCode: '',
  referredByLicenseId: '',
  baseFeeAmount: 5000,
  discountPercent: 0,
  feeAmount: 5000,
  referrerRewardPercent: 0,
  referrerRewardAmount: 0,
  referralRewardSettled: false,
  status: 'Active',
  durationPreset: '1y',
  expiresAt: '',
  notes: '',
};

export const SuperAdminView: React.FC = () => {
  const {
    superAdminUser,
    setSuperAdminPortalOpen,
    setSuperAdminWorkspaceMode,
    superAdminTab: adminTab,
    setSuperAdminTab: setAdminTab,
  } = useDatabase();
  const { dir, t, tri } = useI18n();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [signingIn, setSigningIn] = useState(false);
  const [authError, setAuthError] = useState('');

  const [licenses, setLicenses] = useState<SchoolLicenseRecord[]>([]);
  const [registrationRequests, setRegistrationRequests] = useState<SchoolRegistrationRequestRecord[]>([]);
  const [referralSettings, setReferralSettings] = useState<ReferralSettingsRecord>(
    DEFAULT_REFERRAL_SETTINGS,
  );
  const [settingsDraft, setSettingsDraft] = useState<ReferralSettingsRecord>(
    DEFAULT_REFERRAL_SETTINGS,
  );
  const [savingSettings, setSavingSettings] = useState(false);

  const [loadingList, setLoadingList] = useState(false);
  const [banner, setBanner] = useState<{ text: string; tone: 'success' | 'danger' } | null>(null);
  const [search, setSearch] = useState('');
  const [referralFilter, setReferralFilter] = useState<'all' | 'referred' | 'direct'>('all');

  const [modalOpen, setModalOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');
  const [form, setForm] = useState<LicenseFormState>(EMPTY_FORM);
  const [deleteTarget, setDeleteTarget] = useState<SchoolLicenseRecord | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const BackIcon = dir === 'rtl' ? ArrowRight : ArrowLeft;

  const fetchAllAdminData = useCallback(async () => {
    if (!superAdminUser) return;
    setLoadingList(true);
    try {
      const [list, settings, reqs] = await Promise.all([
        listLicensedSchools(),
        fetchReferralSettingsOnline(),
        listRegistrationRequestsOnline().catch(() => [] as SchoolRegistrationRequestRecord[]),
      ]);
      setLicenses(list);
      setReferralSettings(settings);
      setSettingsDraft(settings);
      setRegistrationRequests(reqs);
      void syncReferralCodeAggregatesOnline(list);
    } catch (err) {
      setBanner({
        text: err instanceof Error ? err.message : tri('د معلوماتو لوستلو کې ستونزه راغله.', 'خطا در خواندن لیست.', 'Failed to load schools.'),
        tone: 'danger',
      });
    } finally {
      setLoadingList(false);
    }
  }, [superAdminUser, tri]);

  useEffect(() => {
    if (superAdminUser) {
      void fetchAllAdminData();
    } else {
      setLicenses([]);
      setRegistrationRequests([]);
    }
  }, [superAdminUser, fetchAllAdminData]);

  const analytics = useMemo(() => computeAdminReferralAnalytics(licenses), [licenses]);

  const invitedCountByLicenseId = useMemo(() => {
    const map = new Map<string, number>();
    for (const s of analytics.referrerSummaries) {
      if (s.referrerLicenseId) {
        map.set(s.referrerLicenseId, s.invitedCount);
      }
    }
    return map;
  }, [analytics.referrerSummaries]);

  const pendingRequestsCount = useMemo(
    () => registrationRequests.filter((r) => r.status === 'Pending').length,
    [registrationRequests],
  );

  const handleEmailPasswordSignIn = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError('');
    setSigningIn(true);
    try {
      await signInSuperAdminWithEmailPassword(email, password);
      setPassword('');
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      const code = classifySuperAdminAuthError(msg);
      if (code === 'unauthorizedEmail') {
        setAuthError(
          tri(
            'یوازې مجاز سوپر اډمین ایمیل ته د ننوتلو اجازه شته.',
            'فقط ایمیل مجاز سوپر ادمین اجازه ورود دارد.',
            'Only the authorized Super Admin email is allowed.',
          ),
        );
      } else if (code === 'emailNotVerified') {
        setAuthError(
          tri(
            'مجاز ایمیل لا تایید شوی نه دی؛ د تایید لینک ستاسو ایمیل ته واستول شو، لومړی یې تایید کړئ.',
            'ایمیل مجاز هنوز تایید نشده است؛ لینک تایید به ایمیل شما ارسال شد، ابتدا آن را تایید کنید.',
            'Your email is not verified yet. A verification link has been sent to your email.',
          ),
        );
      } else if (code === 'providerDisabled') {
        setAuthError(
          tri(
            'په Firebase Console کې Email/Password ننوتل فعال کړئ (Authentication -> Sign-in method -> Email/Password).',
            'در Firebase Console گزینه Email/Password را فعال کنید.',
            'Enable Email/Password sign-in provider in Firebase Console.',
          ),
        );
      } else {
        setAuthError(
          tri(
            'ایمیل یا پټنوم ناسم دی.',
            'ایمیل یا رمز عبور نادرست است.',
            'Invalid email or password.',
          ),
        );
      }
    } finally {
      setSigningIn(false);
    }
  };

  const applyPricingToForm = useCallback(
    (
      prev: LicenseFormState,
      overrides: Partial<Pick<LicenseFormState, 'baseFeeAmount' | 'referredByCode' | 'referredByLicenseId' | 'discountPercent' | 'referrerRewardPercent'>>,
    ): LicenseFormState => {
      const baseFee = overrides.baseFeeAmount ?? prev.baseFeeAmount;
      const nextReferredByCode =
        overrides.referredByCode !== undefined
          ? normalizeReferralCode(overrides.referredByCode)
          : prev.referredByCode;
      const matchedReferrer = nextReferredByCode
        ? licenses.find(
            (l) =>
              l.id !== prev.previousId &&
              normalizeReferralCode(l.referralCode) === nextReferredByCode,
          )
        : undefined;
      const hasReferral = Boolean(nextReferredByCode);

      const discountPercentToUse =
        overrides.discountPercent !== undefined
          ? overrides.discountPercent
          : overrides.referredByCode !== undefined
            ? hasReferral
              ? referralSettings.buyerDiscountPercent
              : 0
            : prev.discountPercent;

      const referrerRewardPercentToUse =
        overrides.referrerRewardPercent !== undefined
          ? overrides.referrerRewardPercent
          : overrides.referredByCode !== undefined
            ? hasReferral
              ? referralSettings.referrerDiscountPercent
              : 0
            : prev.referrerRewardPercent;

      const pricing = calculateReferralPricing({
        baseFeeAmount: baseFee,
        hasValidReferral: hasReferral,
        buyerDiscountPercent: discountPercentToUse,
        referrerDiscountPercent: referrerRewardPercentToUse,
        overrideDiscountPercent: discountPercentToUse,
      });

      return {
        ...prev,
        ...overrides,
        referredByCode: nextReferredByCode,
        referredByLicenseId:
          overrides.referredByLicenseId !== undefined
            ? overrides.referredByLicenseId
            : matchedReferrer?.id || '',
        baseFeeAmount: pricing.baseFeeAmount,
        discountPercent: pricing.discountPercent,
        feeAmount: pricing.netFeeAmount,
        referrerRewardPercent: hasReferral ? referrerRewardPercentToUse : 0,
        referrerRewardAmount: hasReferral ? pricing.referrerRewardAmount : 0,
      };
    },
    [licenses, referralSettings],
  );

  const openCreateModal = () => {
    setFormError('');
    setForm({
      ...EMPTY_FORM,
      uniqueCode: generateUniqueLicenseCode('MK'),
      referralCode: generateReferralCode('REF'),
      baseFeeAmount: referralSettings.defaultBaseFee,
      feeAmount: referralSettings.defaultBaseFee,
      durationPreset: '1y',
      expiresAt: addDaysShamsi(new Date(), 365),
    });
    setModalOpen(true);
  };

  const openApproveRequestModal = (req: SchoolRegistrationRequestRecord) => {
    setFormError('');
    const refCode = normalizeReferralCode(req.referralCode);
    const matchedReferrer = refCode
      ? licenses.find((l) => normalizeReferralCode(l.referralCode) === refCode)
      : undefined;
    const baseFee = req.baseFeeAmount || referralSettings.defaultBaseFee;
    const buyerPercent = refCode
      ? req.discountPercent || referralSettings.buyerDiscountPercent
      : 0;
    const referrerPercent = refCode ? referralSettings.referrerDiscountPercent : 0;
    const pricing = calculateReferralPricing({
      baseFeeAmount: baseFee,
      hasValidReferral: Boolean(refCode),
      buyerDiscountPercent: buyerPercent,
      referrerDiscountPercent: referrerPercent,
      overrideDiscountPercent: buyerPercent,
    });

    setForm({
      ...EMPTY_FORM,
      approvingRequestId: req.id,
      province: req.province,
      district: req.district,
      schoolName: req.schoolName,
      institutionType: req.institutionType,
      uniqueCode: generateUniqueLicenseCode(req.province || 'MK'),
      referralCode: generateReferralCode(req.province || 'REF'),
      referredByCode: refCode,
      referredByLicenseId: matchedReferrer?.id || '',
      baseFeeAmount: pricing.baseFeeAmount,
      discountPercent: pricing.discountPercent,
      feeAmount: req.netFeeAmount || pricing.netFeeAmount,
      referrerRewardPercent: pricing.referrerRewardPercent,
      referrerRewardAmount: pricing.referrerRewardAmount,
      referralRewardSettled: false,
      status: 'Active',
      durationPreset: '1y',
      expiresAt: addDaysShamsi(new Date(), 365),
      notes: req.contactPhone ? `Contact: ${req.contactPhone}` : '',
    });
    setModalOpen(true);
  };

  const openEditModal = (rec: SchoolLicenseRecord) => {
    setFormError('');
    const baseFee = rec.baseFeeAmount ?? rec.feeAmount + (rec.discountAmount || 0);
    setForm({
      previousId: rec.id,
      previousReferralCode: rec.referralCode,
      province: rec.province,
      district: rec.district,
      schoolName: rec.schoolName,
      institutionType: rec.institutionType,
      uniqueCode: rec.uniqueCode,
      referralCode: rec.referralCode || generateReferralCode(rec.province || 'REF'),
      referredByCode: rec.referredByCode || '',
      referredByLicenseId: rec.referredByLicenseId || '',
      baseFeeAmount: baseFee,
      discountPercent: rec.discountPercent || 0,
      feeAmount: rec.feeAmount,
      referrerRewardPercent: rec.referrerRewardPercent || 0,
      referrerRewardAmount: rec.referrerRewardAmount || 0,
      referralRewardSettled: Boolean(rec.referralRewardSettled),
      status: rec.status,
      durationPreset: rec.expiresAt ? 'custom' : 'unlimited',
      expiresAt: rec.expiresAt || '',
      notes: rec.notes || '',
    });
    setModalOpen(true);
  };

  const handleDurationPresetChange = (preset: LicenseDurationPreset) => {
    const days = durationPresetToDays(preset);
    if (preset === 'unlimited') {
      setForm((prev) => ({ ...prev, durationPreset: preset, expiresAt: '' }));
    } else if (days !== null) {
      setForm((prev) => ({
        ...prev,
        durationPreset: preset,
        expiresAt: addDaysShamsi(new Date(), days),
      }));
    } else {
      setForm((prev) => ({ ...prev, durationPreset: preset }));
    }
  };

  const handleSaveLicense = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');
    const normalizedExpiry = normalizeShamsiExpiryInput(form.expiresAt);
    if (
      !form.province.trim() ||
      !form.district.trim() ||
      !form.schoolName.trim() ||
      normalizeUniqueCode(form.uniqueCode).length < 4
    ) {
      setFormError(
        tri(
          'ولایت، ولسوالي، نوم او لږ تر لږه ۴ توري کوډ اړین دي.',
          'ولایت، ولسوالی، نام و کود حداقل ۴ حرفی ضروری است.',
          'Province, district, school name, and 4+ character code are required.',
        ),
      );
      return;
    }

    const cleanOwnReferral = normalizeReferralCode(form.referralCode);
    if (cleanOwnReferral && !isValidReferralCodeFormat(cleanOwnReferral)) {
      setFormError(
        tri(
          'د ښوونځي ریفرل کوډ باید لږ تر لږه ۴ انګلیسي توري/شمېرې ولري.',
          'کود ریفرل باید حداقل ۴ حرف/عدد انگلیسی باشد.',
          'Own referral code must be 4-32 alphanumeric characters.',
        ),
      );
      return;
    }

    const cleanReferredBy = normalizeReferralCode(form.referredByCode);
    if (cleanReferredBy && cleanOwnReferral && cleanReferredBy === cleanOwnReferral) {
      setFormError(
        tri(
          'یو ښوونځی نشي کولی خپل ځان ته ریفرل کوډ وکاروي.',
          'یک مکتب نمی‌تواند کود ریفرل خودش را ثبت کند.',
          'A school cannot refer itself.',
        ),
      );
      return;
    }

    if (normalizedExpiry && !isValidShamsiExpiryDate(normalizedExpiry)) {
      setFormError(
        tri(
          'د فعالیت پای نېټه باید په سم هجري لمریز شکل (YYYY-MM-DD، لکه 1406-01-01) ولیکل شي.',
          'تاریخ پایان فعالیت باید به شکل هجری شمسی (YYYY-MM-DD، مثلاً 1406-01-01) باشد.',
          'Expiry date must be a valid Shamsi date (YYYY-MM-DD, e.g. 1406-01-01).',
        ),
      );
      return;
    }

    const discountAmt = Math.max(0, Math.round(form.baseFeeAmount - form.feeAmount));
    const matchedReferrer = cleanReferredBy
      ? licenses.find(
          (l) =>
            l.id !== form.previousId &&
            normalizeReferralCode(l.referralCode) === cleanReferredBy,
        )
      : undefined;

    if (cleanReferredBy) {
      const currentAssignedCount = countReferralsForReferrer(
        licenses,
        cleanReferredBy,
        matchedReferrer?.id || form.referredByLicenseId || undefined,
        form.previousId,
      );
      if (currentAssignedCount >= MAX_REFERRALS_PER_SCHOOL) {
        setFormError(
          tri(
            `دا بلنه‌ورکوونکی ښوونځی مخکې ۵ ښوونځي ثبت کړي دي؛ له ۵ څخه زیات ښوونځي نشي ثبتولی.`,
            `این مکتب قبلاً ۵ مکتب معرفی کرده است؛ بیش از ۵ مکتب مجاز نیست.`,
            `This referring school has already reached the maximum of ${MAX_REFERRALS_PER_SCHOOL} referred schools.`,
          ),
        );
        return;
      }
    }

    setSaving(true);
    try {
      const saved = await saveLicensedSchool({
        previousId: form.previousId,
        previousReferralCode: form.previousReferralCode,
        province: form.province,
        district: form.district,
        schoolName: form.schoolName,
        institutionType: form.institutionType,
        levelType: form.institutionType === 'Madrasa' ? 'Madrasa' : 'HighSchool',
        uniqueCode: form.uniqueCode,
        adminUsername: 'admin',
        adminPassword: normalizeUniqueCode(form.uniqueCode),
        status: form.status,
        planName: normalizedExpiry ? `Timed (${normalizedExpiry})` : 'Unlimited',
        feeAmount: form.feeAmount,
        baseFeeAmount: Math.max(form.baseFeeAmount, form.feeAmount),
        discountPercent: form.discountPercent,
        discountAmount: discountAmt,
        referralCode: cleanOwnReferral || undefined,
        referredByCode: cleanReferredBy,
        referredByLicenseId: matchedReferrer?.id || form.referredByLicenseId || '',
        referrerRewardPercent: cleanReferredBy ? form.referrerRewardPercent : 0,
        referrerRewardAmount: cleanReferredBy ? form.referrerRewardAmount : 0,
        referralRewardSettled: cleanReferredBy ? form.referralRewardSettled : false,
        expiresAt: normalizedExpiry,
        notes: form.notes,
      });

      if (form.approvingRequestId) {
        await updateRegistrationRequestStatusOnline(
          form.approvingRequestId,
          'Approved',
          `Issued Code: ${saved.uniqueCode}`,
        );
      }

      setModalOpen(false);
      setBanner({
        text: tri(
          `«${saved.schoolName}» ثبت شو (کوډ: ${saved.uniqueCode} · ریفرل: ${saved.referralCode || '—'}).`,
          `«${saved.schoolName}» ثبت شد (کود: ${saved.uniqueCode} · ریفرل: ${saved.referralCode || '—'}).`,
          `Saved ${saved.schoolName} (Code: ${saved.uniqueCode}, Ref: ${saved.referralCode || '—'}).`,
        ),
        tone: 'success',
      });
      await fetchAllAdminData();
    } catch (err) {
      const errMsg = err instanceof Error ? err.message : '';
      setFormError(
        errMsg.includes('REFERRAL_LIMIT_REACHED')
          ? tri(
              `دا ریفرل کوډ خپل اعظمي حد (۵ ښوونځي) ته رسېدلی دی.`,
              `این کود ریفرل به سقف مجاز (۵ مکتب) رسیده است.`,
              `This referral code has reached its 5-school maximum limit.`,
            )
          : errMsg || tri('د ثبت پر مهال ستونزه راغله.', 'خطا در ثبت.', 'Save failed.'),
      );
    } finally {
      setSaving(false);
    }
  };

  const handleToggleStatus = async (rec: SchoolLicenseRecord) => {
    const nextStatus: LicenseStatus = rec.status === 'Active' ? 'Suspended' : 'Active';
    try {
      await saveLicensedSchool({
        previousId: rec.id,
        previousReferralCode: rec.referralCode,
        province: rec.province,
        district: rec.district,
        schoolName: rec.schoolName,
        institutionType: rec.institutionType,
        levelType: rec.levelType,
        uniqueCode: rec.uniqueCode,
        adminUsername: rec.adminUsername,
        adminPassword: rec.adminPassword,
        status: nextStatus,
        planName: rec.planName,
        feeAmount: rec.feeAmount,
        baseFeeAmount: rec.baseFeeAmount,
        discountPercent: rec.discountPercent,
        discountAmount: rec.discountAmount,
        referralCode: rec.referralCode,
        referredByCode: rec.referredByCode,
        referredByLicenseId: rec.referredByLicenseId,
        referrerRewardPercent: rec.referrerRewardPercent,
        referrerRewardAmount: rec.referrerRewardAmount,
        referralRewardSettled: rec.referralRewardSettled,
        expiresAt: rec.expiresAt,
        notes: rec.notes,
      });
      await fetchAllAdminData();
    } catch (err) {
      setBanner({
        text: err instanceof Error ? err.message : 'Status update failed',
        tone: 'danger',
      });
    }
  };

  const handleToggleRewardSettled = async (rec: SchoolLicenseRecord) => {
    try {
      await saveLicensedSchool({
        previousId: rec.id,
        previousReferralCode: rec.referralCode,
        province: rec.province,
        district: rec.district,
        schoolName: rec.schoolName,
        institutionType: rec.institutionType,
        levelType: rec.levelType,
        uniqueCode: rec.uniqueCode,
        adminUsername: rec.adminUsername,
        adminPassword: rec.adminPassword,
        status: rec.status,
        planName: rec.planName,
        feeAmount: rec.feeAmount,
        baseFeeAmount: rec.baseFeeAmount,
        discountPercent: rec.discountPercent,
        discountAmount: rec.discountAmount,
        referralCode: rec.referralCode,
        referredByCode: rec.referredByCode,
        referredByLicenseId: rec.referredByLicenseId,
        referrerRewardPercent: rec.referrerRewardPercent,
        referrerRewardAmount: rec.referrerRewardAmount,
        referralRewardSettled: !rec.referralRewardSettled,
        expiresAt: rec.expiresAt,
        notes: rec.notes,
      });
      await fetchAllAdminData();
    } catch (err) {
      setBanner({
        text: err instanceof Error ? err.message : 'Failed to update reward settlement',
        tone: 'danger',
      });
    }
  };

  const handleSaveGlobalSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingSettings(true);
    try {
      const saved = await saveReferralSettingsOnline(settingsDraft);
      setReferralSettings(saved);
      setSettingsDraft(saved);
      setBanner({
        text: tri(
          'د فیس او ریفرل نړیوال تنظیمات ثبت شول.',
          'تنظیمات عمومی فیس و ریفرل ذخیره شد.',
          'Global pricing & referral settings saved.',
        ),
        tone: 'success',
      });
    } catch (err) {
      setBanner({
        text: err instanceof Error ? err.message : 'Failed to save referral settings',
        tone: 'danger',
      });
    } finally {
      setSavingSettings(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    try {
      await deleteLicensedSchool(deleteTarget.id, deleteTarget.referralCode);
      setDeleteTarget(null);
      await fetchAllAdminData();
    } catch (err) {
      setBanner({
        text: err instanceof Error ? err.message : 'Delete failed',
        tone: 'danger',
      });
    }
  };

  const handleCopyCredentials = async (rec: SchoolLicenseRecord) => {
    const offlineCode = generateOfflineSignedCode({
      province: rec.province,
      district: rec.district,
      schoolName: rec.schoolName,
      institutionType: rec.institutionType,
      levelType: rec.levelType,
      uniqueCode: rec.uniqueCode,
      expiresAt: rec.expiresAt,
    });
    const text = [
      `ولایت: ${rec.province}`,
      `ولسوالي: ${rec.district}`,
      `مکتب/مدرسه: ${rec.schoolName}`,
      `ځانګړی کوډ: ${rec.uniqueCode}`,
      `د دې ښوونځي ریفرل کوډ: ${rec.referralCode || '—'}`,
      `د فعالیت وخت: ${rec.expiresAt ? `تر ${rec.expiresAt}` : 'بې‌محدودیته'}`,
      `افلاین کوډ: ${offlineCode}`,
    ].join('\n');

    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(rec.id);
      setTimeout(() => setCopiedId(null), 2000);
    } catch {
      setBanner({ text, tone: 'success' });
    }
  };

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return licenses.filter((l) => {
      const isReferred = Boolean(l.referredByCode || l.referredByLicenseId);
      if (referralFilter === 'referred' && !isReferred) return false;
      if (referralFilter === 'direct' && isReferred) return false;
      if (!q) return true;
      return (
        l.schoolName.toLowerCase().includes(q) ||
        l.province.toLowerCase().includes(q) ||
        l.district.toLowerCase().includes(q) ||
        l.uniqueCode.toLowerCase().includes(q) ||
        (l.referralCode || '').toLowerCase().includes(q) ||
        (l.referredByCode || '').toLowerCase().includes(q)
      );
    });
  }, [licenses, search, referralFilter]);

  if (!superAdminUser) {
    return (
      <div
        dir={dir}
        data-testid="super-admin-login-view"
        className="min-h-screen bg-[#EEF4F3] flex items-center justify-center p-4"
      >
        <form
          onSubmit={handleEmailPasswordSignIn}
          className="max-w-sm w-full rounded-2xl border border-slate-200 bg-white p-6 space-y-4 shadow-xs"
        >
          <div className="flex items-center justify-between gap-2 border-b border-slate-100 pb-3">
            <div className="flex items-center gap-2.5">
              <div className="rounded-xl bg-white border border-slate-200/90 p-1 shrink-0">
                <BrandLogo size={42} variant="full" title={t.appName} />
              </div>
              <div>
                <div className="text-[11px] font-semibold text-teal-800">{t.appName}</div>
                <h1 className="text-sm font-bold text-slate-900">
                  {tri('د سوپر اډمین ننوتل', 'ورود سوپر ادمین', 'Super Admin Login')}
                </h1>
              </div>
            </div>
            <button
              type="button"
              data-testid="super-admin-back-btn"
              onClick={() => setSuperAdminPortalOpen(false)}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              <BackIcon className="w-3.5 h-3.5" />
              <span>{t.back}</span>
            </button>
          </div>

          {authError && (
            <div
              role="alert"
              data-testid="super-admin-auth-error"
              className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-900"
            >
              {authError}
            </div>
          )}

          <Field label={tri('ایمیل', 'ایمیل', 'Email')} required>
            {(id) => (
              <input
                id={id}
                type="email"
                dir="ltr"
                data-testid="super-admin-email-input"
                className={inputClassName}
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
              />
            )}
          </Field>

          <Field label={t.password} required>
            {(id) => (
              <input
                id={id}
                type="password"
                data-testid="super-admin-password-input"
                className={inputClassName}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
              />
            )}
          </Field>

          <button
            type="submit"
            disabled={signingIn}
            data-testid="super-admin-signin-btn"
            className="w-full rounded-xl bg-teal-700 py-2.5 text-sm font-semibold text-white hover:bg-teal-800 disabled:opacity-60 cursor-pointer"
          >
            {signingIn
              ? tri('د ننوتلو په حال کې...', 'در حال ورود...', 'Signing in...')
              : tri('ننوتل', 'ورود', 'Sign In')}
          </button>
        </form>
      </div>
    );
  }

  return (
    <div dir={dir} data-testid="super-admin-portal" className="min-h-screen bg-[#F3F7F6] text-slate-900">
      <header className="sticky top-0 z-30 border-b border-slate-200 bg-white px-4 lg:px-8 h-14 flex items-center justify-between gap-4">
        <div className="flex items-center gap-2.5">
          <div className="rounded-lg bg-white border border-slate-200/90 p-0.5 shrink-0">
            <BrandLogo size={30} variant="mark" title={t.appName} />
          </div>
          <div>
            <h1 className="text-sm font-bold text-slate-900">
              {t.appName} — {tri('د سوپر اډمین او ریفرل کنټرول ډشبورډ', 'داشبورد مدیریت و سیستم ریفرل', 'Super Admin & Referral Control Dashboard')}
            </h1>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => void fetchAllAdminData()}
            disabled={loadingList}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loadingList ? 'animate-spin' : ''}`} />
            <span>{tri('تازه‌کول', 'تازه‌سازی', 'Refresh')}</span>
          </button>
          <button
            type="button"
            data-testid="super-admin-signout-btn"
            onClick={async () => {
              await signOutSuperAdmin();
              setSuperAdminWorkspaceMode(false);
              setSuperAdminPortalOpen(false);
            }}
            className="inline-flex items-center gap-1.5 rounded-lg border border-rose-200 bg-rose-50 px-3 py-1.5 text-xs font-medium text-rose-800 hover:bg-rose-100 cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>{tri('وتل', 'خروج', 'Sign Out')}</span>
          </button>
        </div>
      </header>

      <main className="max-w-6xl mx-auto px-4 lg:px-8 py-6 space-y-5">
        {banner && (
          <div
            className={`flex items-center justify-between gap-3 rounded-xl border px-4 py-2.5 text-xs font-medium ${
              banner.tone === 'success'
                ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
                : 'border-rose-200 bg-rose-50 text-rose-900'
            }`}
          >
            <span>{banner.text}</span>
            <button
              type="button"
              onClick={() => setBanner(null)}
              className="text-xs font-bold opacity-70 hover:opacity-100 cursor-pointer"
            >
              ×
            </button>
          </div>
        )}

        {/* Executive KPI Cards */}
        <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
          <div className="rounded-xl border border-slate-200 bg-white p-4 space-y-1.5">
            <div className="flex items-center justify-between text-xs text-slate-500">
              <span>{tri('ثبت شوي ښوونځي', 'مکاتب ثبت‌شده', 'Total Schools')}</span>
              <Building2 className="w-4 h-4 text-teal-700" />
            </div>
            <div className="text-2xl font-bold text-slate-900 font-mono-num">
              {analytics.totalSchools}
            </div>
            <div className="text-[11px] text-slate-500">
              {tri(`فعال: ${analytics.activeSchools} · بند/ختم: ${analytics.totalSchools - analytics.activeSchools}`, `فعال: ${analytics.activeSchools}`, `Active: ${analytics.activeSchools}`)}
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-4 space-y-1.5">
            <div className="flex items-center justify-between text-xs text-slate-500">
              <span>{tri('خالصه ګټه / ټول عاید', 'عواید / مفاد خالص', 'Total Net Revenue')}</span>
              <TrendingUp className="w-4 h-4 text-emerald-700" />
            </div>
            <div className="text-2xl font-bold text-emerald-800 font-mono-num">
              {analytics.totalNetRevenue.toLocaleString()} {referralSettings.currencyLabel}
            </div>
            <div className="text-[11px] text-slate-500">
              {tri(
                `اصلي: ${analytics.totalGrossRevenue.toLocaleString()} · تخفیف: -${analytics.totalBuyerDiscountsGiven.toLocaleString()}`,
                `اصلی: ${analytics.totalGrossRevenue.toLocaleString()} · تخفیف: -${analytics.totalBuyerDiscountsGiven.toLocaleString()}`,
                `Gross: ${analytics.totalGrossRevenue.toLocaleString()} · Disc: -${analytics.totalBuyerDiscountsGiven.toLocaleString()}`,
              )}
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-4 space-y-1.5">
            <div className="flex items-center justify-between text-xs text-slate-500">
              <span>{tri('د ریفرل له لارې راغلي', 'ثبت‌نام با ریفرل', 'Referred Schools')}</span>
              <Users className="w-4 h-4 text-teal-700" />
            </div>
            <div className="text-2xl font-bold text-slate-900 font-mono-num">
              {analytics.referredSchoolsCount}
            </div>
            <div className="text-[11px] text-slate-500">
              {tri(
                `عاید: ${analytics.referredNetRevenue.toLocaleString()} · مستقیم: ${analytics.directSchoolsCount}`,
                `عواید: ${analytics.referredNetRevenue.toLocaleString()} · مستقیم: ${analytics.directSchoolsCount}`,
                `Rev: ${analytics.referredNetRevenue.toLocaleString()} · Direct: ${analytics.directSchoolsCount}`,
              )}
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-4 space-y-1.5">
            <div className="flex items-center justify-between text-xs text-slate-500">
              <span>{tri('لومړیو ښوونځیو ته تخفیفونه', 'امتیاز تخفیف دعوت‌کنندگان', 'Referrer Fee Credits')}</span>
              <Award className="w-4 h-4 text-amber-700" />
            </div>
            <div className="text-2xl font-bold text-amber-800 font-mono-num">
              {analytics.totalReferrerRewardsEarned.toLocaleString()} {referralSettings.currencyLabel}
            </div>
            <div className="text-[11px] text-slate-500">
              {tri(
                `پاتې: ${analytics.totalReferrerRewardsPending.toLocaleString()} · تصفیه: ${analytics.totalReferrerRewardsSettled.toLocaleString()}`,
                `باقی: ${analytics.totalReferrerRewardsPending.toLocaleString()} · تسویه: ${analytics.totalReferrerRewardsSettled.toLocaleString()}`,
                `Pending: ${analytics.totalReferrerRewardsPending.toLocaleString()} · Settled: ${analytics.totalReferrerRewardsSettled.toLocaleString()}`,
              )}
            </div>
          </div>
        </section>

        {/* Dashboard Tabs */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1 rounded-xl border border-slate-200 bg-white p-1">
            <button
              type="button"
              data-testid="admin-tab-schools"
              onClick={() => setAdminTab('schools')}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold transition-colors cursor-pointer ${
                adminTab === 'schools' ? 'bg-teal-700 text-white' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Building2 className="w-3.5 h-3.5" />
              <span>{tri('ښوونځي او جوازونه', 'مکاتب و جوازها', 'Schools & Licenses')}</span>
            </button>
            <button
              type="button"
              data-testid="admin-tab-referrals"
              onClick={() => setAdminTab('referrals')}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold transition-colors cursor-pointer ${
                adminTab === 'referrals' ? 'bg-teal-700 text-white' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Gift className="w-3.5 h-3.5" />
              <span>{tri('د ریفرل شبکه، تخفیفونه او ګټه', 'شبکه ریفرل و مفاد', 'Referrals & Profit')}</span>
            </button>
            <button
              type="button"
              data-testid="admin-tab-requests"
              onClick={() => setAdminTab('requests')}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold transition-colors cursor-pointer ${
                adminTab === 'requests' ? 'bg-teal-700 text-white' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <ClipboardList className="w-3.5 h-3.5" />
              <span>
                {tri('د ثبت غوښتنې', 'درخواست‌های ثبت', 'Registration Requests')}
                {pendingRequestsCount > 0 ? ` (${pendingRequestsCount})` : ''}
              </span>
            </button>
          </div>

          <button
            type="button"
            data-testid="register-school-license-btn"
            onClick={openCreateModal}
            className="inline-flex items-center gap-1.5 rounded-lg bg-teal-700 px-3.5 py-2 text-xs font-semibold text-white hover:bg-teal-800 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>{tri('نوی ښوونځی / مدرسه ثبتول', 'ثبت مکتب / مدرسه جدید', 'Register School')}</span>
          </button>
        </div>

        {/* Tab 1: Schools & Licenses */}
        {adminTab === 'schools' && (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="relative flex-1 min-w-[220px] max-w-md">
                <Search className="w-4 h-4 text-slate-400 absolute top-1/2 -translate-y-1/2 start-3 pointer-events-none" />
                <input
                  type="search"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder={tri(
                    'د ښوونځي نوم، ولایت، کوډ یا ریفرل کوډ ولټوئ...',
                    'جستجو نام، ولایت، کود یا کود ریفرل...',
                    'Search school, province, license or referral code...',
                  )}
                  className={`${inputClassName} ps-9`}
                />
              </div>

              <div className="flex items-center gap-1 rounded-lg border border-slate-200 bg-white p-1 text-xs">
                {(
                  [
                    { id: 'all', label: tri('ټول', 'همه', 'All') },
                    { id: 'referred', label: tri('د ریفرل له لارې', 'با ریفرل', 'Referred') },
                    { id: 'direct', label: tri('مستقیم (بې‌ریفرله)', 'مستقیم', 'Direct') },
                  ] as const
                ).map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setReferralFilter(item.id)}
                    className={`rounded-md px-2.5 py-1 font-medium cursor-pointer ${
                      referralFilter === item.id
                        ? 'bg-teal-50 text-teal-900 font-semibold'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {item.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="rounded-xl border border-slate-200 bg-white overflow-x-auto">
              <table className="w-full text-start text-xs">
                <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                  <tr>
                    <th className="px-4 py-3 text-start font-semibold">{tri('د مکتب / مدرسې نوم', 'نام مکتب / مدرسه', 'Institution')}</th>
                    <th className="px-4 py-3 text-start font-semibold">{tri('ځانګړی کوډ', 'کود جواز', 'License Code')}</th>
                    <th className="px-4 py-3 text-start font-semibold">{tri('ریفرل کوډ او سرچینه', 'کود ریفرل و معرف', 'Referral & Invites')}</th>
                    <th className="px-4 py-3 text-start font-semibold">{tri('فیس / ګټه', 'فیس / مبلغ', 'Fee & Net')}</th>
                    <th className="px-4 py-3 text-start font-semibold">{tri('د فعالیت وخت', 'مدت فعالیت', 'Duration')}</th>
                    <th className="px-4 py-3 text-start font-semibold">{t.status}</th>
                    <th className="px-4 py-3 text-end font-semibold">{t.actions}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filtered.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="px-4 py-8 text-center text-slate-500">
                        {loadingList
                          ? t.loading
                          : tri('تر اوسه کوم ښوونځی نه دی ثبت شوی.', 'هنوز مکتبی ثبت نشده است.', 'No schools registered.')}
                      </td>
                    </tr>
                  ) : (
                    filtered.map((rec) => {
                      const statusRes = checkLicenseStatus(rec, todayShamsiISO());
                      const effectiveStatus = !statusRes.ok ? statusRes.status : rec.status;
                      const invitedCount = invitedCountByLicenseId.get(rec.id) || 0;
                      const baseFee = rec.baseFeeAmount ?? rec.feeAmount;
                      return (
                        <tr key={rec.id} className="hover:bg-slate-50/70">
                          <td className="px-4 py-3">
                            <div className="font-semibold text-slate-900">{rec.schoolName}</div>
                            <div className="text-[11px] text-slate-500">
                              {rec.province} — {rec.district}
                            </div>
                          </td>
                          <td className="px-4 py-3 font-mono-num font-semibold text-teal-900">
                            {rec.uniqueCode}
                          </td>
                          <td className="px-4 py-3 space-y-1">
                            <div dir="ltr" className="font-mono-num font-semibold text-slate-800">
                              {rec.referralCode || '—'}
                              {invitedCount > 0 && (
                                <span
                                  className={`ms-1.5 text-[10px] font-bold ${
                                    invitedCount >= MAX_REFERRALS_PER_SCHOOL
                                      ? 'text-amber-700'
                                      : 'text-emerald-700'
                                  }`}
                                >
                                  ({invitedCount}/{MAX_REFERRALS_PER_SCHOOL} {tri('بلنې', 'دعوت', 'invited')})
                                </span>
                              )}
                            </div>
                            {rec.referredByCode ? (
                              <div className="text-[11px] text-teal-800 font-mono-num">
                                {tri('د:', 'از:', 'By:')} {rec.referredByCode}
                              </div>
                            ) : (
                              <div className="text-[11px] text-slate-400">
                                {tri('مستقیم ثبت', 'ثبت مستقیم', 'Direct')}
                              </div>
                            )}
                          </td>
                          <td className="px-4 py-3 font-mono-num">
                            <div className="font-bold text-slate-900">
                              {rec.feeAmount.toLocaleString()} {referralSettings.currencyLabel}
                            </div>
                            {rec.discountPercent && rec.discountPercent > 0 ? (
                              <div className="text-[11px] text-emerald-700">
                                <span className="line-through text-slate-400 me-1">
                                  {baseFee.toLocaleString()}
                                </span>
                                (-{rec.discountPercent}%)
                              </div>
                            ) : null}
                          </td>
                          <td className="px-4 py-3 text-slate-700 font-mono-num">
                            {rec.expiresAt
                              ? `${tri('تر', 'تا', 'Until')} ${formatShamsiDate(rec.expiresAt, 'en')}`
                              : tri('بې‌محدودیته', 'نامحدود', 'Unlimited')}
                          </td>
                          <td className="px-4 py-3">
                            <StatusText
                              label={
                                effectiveStatus === 'Active'
                                  ? t.common.active
                                  : effectiveStatus === 'Expired'
                                    ? tri('وخت ختم شوی', 'منقضی شده', 'Expired')
                                    : tri('بند', 'مسدود', 'Suspended')
                              }
                              tone={effectiveStatus === 'Active' ? 'success' : 'danger'}
                            />
                          </td>
                          <td className="px-4 py-3 text-end whitespace-nowrap">
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => handleCopyCredentials(rec)}
                                className="inline-flex items-center gap-1 rounded border border-slate-200 bg-white px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
                              >
                                {copiedId === rec.id ? (
                                  <Check className="w-3 h-3 text-emerald-700" />
                                ) : (
                                  <Copy className="w-3 h-3" />
                                )}
                                <span>{tri('کاپي', 'کاپی', 'Copy')}</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => handleToggleStatus(rec)}
                                className="rounded border border-amber-200 bg-amber-50 px-2 py-1 text-[11px] font-medium text-amber-800 hover:bg-amber-100 cursor-pointer"
                              >
                                {rec.status === 'Active'
                                  ? tri('بندول', 'مسدود', 'Suspend')
                                  : tri('فعالول', 'فعال‌سازی', 'Activate')}
                              </button>
                              <button
                                type="button"
                                onClick={() => openEditModal(rec)}
                                aria-label={t.edit}
                                className="rounded border border-slate-200 bg-white px-2 py-1 text-[11px] text-slate-700 hover:bg-slate-50 cursor-pointer"
                              >
                                <Edit2 className="w-3 h-3" />
                              </button>
                              <button
                                type="button"
                                onClick={() => setDeleteTarget(rec)}
                                aria-label={t.delete}
                                className="rounded border border-rose-200 bg-rose-50 px-2 py-1 text-[11px] text-rose-700 hover:bg-rose-100 cursor-pointer"
                              >
                                <Trash2 className="w-3 h-3" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* Tab 2: Referral Network, Profit & Pricing Settings */}
        {adminTab === 'referrals' && (
          <div className="space-y-5">
            {/* Global Fee & Referral Settings */}
            <form
              onSubmit={handleSaveGlobalSettings}
              className="rounded-xl border border-slate-200 bg-white p-5 space-y-4"
            >
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
                <div>
                  <h2 className="text-sm font-bold text-slate-900">
                    {tri(
                      'د سیسټم معیاري قیمت او د ریفرل تخفیف فیصدۍ',
                      'قیمت معیاری و فیصدی تخفیف ریفرل',
                      'Global Pricing & Referral Discount Rates',
                    )}
                  </h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    {tri(
                      'بې له ریفرله راغلی ښوونځی معیاري فیس ورکوي؛ له ریفرل سره نوی ښوونځی تخفیف اخلي او لومړی ښوونځی د فیس تخفیف امتیاز ګټي.',
                      'مکتب بدون ریفرل فیس مکمل می‌پردازد؛ با ریفرل مکتب جدید تخفیف می‌گیرد و مکتب اول امتیاز فیس به دست می‌آورد.',
                      'Direct signups pay the standard base fee; referred signups get the buyer discount and grant credit to the referring school.',
                    )}
                  </p>
                </div>
                <button
                  type="submit"
                  disabled={savingSettings}
                  data-testid="save-referral-settings-btn"
                  className="inline-flex items-center gap-1.5 rounded-lg bg-teal-700 px-3.5 py-2 text-xs font-semibold text-white hover:bg-teal-800 disabled:opacity-60 cursor-pointer"
                >
                  <Save className="w-3.5 h-3.5" />
                  <span>{savingSettings ? t.loading : t.save}</span>
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
                <Field label={tri('ټاکلی معیاري فیس (بې‌ریفرله)', 'فیس معیاری (بدون ریفرل)', 'Standard Base Fee')}>
                  {(id) => (
                    <input
                      id={id}
                      type="number"
                      min={0}
                      className={`${inputClassName} font-mono-num`}
                      value={settingsDraft.defaultBaseFee}
                      onChange={(e) =>
                        setSettingsDraft({
                          ...settingsDraft,
                          defaultBaseFee: Number(e.target.value),
                        })
                      }
                    />
                  )}
                </Field>
                <Field label={tri('نوي ښوونځي ته د ریفرل تخفیف %', 'تخفیف مکتب جدید %', 'Buyer Referral Discount %')}>
                  {(id) => (
                    <input
                      id={id}
                      type="number"
                      min={0}
                      max={100}
                      step="0.5"
                      className={`${inputClassName} font-mono-num`}
                      value={settingsDraft.buyerDiscountPercent}
                      onChange={(e) =>
                        setSettingsDraft({
                          ...settingsDraft,
                          buyerDiscountPercent: Number(e.target.value),
                        })
                      }
                    />
                  )}
                </Field>
                <Field label={tri('لومړي ښوونځي ته د فیس امتیاز %', 'امتیاز تخفیف مکتب اول %', 'Referrer Fee Credit %')}>
                  {(id) => (
                    <input
                      id={id}
                      type="number"
                      min={0}
                      max={100}
                      step="0.5"
                      className={`${inputClassName} font-mono-num`}
                      value={settingsDraft.referrerDiscountPercent}
                      onChange={(e) =>
                        setSettingsDraft({
                          ...settingsDraft,
                          referrerDiscountPercent: Number(e.target.value),
                        })
                      }
                    />
                  )}
                </Field>
                <Field label={tri('اسعار / پیسې', 'واحد پولی', 'Currency Label')}>
                  {(id) => (
                    <input
                      id={id}
                      className={inputClassName}
                      value={settingsDraft.currencyLabel}
                      onChange={(e) =>
                        setSettingsDraft({
                          ...settingsDraft,
                          currencyLabel: e.target.value,
                        })
                      }
                    />
                  )}
                </Field>
              </div>
            </form>

            {/* Referrer Leaderboard & Referred Schools Tree */}
            <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
              <div className="border-b border-slate-200 px-5 py-4 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-sm font-bold text-slate-900">
                    {tri(
                      'بلنه‌ورکوونکي ښوونځي، راغلي ښوونځي او د فیس تخفیف حساب',
                      'مکاتب دعوت‌کننده، مکاتب معرفی‌شده و حساب تخفیف',
                      'Referring Schools, Referred Signups & Fee Discount Credits',
                    )}
                  </h2>
                </div>
                <div className="text-xs font-mono-num text-slate-600">
                  {tri('ټول فعال دعوت‌کوونکي:', 'تعداد دعوت‌کنندگان فعال:', 'Active Referrers:')}{' '}
                  <span className="font-bold text-slate-900">
                    {analytics.referrerSummaries.length}
                  </span>
                </div>
              </div>

              {analytics.referrerSummaries.length === 0 ? (
                <div className="p-8 text-center text-xs text-slate-500">
                  {tri(
                    'تر اوسه هېڅ ښوونځي بل ښوونځی د ریفرل له لارې نه دی راوستلی. کله چې د نوي ښوونځي په ثبت کې ریفرل کوډ انتخاب شي، دلته به یې بشپړه شبکه او د تخفیف ګټه وښودل شي.',
                    'هنوز هیچ مکتبی از طریق ریفرل ثبت نشده است. با ثبت ریفرل در مکتب جدید، شبکه و مفاد آن اینجا نمایش داده می‌شود.',
                    'No referred schools recorded yet. Assign a Referral Code when creating a school license to track referred schools and fee credits here.',
                  )}
                </div>
              ) : (
                <div className="divide-y divide-slate-200">
                  {analytics.referrerSummaries.map((item) => (
                    <div key={item.referrerCode} className="p-5 space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <div className="space-y-0.5">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-sm font-bold text-slate-900">
                              {item.referrerSchoolName}
                            </span>
                            <span
                              dir="ltr"
                              className="rounded border border-teal-200 bg-teal-50 px-2 py-0.5 text-[11px] font-mono-num font-bold text-teal-900"
                            >
                              {item.referrerCode}
                            </span>
                            {item.referrerProvince && (
                              <span className="text-xs text-slate-500">{item.referrerProvince}</span>
                            )}
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-4 text-xs">
                          <div>
                            <span className="text-slate-500">{tri('راغلي ښوونځي:', 'تعداد دعوت:', 'Invited:')}</span>{' '}
                            <span className="font-bold text-slate-900 font-mono-num">
                              {item.invitedCount} / {MAX_REFERRALS_PER_SCHOOL}
                            </span>
                            {item.isLimitReached && (
                              <span className="ms-1.5 rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-semibold text-amber-900">
                                {tri('بشپړ (۵/۵)', 'تکمیل (۵/۵)', 'Limit 5/5')}
                              </span>
                            )}
                          </div>
                          <div>
                            <span className="text-slate-500">{tri('راوړل شوې ګټه:', 'عواید خالص:', 'Net Rev:')}</span>{' '}
                            <span className="font-bold text-emerald-800 font-mono-num">
                              {item.generatedNetRevenue.toLocaleString()} {referralSettings.currencyLabel}
                            </span>
                          </div>
                          <div>
                            <span className="text-slate-500">{tri('د فیس تخفیف امتیاز:', 'امتیاز تخفیف:', 'Earned Credit:')}</span>{' '}
                            <span className="font-bold text-amber-800 font-mono-num">
                              {item.earnedDiscountTotal.toLocaleString()} {referralSettings.currencyLabel}
                            </span>
                            <span className="text-[11px] text-slate-500 ms-1">
                              ({tri('پاتې:', 'باقی:', 'Pending:')} {item.earnedDiscountPending.toLocaleString()})
                            </span>
                          </div>
                        </div>
                      </div>

                      {/* Referred Schools List */}
                      <div className="rounded-lg border border-slate-200 bg-slate-50/70 overflow-x-auto">
                        <table className="w-full text-start text-xs">
                          <thead className="border-b border-slate-200 text-slate-500">
                            <tr>
                              <th className="px-3 py-2 text-start font-medium">{tri('راغلی ښوونځی', 'مکتب معرفی‌شده', 'Referred School')}</th>
                              <th className="px-3 py-2 text-start font-medium">{tri('ولایت', 'ولایت', 'Province')}</th>
                              <th className="px-3 py-2 text-start font-medium">{tri('تادیه شوی خالص فیس', 'فیس خالص پرداختی', 'Net Fee Paid')}</th>
                              <th className="px-3 py-2 text-start font-medium">{tri('پېرودونکي ته تخفیف', 'تخفیف خریدار', 'Buyer Disc')}</th>
                              <th className="px-3 py-2 text-start font-medium">{tri('لومړي ښوونځي ته امتیاز', 'امتیاز مکتب اول', 'Referrer Credit')}</th>
                              <th className="px-3 py-2 text-end font-medium">{tri('د تصفیې حالت', 'وضعیت تسویه', 'Settlement')}</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-200/70">
                            {item.referredSchools.map((child) => (
                              <tr key={child.id}>
                                <td className="px-3 py-2 font-semibold text-slate-800">
                                  {child.schoolName}
                                </td>
                                <td className="px-3 py-2 text-slate-600">{child.province}</td>
                                <td className="px-3 py-2 font-mono-num font-semibold text-slate-900">
                                  {child.feeAmount.toLocaleString()} {referralSettings.currencyLabel}
                                </td>
                                <td className="px-3 py-2 font-mono-num text-emerald-700">
                                  -{Number(child.discountAmount || 0).toLocaleString()} ({child.discountPercent || 0}%)
                                </td>
                                <td className="px-3 py-2 font-mono-num font-semibold text-amber-800">
                                  {Number(child.referrerRewardAmount || 0).toLocaleString()} {referralSettings.currencyLabel}
                                </td>
                                <td className="px-3 py-2 text-end">
                                  <button
                                    type="button"
                                    onClick={() => void handleToggleRewardSettled(child)}
                                    className={`inline-flex items-center gap-1 rounded px-2 py-1 text-[11px] font-semibold cursor-pointer ${
                                      child.referralRewardSettled
                                        ? 'border border-emerald-200 bg-emerald-50 text-emerald-800'
                                        : 'border border-amber-200 bg-amber-50 text-amber-900 hover:bg-amber-100'
                                    }`}
                                  >
                                    <CheckCircle2 className="w-3 h-3" />
                                    <span>
                                      {child.referralRewardSettled
                                        ? tri('تصفیه شوی', 'تسویه‌شده', 'Settled')
                                        : tri('تصفیه کول', 'تایید تسویه', 'Mark Settled')}
                                    </span>
                                  </button>
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {/* Tab 3: Registration Requests */}
        {adminTab === 'requests' && (
          <div className="rounded-xl border border-slate-200 bg-white overflow-x-auto">
            <table className="w-full text-start text-xs">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                <tr>
                  <th className="px-4 py-3 text-start font-semibold">{tri('ښوونځی / مدرسه', 'مکتب / مدرسه', 'Institution')}</th>
                  <th className="px-4 py-3 text-start font-semibold">{tri('ولایت / ولسوالي', 'ولایت / ولسوالی', 'Location')}</th>
                  <th className="px-4 py-3 text-start font-semibold">{tri('اړیکه', 'شماره تماس', 'Contact')}</th>
                  <th className="px-4 py-3 text-start font-semibold">{tri('ریفرل کوډ', 'کود ریفرل', 'Referral Code')}</th>
                  <th className="px-4 py-3 text-start font-semibold">{tri('فیس / تخفیف', 'فیس / تخفیف', 'Fee')}</th>
                  <th className="px-4 py-3 text-start font-semibold">{t.status}</th>
                  <th className="px-4 py-3 text-end font-semibold">{t.actions}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {registrationRequests.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="px-4 py-8 text-center text-slate-500">
                      {loadingList
                        ? t.loading
                        : tri('تر اوسه کومه نوې د ثبت غوښتنه نه ده راغلې.', 'هنوز درخواست جدیدی ثبت نشده است.', 'No registration requests yet.')}
                    </td>
                  </tr>
                ) : (
                  registrationRequests.map((req) => (
                    <tr key={req.id} className="hover:bg-slate-50/70">
                      <td className="px-4 py-3 font-semibold text-slate-900">
                        {req.schoolName}
                        <div className="text-[11px] font-normal text-slate-500">
                          {req.institutionType === 'Madrasa'
                            ? tri('مدرسه', 'مدرسه', 'Madrasa')
                            : tri('مکتب', 'مکتب', 'School')}
                        </div>
                      </td>
                      <td className="px-4 py-3 text-slate-700">
                        {req.province} — {req.district}
                      </td>
                      <td dir="ltr" className="px-4 py-3 font-mono-num text-slate-800">
                        {req.contactPhone || '—'}
                      </td>
                      <td dir="ltr" className="px-4 py-3 font-mono-num font-semibold text-teal-900">
                        {req.referralCode || tri('نلري', 'ندارد', 'Direct')}
                      </td>
                      <td className="px-4 py-3 font-mono-num">
                        <span className="font-bold text-slate-900">
                          {req.netFeeAmount.toLocaleString()} {referralSettings.currencyLabel}
                        </span>
                        {req.discountPercent > 0 && (
                          <span className="ms-1 text-[11px] text-emerald-700">
                            (-{req.discountPercent}%)
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        <StatusText
                          label={
                            req.status === 'Approved'
                              ? tri('تایید شوی', 'تاییدشده', 'Approved')
                              : req.status === 'Rejected'
                                ? tri('رد شوی', 'ردشده', 'Rejected')
                                : tri('په تمه', 'در انتظار', 'Pending')
                          }
                          tone={
                            req.status === 'Approved'
                              ? 'success'
                              : req.status === 'Rejected'
                                ? 'danger'
                                : 'neutral'
                          }
                        />
                      </td>
                      <td className="px-4 py-3 text-end whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => openApproveRequestModal(req)}
                            className="inline-flex items-center gap-1 rounded border border-teal-200 bg-teal-50 px-2.5 py-1 text-[11px] font-semibold text-teal-900 hover:bg-teal-100 cursor-pointer"
                          >
                            <CheckCircle2 className="w-3 h-3" />
                            <span>{tri('جواز جوړول', 'صدور جواز', 'Approve & Issue')}</span>
                          </button>
                          {req.status === 'Pending' && (
                            <button
                              type="button"
                              onClick={() =>
                                void updateRegistrationRequestStatusOnline(req.id, 'Rejected').then(
                                  () => fetchAllAdminData(),
                                )
                              }
                              className="inline-flex items-center gap-1 rounded border border-amber-200 bg-amber-50 px-2 py-1 text-[11px] font-medium text-amber-900 hover:bg-amber-100 cursor-pointer"
                            >
                              <XCircle className="w-3 h-3" />
                              <span>{tri('رد', 'رد', 'Reject')}</span>
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() =>
                              void deleteRegistrationRequestOnline(req.id).then(() =>
                                fetchAllAdminData(),
                              )
                            }
                            aria-label={t.delete}
                            className="rounded border border-rose-200 bg-rose-50 px-2 py-1 text-[11px] text-rose-700 hover:bg-rose-100 cursor-pointer"
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        )}
      </main>

      {/* Register / Edit Modal */}
      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={
          form.previousId
            ? tri('د ښوونځي او ریفرل سمون', 'ویرایش جواز و ریفرل', 'Edit School License')
            : tri('نوی ښوونځی / مدرسه ثبتول', 'ثبت مکتب / مدرسه جدید', 'Register School / Madrasa')
        }
        size="lg"
      >
        <form onSubmit={handleSaveLicense} className="space-y-4">
          {formError && (
            <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800">
              {formError}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Field label={tri('ولایت', 'ولایت', 'Province')} required>
              {(id) => (
                <input
                  id={id}
                  className={inputClassName}
                  value={form.province}
                  onChange={(e) => setForm({ ...form, province: e.target.value })}
                  required
                />
              )}
            </Field>
            <Field label={tri('ولسوالي / ناحیه', 'ولسوالی / ناحیه', 'District')} required>
              {(id) => (
                <input
                  id={id}
                  className={inputClassName}
                  value={form.district}
                  onChange={(e) => setForm({ ...form, district: e.target.value })}
                  required
                />
              )}
            </Field>

            <div className="sm:col-span-2">
              <Field label={tri('د مکتب / مدرسې نوم', 'نام مکتب / مدرسه', 'School / Madrasa Name')} required>
                {(id) => (
                  <input
                    id={id}
                    className={inputClassName}
                    value={form.schoolName}
                    onChange={(e) => setForm({ ...form, schoolName: e.target.value })}
                    required
                  />
                )}
              </Field>
            </div>

            <Field label={tri('د مرکز ډول', 'نوعیت مرکز', 'Type')}>
              {(id) => (
                <select
                  id={id}
                  className={selectClassName}
                  value={form.institutionType}
                  onChange={(e) =>
                    setForm({ ...form, institutionType: e.target.value as 'School' | 'Madrasa' })
                  }
                >
                  <option value="School">{tri('مکتب', 'مکتب', 'School')}</option>
                  <option value="Madrasa">{tri('مدرسه', 'مدرسه', 'Madrasa')}</option>
                </select>
              )}
            </Field>

            <Field label={t.status}>
              {(id) => (
                <select
                  id={id}
                  className={selectClassName}
                  value={form.status}
                  onChange={(e) => setForm({ ...form, status: e.target.value as LicenseStatus })}
                >
                  <option value="Active">{t.common.active}</option>
                  <option value="Suspended">{tri('بند شوی', 'مسدود', 'Suspended')}</option>
                </select>
              )}
            </Field>

            <Field label={tri('ځانګړی جواز کوډ', 'کود اختصاصی جواز', 'Unique License Code')} required>
              {(id) => (
                <div className="flex gap-2">
                  <input
                    id={id}
                    dir="ltr"
                    className={`${inputClassName} font-mono-num`}
                    value={form.uniqueCode}
                    onChange={(e) => setForm({ ...form, uniqueCode: e.target.value })}
                    required
                  />
                  <button
                    type="button"
                    onClick={() =>
                      setForm({ ...form, uniqueCode: generateUniqueLicenseCode(form.province || 'MK') })
                    }
                    className="rounded-lg border border-teal-200 bg-teal-50 px-2.5 py-2 text-xs font-medium text-teal-800 hover:bg-teal-100 whitespace-nowrap cursor-pointer"
                  >
                    {tri('نوی', 'جدید', 'New')}
                  </button>
                </div>
              )}
            </Field>

            <Field label={tri('د دې ښوونځي ریفرل کوډ (شریکولو لپاره)', 'کود ریفرل این مکتب', 'School Own Referral Code')}>
              {(id) => (
                <div className="flex gap-2">
                  <input
                    id={id}
                    dir="ltr"
                    data-testid="modal-own-referral-input"
                    className={`${inputClassName} font-mono-num`}
                    value={form.referralCode}
                    onChange={(e) => setForm({ ...form, referralCode: e.target.value.toUpperCase() })}
                  />
                  <button
                    type="button"
                    onClick={() =>
                      setForm({ ...form, referralCode: generateReferralCode(form.province || 'REF') })
                    }
                    className="rounded-lg border border-teal-200 bg-teal-50 px-2.5 py-2 text-xs font-medium text-teal-800 hover:bg-teal-100 whitespace-nowrap cursor-pointer"
                  >
                    {tri('نوی', 'جدید', 'New')}
                  </button>
                </div>
              )}
            </Field>

            <Field label={tri('د فعالیت موده', 'مدت فعالیت', 'Activity Duration')}>
              {(id) => (
                <select
                  id={id}
                  data-testid="license-duration-preset-select"
                  className={selectClassName}
                  value={form.durationPreset}
                  onChange={(e) => handleDurationPresetChange(e.target.value as LicenseDurationPreset)}
                >
                  <option value="1m">{tri('۱ میاشت (۳۰ ورځې)', '۱ ماه (۳۰ روز)', '1 Month (30 days)')}</option>
                  <option value="3m">{tri('۳ میاشتې (۹۰ ورځې)', '۳ ماه (۹۰ روز)', '3 Months (90 days)')}</option>
                  <option value="6m">{tri('۶ میاشتې (۱۸۰ ورځې)', '۶ ماه (۱۸۰ روز)', '6 Months (180 days)')}</option>
                  <option value="1y">{tri('۱ کال (۳۶۵ ورځې)', '۱ سال (۳۶۵ روز)', '1 Year (365 days)')}</option>
                  <option value="unlimited">{tri('بې‌محدودیته (تل‌مهاله)', 'نامحدود (دائمی)', 'Unlimited')}</option>
                  <option value="custom">{tri('ټاکلې نېټه', 'تاریخ دلخواه', 'Custom Date')}</option>
                </select>
              )}
            </Field>

            <Field label={tri('د پای نېټه (هجري لمریز)', 'تاریخ انقضا (هجری شمسی)', 'Expiry Date (Shamsi)')}>
              {(id) => (
                <input
                  id={id}
                  dir="ltr"
                  data-testid="license-expiry-input"
                  className={`${inputClassName} font-mono-num`}
                  placeholder={tri('بېلګه: 1406-08-29 (یا تش = بې‌محدودیته)', 'مثلاً: 1406-08-29', 'e.g. 1406-08-29 (empty = unlimited)')}
                  value={form.expiresAt}
                  onChange={(e) =>
                    setForm({
                      ...form,
                      durationPreset: e.target.value.trim() ? 'custom' : 'unlimited',
                      expiresAt: e.target.value,
                    })
                  }
                />
              )}
            </Field>

            {/* Optional Referring School & Pricing Box */}
            <div className="sm:col-span-2 rounded-xl border border-slate-200 bg-slate-50/80 p-4 space-y-3">
              <div className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
                <Gift className="w-4 h-4 text-teal-700" />
                <span>
                  {tri(
                    'اختیاري ریفرل کوډ، تخفیف او خالص فیس',
                    'کود ریفرل اختیاری، تخفیف و فیس خالص',
                    'Optional Referral Code, Discount & Fee Calculation',
                  )}
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <Field label={tri('له لیست څخه بلنه‌ورکوونکی ښوونځی (اختیاري)', 'انتخاب مکتب معرف (اختیاری)', 'Referring School (Optional)')}>
                  {(id) => (
                    <select
                      id={id}
                      className={selectClassName}
                      value={form.referredByCode}
                      onChange={(e) => {
                        const code = e.target.value;
                        const matched = licenses.find(
                          (l) => normalizeReferralCode(l.referralCode) === normalizeReferralCode(code),
                        );
                        setForm((prev) =>
                          applyPricingToForm(prev, {
                            referredByCode: code,
                            referredByLicenseId: matched?.id || '',
                          }),
                        );
                      }}
                    >
                      <option value="">
                        {tri('— مستقیم ثبت (له ریفرل پرته · معیاري فیس) —', '— ثبت مستقیم (بدون ریفرل) —', '— Direct Signup (No Referral) —')}
                      </option>
                      {licenses
                        .filter((l) => l.id !== form.previousId && l.referralCode)
                        .map((l) => {
                          const cnt = countReferralsForReferrer(
                            licenses,
                            l.referralCode || '',
                            l.id,
                            form.previousId,
                          );
                          const isFull = cnt >= MAX_REFERRALS_PER_SCHOOL;
                          const isAlreadySelected =
                            normalizeReferralCode(form.referredByCode) ===
                            normalizeReferralCode(l.referralCode);
                          return (
                            <option
                              key={l.id}
                              value={l.referralCode}
                              disabled={isFull && !isAlreadySelected}
                            >
                              {l.schoolName} ({l.referralCode}) [{cnt}/{MAX_REFERRALS_PER_SCHOOL}
                              {isFull ? ` — ${tri('بشپړ', 'تکمیل', 'Full')}` : ''}]
                            </option>
                          );
                        })}
                    </select>
                  )}
                </Field>

                <Field label={tri('یا د ریفرل کوډ لیکنه (اختیاري)', 'یا وارد کردن کود ریفرل', 'Or Enter Referral Code')}>
                  {(id) => (
                    <input
                      id={id}
                      dir="ltr"
                      data-testid="modal-referred-by-input"
                      className={`${inputClassName} font-mono-num`}
                      placeholder={tri('لکه REF-KBL-... (تش = بې‌تخفیفه)', 'مثلاً REF-KBL-...', 'Optional REF-...')}
                      value={form.referredByCode}
                      onChange={(e) =>
                        setForm((prev) =>
                          applyPricingToForm(prev, {
                            referredByCode: e.target.value,
                          }),
                        )
                      }
                    />
                  )}
                </Field>

                <Field label={tri('اصلي / ټاکلی فیس', 'فیس اصلی', 'Base Fee')}>
                  {(id) => (
                    <input
                      id={id}
                      type="number"
                      min={0}
                      className={`${inputClassName} font-mono-num`}
                      value={form.baseFeeAmount}
                      onChange={(e) =>
                        setForm((prev) =>
                          applyPricingToForm(prev, {
                            baseFeeAmount: Number(e.target.value),
                          }),
                        )
                      }
                    />
                  )}
                </Field>

                <Field label={tri('د پېرودونکي تخفیف %', 'تخفیف مکتب جدید %', 'Buyer Discount %')}>
                  {(id) => (
                    <input
                      id={id}
                      type="number"
                      min={0}
                      max={100}
                      step="0.5"
                      className={`${inputClassName} font-mono-num`}
                      value={form.discountPercent}
                      onChange={(e) =>
                        setForm((prev) =>
                          applyPricingToForm(prev, {
                            discountPercent: Number(e.target.value),
                          }),
                        )
                      }
                    />
                  )}
                </Field>

                <Field label={tri('خالص د ورکړې فیس / عاید', 'فیس خالص نهایی', 'Net Payable Fee')}>
                  {(id) => (
                    <input
                      id={id}
                      type="number"
                      min={0}
                      className={`${inputClassName} font-mono-num font-bold text-teal-900`}
                      value={form.feeAmount}
                      onChange={(e) =>
                        setForm((prev) => ({
                          ...prev,
                          feeAmount: Number(e.target.value),
                        }))
                      }
                    />
                  )}
                </Field>

                {form.referredByCode && (
                  <Field label={tri('لومړي ښوونځي ته د فیس تخفیف %', 'امتیاز تخفیف مکتب اول %', 'Referrer Credit %')}>
                    {(id) => (
                      <input
                        id={id}
                        type="number"
                        min={0}
                        max={100}
                        step="0.5"
                        className={`${inputClassName} font-mono-num`}
                        value={form.referrerRewardPercent}
                        onChange={(e) =>
                          setForm((prev) =>
                            applyPricingToForm(prev, {
                              referrerRewardPercent: Number(e.target.value),
                            }),
                          )
                        }
                      />
                    )}
                  </Field>
                )}
              </div>

              {form.referredByCode && (
                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 pt-2.5 text-xs">
                  <div className="text-slate-700">
                    {tri('لومړي ښوونځي ته ثبتېدونکی تخفیف:', 'امتیاز ثبت‌شده به مکتب معرف:', 'First school discount credit:')}{' '}
                    <span className="font-mono-num font-bold text-amber-800">
                      {form.referrerRewardAmount.toLocaleString()} {referralSettings.currencyLabel}
                    </span>
                  </div>
                  <label className="inline-flex items-center gap-2 font-medium text-slate-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={form.referralRewardSettled}
                      onChange={(e) =>
                        setForm({ ...form, referralRewardSettled: e.target.checked })
                      }
                    />
                    <span>{tri('تخفیف تصفیه شوی دی', 'امتیاز تسویه شده است', 'Mark reward as settled')}</span>
                  </label>
                </div>
              )}
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setModalOpen(false)}
              className="rounded-lg border border-slate-300 px-4 py-2 text-xs font-medium text-slate-700 cursor-pointer"
            >
              {t.cancel}
            </button>
            <button
              type="submit"
              disabled={saving}
              className="rounded-lg bg-teal-700 px-4 py-2 text-xs font-semibold text-white hover:bg-teal-800 disabled:opacity-60 cursor-pointer"
            >
              {saving ? t.loading : t.save}
            </button>
          </div>
        </form>
      </Modal>

      <ConfirmModal
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={handleConfirmDelete}
        title={tri('د جواز ړنګول', 'حذف جواز', 'Delete School')}
        message={
          deleteTarget
            ? tri(
                `آیا ډاډه یاست چې «${deleteTarget.schoolName}» ړنګ کړئ؟`,
                `آیا مطمئن هستید که «${deleteTarget.schoolName}» حذف شود؟`,
                `Delete "${deleteTarget.schoolName}"?`,
              )
            : ''
        }
        confirmLabel={tri('هو، ړنګ يې کړه', 'بله، حذف شود', 'Delete')}
        cancelLabel={t.cancel}
        tone="danger"
      />
    </div>
  );
};
