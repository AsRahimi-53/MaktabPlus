import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Eye,
  Gift,
  KeyRound,
  Lock,
  Mail,
  MapPin,
  MessageCircle,
  Phone,
  School as SchoolIcon,
  Send,
  ShieldCheck,
  Wifi,
  WifiOff,
} from 'lucide-react';
import { useDatabase } from '../context/DatabaseContext';
import { useI18n } from '../context/I18nContext';
import { Field, inputClassName, selectClassName } from './common/FormField';
import { BrandLogo } from './common/BrandLogo';
import {
  fetchReferralSettingsOnline,
  fetchSchoolWorkspaceOnline,
  lookupReferralCodeOnline,
  submitRegistrationRequestOnline,
  verifyLicenseOnline,
} from '../firebase/client';
import {
  createSignedCertificate,
  DEVELOPER_CONTACT,
  verifyOfflineSignedCode,
} from '../logic/licensing';
import {
  calculateReferralPricing,
  DEFAULT_REFERRAL_SETTINGS,
  normalizeReferralCode,
} from '../logic/referral';
import { useOnlineStatus } from '../hooks/usePWAInstall';
import { todayShamsiISO } from '../utils/date';
import type {
  Language,
  ReferralCodeRecord,
  ReferralSettingsRecord,
} from '../types/schema';

export const LicenseGateView: React.FC = () => {
  const {
    db,
    activationCert,
    activateDevice,
    activationIssueReason,
    effectiveTodayShamsi,
    renewalMode,
    setRenewalMode,
    setSuperAdminPortalOpen,
    licenseGateTab: gateTab,
    setLicenseGateTab: setGateTab,
    enterDemoMode,
  } = useDatabase();
  const { lang, dir, setLang, t, tri } = useI18n();
  const isOnline = useOnlineStatus();

  const existingSchool = db?.schools[0];
  const [province, setProvince] = useState(
    () => activationCert?.province || existingSchool?.Province || '',
  );
  const [district, setDistrict] = useState(
    () => activationCert?.district || existingSchool?.District || '',
  );
  const [schoolName, setSchoolName] = useState(
    () => activationCert?.schoolName || existingSchool?.Name || '',
  );
  const [uniqueCode, setUniqueCode] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  // New school registration request + optional referral state
  const [referralSettings, setReferralSettings] = useState<ReferralSettingsRecord>(
    DEFAULT_REFERRAL_SETTINGS,
  );
  const [reqProvince, setReqProvince] = useState('');
  const [reqDistrict, setReqDistrict] = useState('');
  const [reqSchoolName, setReqSchoolName] = useState('');
  const [reqInstitutionType, setReqInstitutionType] = useState<'School' | 'Madrasa'>('School');
  const [reqPhone, setReqPhone] = useState('');
  const [reqReferralCode, setReqReferralCode] = useState('');
  const [verifiedReferral, setVerifiedReferral] = useState<ReferralCodeRecord | null>(null);
  const [referralLookupError, setReferralLookupError] = useState('');
  const [checkingReferral, setCheckingReferral] = useState(false);
  const [reqSubmitting, setReqSubmitting] = useState(false);
  const [reqError, setReqError] = useState('');
  const [reqSubmittedSummary, setReqSubmittedSummary] = useState<{
    province: string;
    district: string;
    schoolName: string;
    institutionType: 'School' | 'Madrasa';
    contactPhone: string;
    referralCode: string;
    referrerSchoolName: string;
    baseFeeAmount: number;
    discountPercent: number;
    netFeeAmount: number;
    savedOnline: boolean;
  } | null>(null);

  useEffect(() => {
    let active = true;
    if (!isOnline) {
      return () => {
        active = false;
      };
    }
    void fetchReferralSettingsOnline().then((loaded) => {
      if (active) setReferralSettings(loaded);
    });
    return () => {
      active = false;
    };
  }, [isOnline]);

  const requestPricing = useMemo(
    () =>
      calculateReferralPricing({
        baseFeeAmount: referralSettings.defaultBaseFee,
        hasValidReferral: Boolean(verifiedReferral),
        buyerDiscountPercent: referralSettings.buyerDiscountPercent,
        referrerDiscountPercent: referralSettings.referrerDiscountPercent,
      }),
    [referralSettings, verifiedReferral],
  );

  const handleActivate = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');

    const p = province.trim();
    const d = district.trim();
    const s = schoolName.trim();
    const c = uniqueCode.trim();

    if (!p || !d || !s || !c) {
      setErrorMsg(
        tri(
          'مهرباني وکړئ ټول څلور اړین معلومات (ولایت، ولسوالي، د مکتب/مدرسې نوم او ځانګړی کوډ) ولیکئ.',
          'لطفاً هر چهار بخش ضروری (ولایت، ولسوالی، نام مکتب/مدرسه و کود اختصاصی) را وارد کنید.',
          'Please fill in all 4 required fields (Province, District, School/Madrasa Name, and Unique Code).',
        ),
      );
      return;
    }

    setIsSubmitting(true);
    try {
      const today = effectiveTodayShamsi || todayShamsiISO();

      // 1) Support self-contained offline signed code (MKO-...) when internet is unavailable or code was shared offline
      if (c.toUpperCase().startsWith('MKO-')) {
        const offlineRes = verifyOfflineSignedCode(p, d, s, c, today);
        if (!offlineRes.valid || !offlineRes.license) {
          setErrorMsg(
            offlineRes.reason === 'expired'
              ? tri(
                  'د دې کوډ د اعتبار موده پای ته رسېدلې ده. د نوي کولو لپاره له سوپر اډمین سره اړیکه ونیسئ.',
                  'مدت اعتبار این کود به پایان رسیده است. برای تمدید با سوپر ادمین تماس بگیرید.',
                  'This activation code has expired. Please contact the Super Admin to renew.',
                )
              : tri(
                  'دا افلاین کوډ له ورکړل شوي ولایت، ولسوالۍ یا د مرکز له نوم سره سمون نلري.',
                  'این کود آفلاین با ولایت، ولسوالی یا نام مرکز مطابقت ندارد.',
                  'Offline activation code does not match the entered province, district, or institution name.',
                ),
          );
          return;
        }

        const cert = createSignedCertificate(offlineRes.license, today, 'offline-token');
        let remoteWorkspace = null;
        if (isOnline) {
          const fetched = await fetchSchoolWorkspaceOnline(cert.licenseId, true);
          if (fetched.ok && fetched.workspace) {
            remoteWorkspace = fetched.workspace;
          }
        }
        await activateDevice(cert, remoteWorkspace);
        return;
      }

      // 2) Online Firestore lookup by deterministic SHA-256 of (province|district|schoolName|uniqueCode)
      if (!isOnline) {
        setErrorMsg(
          tri(
            'ستاسو انټرنېټ بند دی. د لومړي ځل فعالولو لپاره انټرنېټ وصل کړئ یا له سوپر اډمین څخه افلاین کوډ (MKO-...) واخلئ.',
            'انترنت شما قطع است. برای فعال‌سازی بار اول به انترنت وصل شوید یا کود آفلاین (MKO-...) را وارد کنید.',
            'You are offline. Connect to the internet for first-time activation or enter an offline code (MKO-...).',
          ),
        );
        return;
      }

      const lookup = await verifyLicenseOnline(p, d, s, c, today, true);
      if (!lookup.ok || !lookup.license) {
        if (lookup.reason === 'suspended') {
          setErrorMsg(
            tri(
              'ستاسو د تعلیمي مرکز جواز اوس مهال بند (Suspended) دی. مهرباني وکړئ له سوپر اډمین سره اړیکه ونیسئ.',
              'جواز مرکز تعلیمی شما در حال حاضر غیرفعال (مسدود) است. لطفاً با سوپر ادمین تماس بگیرید.',
              'Your institution license is currently suspended. Contact the Super Admin.',
            ),
          );
        } else if (lookup.reason === 'expired') {
          setErrorMsg(
            tri(
              'ستاسو د تعلیمي مرکز د کارولو موده پای ته رسېدلې ده. د تمدید لپاره له سوپر اډمین سره اړیکه ونیسئ.',
              'مدت اعتبار جواز مرکز شما به پایان رسیده است. با سوپر ادمین تماس بگیرید.',
              'Your license has expired. Contact the Super Admin to renew.',
            ),
          );
        } else if (lookup.reason === 'offline') {
          setErrorMsg(
            tri(
              'کلاوډ سرور ته لاسرسی نه کېږي. خپل انټرنېټ وګورئ یا افلاین کوډ (MKO-...) وکاروئ.',
              'دسترسی به سرور ممکن نیست. انترنت خود را بررسی کنید یا از کود آفلاین استفاده نمایید.',
              'Cannot reach server. Check internet connection or use an offline token.',
            ),
          );
        } else {
          setErrorMsg(
            tri(
              'ثبت شوي معلومات ناسم دي! ولایت، ولسوالي، د مکتب/مدرسې نوم یا ځانګړی کوډ سم نه دی. له تایید پرته سیسټم نه خلاصېږي.',
              'معلومات واردشده نادرست است! ولایت، ولسوالی، نام مکتب/مدرسه یا کود اختصاصی مطابقت ندارد.',
              'Invalid registration details! Province, district, school name, or unique code did not match an active license.',
            ),
          );
        }
        return;
      }

      const cert = createSignedCertificate(lookup.license, today, 'online');
      const fetched = await fetchSchoolWorkspaceOnline(cert.licenseId, true);
      await activateDevice(cert, fetched.ok ? fetched.workspace || null : null);
    } finally {
      setIsSubmitting(false);
    }
  };

  const verifyEnteredReferralCode = async (): Promise<ReferralCodeRecord | null> => {
    const clean = normalizeReferralCode(reqReferralCode);
    setReferralLookupError('');
    if (!clean) {
      setVerifiedReferral(null);
      return null;
    }
    if (!isOnline) {
      setReferralLookupError(
        tri(
          'د ریفرل کوډ د تایید لپاره انټرنېټ وصل کړئ یا کوډ تش پرېږدئ.',
          'برای تایید کود ریفرل به انترنت وصل شوید یا این بخش را خالی بگذارید.',
          'Connect to internet to verify referral code, or leave blank.',
        ),
      );
      return null;
    }

    setCheckingReferral(true);
    try {
      const res = await lookupReferralCodeOnline(clean, true);
      if (res.ok && res.referral) {
        setVerifiedReferral(res.referral);
        setReqReferralCode(res.referral.code);
        return res.referral;
      }
      setVerifiedReferral(null);
      if (res.reason === 'limitReached') {
        setReferralLookupError(
          tri(
            'دا ریفرل کوډ خپل اعظمي حد (۵ ښوونځي) ته رسېدلی دی او نور نوي ښوونځي پرې نشي ثبتېدلی.',
            'این کود ریفرل به سقف مجاز (۵ مکتب) رسیده است و دیگر قابل استفاده نیست.',
            'This referral code has reached its maximum limit of 5 schools.',
          ),
        );
      } else if (res.reason === 'inactive') {
        setReferralLookupError(
          tri(
            'دا ریفرل کوډ اوس مهال غیرفعال دی.',
            'این کود ریفرل در حال حاضر غیرفعال است.',
            'This referral code is currently inactive.',
          ),
        );
      } else {
        setReferralLookupError(
          tri(
            'داخل شوی ریفرل کوډ ونه موندل شو. مهرباني وکړئ سم یې ولیکئ یا یې تش پرېږدئ.',
            'کود ریفرل واردشده یافت نشد. لطفاً بررسی کنید یا خالی بگذارید.',
            'Referral code not found. Please check or leave blank.',
          ),
        );
      }
      return null;
    } finally {
      setCheckingReferral(false);
    }
  };

  const handleSubmitRegistrationRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    setReqError('');

    const p = reqProvince.trim();
    const d = reqDistrict.trim();
    const s = reqSchoolName.trim();
    const phone = reqPhone.trim();

    if (!p || !d || !s || !phone) {
      setReqError(
        tri(
          'مهرباني وکړئ ولایت، ولسوالي، د ښوونځي نوم او د اړیکې شمېره ولیکئ.',
          'لطفاً ولایت، ولسوالی، نام مکتب و شماره تماس را وارد کنید.',
          'Please enter Province, District, School Name, and Contact Phone.',
        ),
      );
      return;
    }

    setReqSubmitting(true);
    try {
      let activeReferral = verifiedReferral;
      const typedCode = normalizeReferralCode(reqReferralCode);
      if (typedCode && (!activeReferral || activeReferral.code !== typedCode)) {
        activeReferral = await verifyEnteredReferralCode();
        if (!activeReferral) {
          setReqSubmitting(false);
          return;
        }
      }

      const finalPricing = calculateReferralPricing({
        baseFeeAmount: referralSettings.defaultBaseFee,
        hasValidReferral: Boolean(activeReferral),
        buyerDiscountPercent: referralSettings.buyerDiscountPercent,
        referrerDiscountPercent: referralSettings.referrerDiscountPercent,
      });

      let savedOnline = false;
      if (isOnline) {
        const res = await submitRegistrationRequestOnline({
          province: p,
          district: d,
          schoolName: s,
          institutionType: reqInstitutionType,
          contactPhone: phone,
          referralCode: activeReferral?.code || '',
          baseFeeAmount: finalPricing.baseFeeAmount,
          discountPercent: finalPricing.discountPercent,
          netFeeAmount: finalPricing.netFeeAmount,
          notes: activeReferral ? `Referred by ${activeReferral.schoolName}` : '',
        });
        savedOnline = res.ok;
      }

      setReqSubmittedSummary({
        province: p,
        district: d,
        schoolName: s,
        institutionType: reqInstitutionType,
        contactPhone: phone,
        referralCode: activeReferral?.code || '',
        referrerSchoolName: activeReferral?.schoolName || '',
        baseFeeAmount: finalPricing.baseFeeAmount,
        discountPercent: finalPricing.discountPercent,
        netFeeAmount: finalPricing.netFeeAmount,
        savedOnline,
      });
    } finally {
      setReqSubmitting(false);
    }
  };

  const whatsappRequestHref = useMemo(() => {
    if (!reqSubmittedSummary) return DEVELOPER_CONTACT.whatsappUrl;
    const lines = [
      `د نوي ښوونځي ثبت غوښتنه:`,
      `ښوونځی/مدرسه: ${reqSubmittedSummary.schoolName} (${reqSubmittedSummary.institutionType})`,
      `ولایت/ولسوالي: ${reqSubmittedSummary.province} / ${reqSubmittedSummary.district}`,
      `اړیکه: ${reqSubmittedSummary.contactPhone}`,
      `ریفرل کوډ: ${reqSubmittedSummary.referralCode || 'نلري (معیاري فیس)'}`,
      `فیس: ${reqSubmittedSummary.netFeeAmount} ${referralSettings.currencyLabel} (${reqSubmittedSummary.discountPercent}% تخفیف)`,
    ];
    return `${DEVELOPER_CONTACT.whatsappUrl}?text=${encodeURIComponent(lines.join('\n'))}`;
  }, [reqSubmittedSummary, referralSettings.currencyLabel]);

  return (
    <div
      dir={dir}
      data-testid="license-gate-view"
      className="min-h-screen bg-[#EEF4F3] flex flex-col justify-between py-3.5 px-4 sm:px-6"
    >
      {/* Top Bar */}
      <header className="max-w-4xl w-full mx-auto flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="rounded-xl bg-white border border-slate-200/90 p-1 shadow-xs shrink-0">
            <BrandLogo size={46} variant="full" title={t.appName} />
          </div>
          <div>
            <div className="text-base font-bold text-slate-900">{t.appName}</div>
            <div className="text-xs text-slate-500">
              {tri(
                'د مکتبونو او مدارسو رسمي جواز او فعالولو سیسټم',
                'سیستم فعال‌سازی و جواز رسمی مکاتب و مدارس',
                'Official School & Madrasa Licensing Gate',
              )}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2.5">
          <div className="inline-flex items-center gap-1.5 text-xs text-slate-600 px-2.5 py-1.5 rounded-lg bg-white border border-slate-200">
            {isOnline ? (
              <Wifi className="w-3.5 h-3.5 text-emerald-700" />
            ) : (
              <WifiOff className="w-3.5 h-3.5 text-amber-700" />
            )}
            <span>{isOnline ? t.onlineBadge : t.offlineBadge}</span>
          </div>

          <div
            className="flex items-center gap-0.5 rounded-lg border border-slate-200 bg-white p-0.5"
            role="group"
            aria-label="Language switcher"
          >
            {(
              [
                { code: 'ps', label: 'پښتو' },
                { code: 'fa', label: 'دری' },
                { code: 'en', label: 'EN' },
              ] as { code: Language; label: string }[]
            ).map((item) => (
              <button
                key={item.code}
                type="button"
                onClick={() => setLang(item.code)}
                className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors cursor-pointer ${
                  lang === item.code
                    ? 'bg-teal-700 text-white'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>
        </div>
      </header>

      {/* Center Activation / Registration Card */}
      <main className="max-w-xl w-full mx-auto my-3.5">
        <div className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 space-y-4 shadow-xs">
          {/* Gate Mode Tabs */}
          <div className="grid grid-cols-2 gap-1.5 rounded-xl bg-slate-100 p-1">
            <button
              type="button"
              data-testid="license-tab-activate"
              onClick={() => setGateTab('activate')}
              className={`rounded-lg px-3 py-2 text-xs font-semibold transition-colors cursor-pointer ${
                gateTab === 'activate'
                  ? 'bg-white text-teal-900 shadow-2xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {tri('د جواز کوډ تاییدول', 'تایید کود جواز', 'Activate License Code')}
            </button>
            <button
              type="button"
              data-testid="license-tab-register-request"
              onClick={() => setGateTab('registerRequest')}
              className={`rounded-lg px-3 py-2 text-xs font-semibold transition-colors cursor-pointer ${
                gateTab === 'registerRequest'
                  ? 'bg-white text-teal-900 shadow-2xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {tri('د نوي ښوونځي ثبت غوښتنه', 'درخواست ثبت مکتب جدید', 'New School Registration')}
            </button>
          </div>

          {gateTab === 'activate' ? (
            <form onSubmit={handleActivate} className="space-y-3.5">
              <div className="space-y-1.5 border-b border-slate-100 pb-3">
                <div className="flex items-center justify-between gap-2 text-[11px] font-medium pb-2 border-b border-slate-100">
                  <span className="text-teal-800 font-bold">
                    {tri('۱. د ښوونځي ثبت', '۱. ثبت مکتب', '1. Register School')}
                  </span>
                  <span className="text-slate-300">•</span>
                  <span className="text-slate-400">
                    {tri('۲. د اکاونټ جوړول / ننوتل', '۲. ساخت اکانت / ورود', '2. Create Account / Sign In')}
                  </span>
                  <span className="text-slate-300">•</span>
                  <span className="text-slate-400">
                    {tri('۳. سیسټم کارول', '۳. استفاده از سیستم', '3. Workspace')}
                  </span>
                </div>
                <div className="flex items-center gap-2 text-teal-800 text-xs font-semibold pt-1">
                  <Lock className="w-4 h-4" />
                  <span>
                    {tri('اجباري فعالول او تایید', 'فعال‌سازی و تایید اجباری', 'Mandatory Activation Required')}
                  </span>
                </div>
                <h1 className="text-lg sm:text-xl font-bold text-slate-900">
                  {tri(
                    'سیسټم ته د ننوتلو لپاره د خپل ښوونځي/مدرسې جواز تایید کړئ',
                    'برای ورود به سیستم جواز مکتب یا مدرسه خود را تایید کنید',
                    'Activate Your School or Madrasa License',
                  )}
                </h1>
                <p className="text-xs text-slate-600 leading-relaxed">
                  {tri(
                    'له فعالولو پرته په هېڅ ډول سیسټم نشئ کارولی. یوازې یو ځل معلومات او ځانګړی کوډ تایید کړئ، وروسته یې پرته له انټرنېټ (افلاین) هم په بشپړه توګه کارولی شئ.',
                    'بدون فعال‌سازی به هیچ وجه امکان استفاده از سیستم وجود ندارد. تنها یک‌بار معلومات و کود اختصاصی را تایید کنید و پس از آن کاملاً آفلاین استفاده نمایید.',
                    'Access is locked until activated. Verify your 4 details once; afterward the entire system works 100% offline.',
                  )}
                </p>
              </div>

              {activationIssueReason && activationIssueReason !== 'missing' && (
                <div className="flex items-start gap-2.5 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-900">
                  <AlertCircle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
                  <span>
                    {activationIssueReason === 'expired'
                      ? tri(
                          'د پخواني جواز موده پای ته رسېدلې ده. نوی کوډ داخل کړئ.',
                          'مدت جواز قبلی به پایان رسیده است. کود جدید را وارد کنید.',
                          'Previous license expired. Please enter a renewed code.',
                        )
                      : tri(
                          'پخوانی جواز معتبر نه دی. مهرباني وکړئ بیا فعالول وکړئ.',
                          'جواز قبلی معتبر نیست. لطفاً دوباره فعال‌سازی کنید.',
                          'Stored license is no longer valid. Please re-activate.',
                        )}
                  </span>
                </div>
              )}

              {errorMsg && (
                <div
                  role="alert"
                  data-testid="license-error-banner"
                  className="flex items-start gap-2.5 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-900"
                >
                  <AlertCircle className="w-4 h-4 text-rose-700 shrink-0 mt-0.5" />
                  <span>{errorMsg}</span>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <Field label={tri('ولایت', 'ولایت', 'Province')} required>
                  {(id) => (
                    <div className="relative">
                      <MapPin className="w-4 h-4 text-slate-400 absolute top-1/2 -translate-y-1/2 start-3 pointer-events-none" />
                      <input
                        id={id}
                        data-testid="license-province-input"
                        className={`${inputClassName} ps-9`}
                        placeholder={tri('د بېلګې په توګه: کابل', 'مثلاً: کابل', 'e.g. Kabul')}
                        value={province}
                        onChange={(e) => setProvince(e.target.value)}
                        required
                      />
                    </div>
                  )}
                </Field>

                <Field label={tri('ولسوالي / ناحیه', 'ولسوالی / ناحیه', 'District')} required>
                  {(id) => (
                    <input
                      id={id}
                      data-testid="license-district-input"
                      className={inputClassName}
                      placeholder={tri('د بېلګې په توګه: پغمان', 'مثلاً: پغمان', 'e.g. Paghman')}
                      value={district}
                      onChange={(e) => setDistrict(e.target.value)}
                      required
                    />
                  )}
                </Field>

                <div className="sm:col-span-2">
                  <Field label={tri('د مکتب / مدرسې نوم', 'نام مکتب / مدرسه', 'School / Madrasa Name')} required>
                    {(id) => (
                      <div className="relative">
                        <SchoolIcon className="w-4 h-4 text-slate-400 absolute top-1/2 -translate-y-1/2 start-3 pointer-events-none" />
                        <input
                          id={id}
                          data-testid="license-school-input"
                          className={`${inputClassName} ps-9`}
                          placeholder={tri(
                            'د بېلګې په توګه: خوشحال خان عالي لېسه',
                            'مثلاً: لیسه عالی خوشحال خان',
                            'e.g. Khushal Khan High School',
                          )}
                          value={schoolName}
                          onChange={(e) => setSchoolName(e.target.value)}
                          required
                        />
                      </div>
                    )}
                  </Field>
                </div>

                <div className="sm:col-span-2">
                  <Field label={tri('ځانګړی کوډ', 'کود اختصاصی', 'Unique Activation Code')} required>
                    {(id) => (
                      <div className="relative">
                        <KeyRound className="w-4 h-4 text-slate-400 absolute top-1/2 -translate-y-1/2 start-3 pointer-events-none" />
                        <input
                          id={id}
                          data-testid="license-code-input"
                          className={`${inputClassName} ps-9 font-mono-num`}
                          placeholder={tri(
                            'له سوپر اډمین څخه ترلاسه شوی کوډ دلته ولیکئ',
                            'کود دریافتی از سوپر ادمین را اینجا وارد کنید',
                            'Enter the unique code issued by Super Admin',
                          )}
                          value={uniqueCode}
                          onChange={(e) => setUniqueCode(e.target.value)}
                          required
                        />
                      </div>
                    )}
                  </Field>
                </div>
              </div>

              <button
                type="submit"
                disabled={isSubmitting}
                data-testid="license-activate-btn"
                className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-teal-700 px-5 py-3 text-sm font-semibold text-white hover:bg-teal-800 disabled:opacity-60 transition-colors cursor-pointer"
              >
                <CheckCircle2 className="w-4 h-4" />
                <span>
                  {isSubmitting
                    ? tri('د تایید په حال کې...', 'در حال بررسی...', 'Verifying...')
                    : tri('تایید او سیسټم خلاصول', 'تایید و باز کردن سیستم', 'Verify & Unlock System')}
                </span>
              </button>
            </form>
          ) : reqSubmittedSummary ? (
            <div data-testid="request-submitted-banner" className="space-y-4 py-2">
              <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 space-y-2">
                <div className="flex items-center gap-2 text-emerald-900 font-bold text-sm">
                  <CheckCircle2 className="w-5 h-5 text-emerald-700 shrink-0" />
                  <span>
                    {tri(
                      'ستاسو د نوي ښوونځي د ثبت غوښتنه ثبت شوه!',
                      'درخواست ثبت مکتب جدید شما با موفقیت ثبت شد!',
                      'Your new school registration request has been submitted!',
                    )}
                  </span>
                </div>
                <p className="text-xs text-emerald-800 leading-relaxed">
                  {reqSubmittedSummary.savedOnline
                    ? tri(
                        'ستاسو غوښتنه مستقیم د اډمین ډشبورډ ته واستول شوه. له تایید وروسته به تاسو ته ځانګړی جواز کوډ درکړل شي.',
                        'درخواست شما مستقیماً به داشبورد ادمین ارسال شد. پس از تایید، کود جواز برای شما صادر می‌گردد.',
                        'Your request was sent to the Super Admin dashboard. Once approved, you will receive your unique license code.',
                      )
                    : tri(
                        'مهرباني وکړئ لاندې د واټساپ تڼۍ له لارې خپله غوښتنه له مالک سره شریکه کړئ.',
                        'لطفاً از طریق دکمه واتساپ زیر درخواست خود را ارسال کنید.',
                        'Please send your request summary via WhatsApp below.',
                      )}
                </p>
              </div>

              <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 space-y-2 text-xs">
                <div className="flex justify-between">
                  <span className="text-slate-500">{tri('ښوونځی / مدرسه:', 'مکتب / مدرسه:', 'Institution:')}</span>
                  <span className="font-bold text-slate-900">{reqSubmittedSummary.schoolName}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">{tri('ولایت / ولسوالي:', 'ولایت / ولسوالی:', 'Location:')}</span>
                  <span className="text-slate-800">
                    {reqSubmittedSummary.province} — {reqSubmittedSummary.district}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">{tri('ریفرل کوډ:', 'کود ریفرل:', 'Referral Code:')}</span>
                  <span dir="ltr" className="font-mono-num font-semibold text-teal-900">
                    {reqSubmittedSummary.referralCode || tri('نلري (معیاري)', 'ندارد', 'None (Direct)')}
                  </span>
                </div>
                <div className="flex justify-between border-t border-slate-200 pt-2">
                  <span className="text-slate-700 font-semibold">
                    {tri('د ورکړې خالص فیس:', 'فیس قابل پرداخت:', 'Net Payable Fee:')}
                  </span>
                  <span className="font-mono-num font-bold text-teal-900">
                    {reqSubmittedSummary.netFeeAmount.toLocaleString()} {referralSettings.currencyLabel}
                    {reqSubmittedSummary.discountPercent > 0
                      ? ` (-${reqSubmittedSummary.discountPercent}%)`
                      : ''}
                  </span>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2.5">
                <a
                  href={whatsappRequestHref}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex-1 inline-flex items-center justify-center gap-2 rounded-xl bg-teal-700 px-4 py-2.5 text-xs font-semibold text-white hover:bg-teal-800"
                >
                  <MessageCircle className="w-4 h-4" />
                  <span>{tri('په واټساپ استول', 'ارسال در واتساپ', 'Send via WhatsApp')}</span>
                </a>
                <button
                  type="button"
                  onClick={() => {
                    setReqSubmittedSummary(null);
                    setGateTab('activate');
                  }}
                  className="rounded-xl border border-slate-200 px-4 py-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  {tri('د جواز تایید پاڼې ته تلل', 'بازگشت به تایید جواز', 'Back to Activation')}
                </button>
              </div>
            </div>
          ) : (
            <form onSubmit={handleSubmitRegistrationRequest} className="space-y-4">
              <div className="space-y-1 border-b border-slate-100 pb-3">
                <div className="flex items-center gap-2 text-teal-800 text-xs font-semibold">
                  <Gift className="w-4 h-4" />
                  <span>
                    {tri(
                      'د نوي ښوونځي ثبت او د ریفرل تخفیف',
                      'ثبت مکتب جدید و تخفیف ریفرل',
                      'New School Registration & Referral Discount',
                    )}
                  </span>
                </div>
                <p className="text-xs text-slate-600 leading-relaxed">
                  {tri(
                    'د خپل ښوونځي معلومات ولیکئ. که کوم بل ښوونځي درته د ریفرل کوډ درکړی وي، دلته یې ولیکئ ترڅو پر فیس تخفیف ترلاسه کړئ (ریفرل کوډ اختیاري دی).',
                    'معلومات مکتب خود را وارد کنید. اگر از طرف مکتب دیگری کود ریفرل دارید وارد نمایید تا تخفیف بگیرید (اختیاری است).',
                    'Submit your school details. Entering a Referral Code is optional—use one to receive a registration discount, or leave blank for standard pricing.',
                  )}
                </p>
              </div>

              {reqError && (
                <div
                  role="alert"
                  className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-900"
                >
                  <AlertCircle className="w-4 h-4 text-rose-700 shrink-0 mt-0.5" />
                  <span>{reqError}</span>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <Field label={tri('ولایت', 'ولایت', 'Province')} required>
                  {(id) => (
                    <input
                      id={id}
                      data-testid="request-province-input"
                      className={inputClassName}
                      placeholder={tri('د بېلګې په توګه: کابل', 'مثلاً: کابل', 'e.g. Kabul')}
                      value={reqProvince}
                      onChange={(e) => setReqProvince(e.target.value)}
                      required
                    />
                  )}
                </Field>
                <Field label={tri('ولسوالي / ناحیه', 'ولسوالی / ناحیه', 'District')} required>
                  {(id) => (
                    <input
                      id={id}
                      data-testid="request-district-input"
                      className={inputClassName}
                      placeholder={tri('د بېلګې په توګه: ۴ ناحیه', 'مثلاً: ناحیه ۴', 'e.g. District 4')}
                      value={reqDistrict}
                      onChange={(e) => setReqDistrict(e.target.value)}
                      required
                    />
                  )}
                </Field>
                <div className="sm:col-span-2">
                  <Field label={tri('د مکتب / مدرسې نوم', 'نام مکتب / مدرسه', 'School / Madrasa Name')} required>
                    {(id) => (
                      <input
                        id={id}
                        data-testid="request-school-input"
                        className={inputClassName}
                        placeholder={tri('د تعلیمي مرکز بشپړ نوم', 'نام کامل مرکز تعلیمی', 'Full institution name')}
                        value={reqSchoolName}
                        onChange={(e) => setReqSchoolName(e.target.value)}
                        required
                      />
                    )}
                  </Field>
                </div>
                <Field label={tri('د مرکز ډول', 'نوعیت مرکز', 'Institution Type')}>
                  {(id) => (
                    <select
                      id={id}
                      className={selectClassName}
                      value={reqInstitutionType}
                      onChange={(e) =>
                        setReqInstitutionType(e.target.value as 'School' | 'Madrasa')
                      }
                    >
                      <option value="School">{tri('مکتب', 'مکتب', 'School')}</option>
                      <option value="Madrasa">{tri('مدرسه', 'مدرسه', 'Madrasa')}</option>
                    </select>
                  )}
                </Field>
                <Field label={tri('د واټساپ / اړیکې شمېره', 'شماره تماس / واتساپ', 'Contact Phone / WhatsApp')} required>
                  {(id) => (
                    <div dir="ltr" className="relative">
                      <Phone className="w-4 h-4 text-slate-400 absolute top-1/2 -translate-y-1/2 start-3 pointer-events-none" />
                      <input
                        id={id}
                        dir="ltr"
                        data-testid="request-phone-input"
                        className={`${inputClassName} ps-9 font-mono-num`}
                        placeholder="07XXXXXXXX"
                        value={reqPhone}
                        onChange={(e) => setReqPhone(e.target.value)}
                        required
                      />
                    </div>
                  )}
                </Field>

                {/* Optional Referral Code */}
                <div className="sm:col-span-2">
                  <Field
                    label={tri(
                      'د بلنې / ریفرل کوډ (اختیاري)',
                      'کود دعوت / ریفرل (اختیاری)',
                      'Referral Code (Optional)',
                    )}
                  >
                    {(id) => (
                      <div className="flex gap-2">
                        <input
                          id={id}
                          dir={reqReferralCode.trim() ? 'ltr' : dir}
                          data-testid="request-referral-code-input"
                          className={`${inputClassName} ${reqReferralCode.trim() ? 'font-mono-num' : ''} flex-1`}
                          placeholder={tri(
                            'که ریفرل کوډ لرئ دلته یې ولیکئ (اختیاري)',
                            'در صورت داشتن کود ریفرل وارد کنید (اختیاری)',
                            'Optional: enter REF-... code (leave blank if none)',
                          )}
                          value={reqReferralCode}
                          onChange={(e) => {
                            setReqReferralCode(e.target.value);
                            setVerifiedReferral(null);
                            setReferralLookupError('');
                          }}
                        />
                        <button
                          type="button"
                          data-testid="request-referral-verify-btn"
                          disabled={checkingReferral || !reqReferralCode.trim()}
                          onClick={() => void verifyEnteredReferralCode()}
                          className="rounded-lg border border-teal-200 bg-teal-50 px-3 py-2 text-xs font-semibold text-teal-900 hover:bg-teal-100 disabled:opacity-50 whitespace-nowrap cursor-pointer"
                        >
                          {checkingReferral ? t.loading : tri('تاییدول', 'بررسی', 'Verify')}
                        </button>
                      </div>
                    )}
                  </Field>
                  {verifiedReferral && (
                    <div
                      data-testid="request-referral-verified-badge"
                      className="mt-1.5 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-[11px] font-medium text-emerald-900"
                    >
                      {tri(
                        `ریفرل تایید شو: «${verifiedReferral.schoolName}» — تاسو ${referralSettings.buyerDiscountPercent}% تخفیف ترلاسه کوئ او لومړي ښوونځي ته ${referralSettings.referrerDiscountPercent}% د فیس امتیاز ثبتېږي.`,
                        `کود تایید شد: «${verifiedReferral.schoolName}» — شما ${referralSettings.buyerDiscountPercent}% تخفیف دریافت می‌کنید و به مکتب اول ${referralSettings.referrerDiscountPercent}% امتیاز فیس ثبت می‌شود.`,
                        `Verified: ${verifiedReferral.schoolName} — you save ${referralSettings.buyerDiscountPercent}% and the referring school earns ${referralSettings.referrerDiscountPercent}% credit.`,
                      )}
                    </div>
                  )}
                  {referralLookupError && (
                    <p className="mt-1.5 text-[11px] font-medium text-rose-700">
                      {referralLookupError}
                    </p>
                  )}
                </div>
              </div>

              {/* Live Price & Discount Preview */}
              <div
                data-testid="request-pricing-summary"
                className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 space-y-1.5 text-xs"
              >
                <div className="flex items-center justify-between text-slate-600">
                  <span>{tri('اصلي / ټاکلی فیس:', 'فیس معیاری:', 'Standard License Fee:')}</span>
                  <span className="font-mono-num font-semibold text-slate-800">
                    {requestPricing.baseFeeAmount.toLocaleString()} {referralSettings.currencyLabel}
                  </span>
                </div>
                <div className="flex items-center justify-between text-slate-600">
                  <span>{tri('د ریفرل تخفیف:', 'تخفیف ریفرل:', 'Referral Discount:')}</span>
                  <span
                    className={`font-mono-num font-semibold ${
                      requestPricing.discountAmount > 0 ? 'text-emerald-700' : 'text-slate-500'
                    }`}
                  >
                    {requestPricing.discountAmount > 0
                      ? `-${requestPricing.discountAmount.toLocaleString()} ${referralSettings.currencyLabel} (${requestPricing.discountPercent}%)`
                      : `0 ${referralSettings.currencyLabel} (0%)`}
                  </span>
                </div>
                <div className="flex items-center justify-between border-t border-slate-200 pt-1.5 font-bold text-slate-900">
                  <span>{tri('د ورکړې خالص فیس:', 'مبلغ قابل پرداخت:', 'Total Payable Fee:')}</span>
                  <span
                    data-testid="request-net-fee-value"
                    className="font-mono-num text-sm text-teal-900"
                  >
                    {requestPricing.netFeeAmount.toLocaleString()} {referralSettings.currencyLabel}
                  </span>
                </div>
              </div>

              <button
                type="submit"
                disabled={reqSubmitting}
                data-testid="request-submit-btn"
                className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-teal-700 px-5 py-3 text-sm font-semibold text-white hover:bg-teal-800 disabled:opacity-60 transition-colors cursor-pointer"
              >
                <Send className="w-4 h-4" />
                <span>
                  {reqSubmitting
                    ? tri('د استولو په حال کې...', 'در حال ارسال...', 'Submitting...')
                    : tri('د ثبت غوښتنه استول', 'ارسال درخواست ثبت', 'Submit Registration Request')}
                </span>
              </button>
            </form>
          )}

          {/* Read-Only Demo Account Entry */}
          <div className="rounded-xl border border-slate-200 bg-[#F4F8FB] p-4 flex flex-wrap items-center justify-between gap-3">
            <div className="min-w-0 flex-1 space-y-0.5">
              <div className="text-xs font-bold text-[#0B3B66]">
                {tri(
                  'غواړئ سیسټم مخکې له ثبت څخه وګورئ؟',
                  'می‌خواهید سیستم را قبل از ثبت مشاهده کنید؟',
                  'Want to preview the system before registering?',
                )}
              </div>
              <p className="text-[11px] text-slate-600 leading-relaxed">
                {tri(
                  'د Demo اکاونټ (admin / admin) له لارې نمونه يي معلوماتو ته یوازې د لیدلو په حالت کې داخل شئ — تغیرات نشي راتلای.',
                  'از طریق اکانت Demo (admin / admin) وارد بخش نمونه‌ای شوید — فقط حالت مشاهده و بدون تغییر.',
                  'Enter the read-only sample workspace with admin / admin credentials — no edits allowed.',
                )}
              </p>
            </div>
            <button
              type="button"
              data-testid="enter-demo-btn"
              onClick={enterDemoMode}
              className="inline-flex items-center gap-2 rounded-lg border border-[#0B3B66]/25 bg-[#0B3B66] px-4 py-2 text-xs font-semibold text-white hover:bg-[#082B4C] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Eye className="w-4 h-4 text-[#DFB13E]" />
              <span>{tri('Demo اکاونټ (admin / admin)', 'اکانت Demo (admin / admin)', 'Demo Account (admin / admin)')}</span>
            </button>
          </div>

          <div className="border-t border-slate-100 pt-4 space-y-3 text-xs text-slate-600">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="space-y-2 min-w-0 flex-1">
                <p className="text-slate-600">
                  {tri(
                    'کوډ نلرئ؟ د ثبت لپاره له مالک (سوپر اډمین) سره اړیکه ونیسئ:',
                    'کود ندارید؟ برای ثبت‌نام و دریافت جواز با سوپر ادمین تماس بگیرید:',
                    'Need a license code? Contact the Super Admin:',
                  )}
                </p>
                <div
                  data-testid="license-owner-contact"
                  className="flex flex-wrap items-center gap-x-5 gap-y-1.5 text-xs text-slate-800"
                >
                  <a
                    href={DEVELOPER_CONTACT.whatsappUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 font-medium text-teal-800 hover:text-teal-950 hover:underline"
                  >
                    <MessageCircle className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
                    <span>{tri('واټساپ:', 'واتساپ:', 'WhatsApp:')}</span>
                    <span dir="ltr" className="font-mono-num font-semibold">
                      {DEVELOPER_CONTACT.whatsappDisplay}
                    </span>
                  </a>
                  <a
                    href={`mailto:${DEVELOPER_CONTACT.email}`}
                    className="inline-flex items-center gap-1.5 font-medium text-teal-800 hover:text-teal-950 hover:underline"
                  >
                    <Mail className="w-3.5 h-3.5 text-teal-700 shrink-0" />
                    <span>{tri('ایمیل:', 'ایمیل:', 'Email:')}</span>
                    <span dir="ltr" className="font-mono-num font-semibold">
                      {DEVELOPER_CONTACT.email}
                    </span>
                  </a>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                {renewalMode && existingSchool && (
                  <button
                    type="button"
                    data-testid="cancel-renewal-btn"
                    onClick={() => setRenewalMode(false)}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer whitespace-nowrap"
                  >
                    <span>{t.back}</span>
                  </button>
                )}
                <button
                  type="button"
                  data-testid="open-super-admin-btn"
                  onClick={() => setSuperAdminPortalOpen(true)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-teal-50 hover:text-teal-900 hover:border-teal-200 transition-colors cursor-pointer whitespace-nowrap"
                >
                  <ShieldCheck className="w-3.5 h-3.5 text-teal-700" />
                  <span>{tri('د سوپر اډمین ننوتل', 'ورود سوپر ادمین', 'Super Admin')}</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      </main>

      <footer className="max-w-4xl w-full mx-auto text-center text-[11px] text-slate-500">
        {t.appName} — {tri('له فعالولو وروسته ۱۰۰٪ افلاین کار کوي', 'پس از فعال‌سازی ۱۰۰٪ آفلاین کار می‌کند', 'Works 100% offline after activation')}
      </footer>
    </div>
  );
};
