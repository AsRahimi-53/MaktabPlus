import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Building2,
  CheckCircle2,
  Cloud,
  Eye,
  KeyRound,
  Lock,
  LogIn,
  ShieldCheck,
  UserPlus,
} from 'lucide-react';
import { useDatabase } from '../context/DatabaseContext';
import { useI18n } from '../context/I18nContext';
import { Field, inputClassName } from './common/FormField';
import { BrandLogo } from './common/BrandLogo';
import { formatClassSectionLabel } from '../logic/classLabels';
import type { Language } from '../types/schema';

type AuthTab = 'signup' | 'login';

export const LockScreen: React.FC = () => {
  const {
    db,
    activationCert,
    login,
    registerSchoolAccount,
    isLicenseExpired,
    licenseExpiresAt,
    setRenewalMode,
    setSuperAdminPortalOpen,
    bypassOnboardingToLogin,
    setBypassOnboardingToLogin,
    isDemoMode,
    enterDemoMode,
    exitDemoMode,
  } = useDatabase();
  const { lang, dir, setLang, t, tri } = useI18n();

  const hasSchool = (db?.schools.length || 0) > 0;
  const hasAccounts = (db?.users.length || 0) > 0;
  const staffInviteEnabled = Boolean(
    db?.systemSettings.find((s) => s.Key === 'StaffSignupInviteCode')?.Value?.trim(),
  );
  const inviteRoleMode =
    db?.systemSettings.find((s) => s.Key === 'StaffSignupInviteRoleMode')?.Value || 'viewer';
  const inviteClassSectionId =
    db?.systemSettings.find((s) => s.Key === 'StaffSignupClassSectionId')?.Value?.trim() || '';
  const inviteClassLabel =
    db && inviteClassSectionId
      ? formatClassSectionLabel(
          db.classSections.find((cs) => cs.Id === inviteClassSectionId),
          db.classes,
          db.sections,
          inviteClassSectionId,
        )
      : '';
  const school = db?.schools[0];

  const [tab, setTab] = useState<AuthTab>(
    hasAccounts || bypassOnboardingToLogin ? 'login' : 'signup',
  );

  useEffect(() => {
    if (hasAccounts || bypassOnboardingToLogin) {
      setTab('login');
    } else {
      setTab('signup');
    }
  }, [hasAccounts, bypassOnboardingToLogin]);

  // Login form state
  const [loginUsername, setLoginUsername] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [loginError, setLoginError] = useState('');
  const [isLoggingIn, setIsLoggingIn] = useState(false);
  const [failedAttempts, setFailedAttempts] = useState(0);
  const [lockoutUntil, setLockoutUntil] = useState<number>(0);

  // Signup form state
  const [schoolCode, setSchoolCode] = useState('');
  const [inviteCode, setInviteCode] = useState('');
  const [signupUsername, setSignupUsername] = useState('');
  const [signupPassword, setSignupPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [signupError, setSignupError] = useState('');

  const BackIcon = dir === 'rtl' ? ArrowRight : ArrowLeft;

  const handleLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoginError('');

    const now = Date.now();
    if (lockoutUntil > now) {
      const secs = Math.ceil((lockoutUntil - now) / 1000);
      setLoginError(
        tri(
          `د ډېرو ناسمو هڅو له امله د ${secs} ثانیو لپاره ننوتل بند شول.`,
          `به دلیل تلاش‌های ناموفق، ورود برای ${secs} ثانیه مسدود شد.`,
          `Too many failed attempts. Try again in ${secs}s.`,
        ),
      );
      return;
    }

    setIsLoggingIn(true);
    try {
      const res = await login(loginUsername, loginPassword);
      if (!res.ok) {
        if (res.reason === 'noCloudAccount') {
          setLoginError(
            tri(
              'د دې ښوونځي اکاونټ تر اوسه له کلاوډ ډیټابیس سره نه دی همغږی شوی. که مو په بل موبایل کې جوړ کړی وي، هغه موبایل یو ځل انټرنېټ ته وصل او سیسټم خلاص کړئ ترڅو ډیټابیس اپلوډ شي؛ یا دلته نوی اکاونټ جوړ کړئ.',
              'اکانت این مکتب هنوز در دیتابیس کلود همگام نشده است. اگر در موبایل دیگر ساخته‌اید، آن موبایل را یک‌بار با انترنت باز کنید یا اینجا اکانت جدید بسازید.',
              'No synced account found in the cloud database for this school yet. Open the app online on your original device once to upload it, or create a new account here.',
            ),
          );
        } else if (res.reason === 'offlineNoAccount') {
          setLoginError(
            tri(
              'انټرنېټ بند دی او په دې ډیوایس کې محلي اکاونټ نشته. له کلاوډ ډیټابیس څخه د اکاونټ راوستلو لپاره انټرنېټ وصل کړئ.',
              'انترنت قطع است و اکانت محلی در این دستگاه وجود ندارد. برای اتصال به دیتابیس کلود انترنت را وصل کنید.',
              'You are offline and no local account exists on this device. Connect to the internet to sign in from the cloud database.',
            ),
          );
        } else {
          const nextFails = failedAttempts + 1;
          setFailedAttempts(nextFails);
          if (nextFails >= 5) {
            setLockoutUntil(Date.now() + 30_000);
            setFailedAttempts(0);
          }
          setLoginError(t.invalidCredentials);
        }
      } else {
        setFailedAttempts(0);
        setLockoutUntil(0);
      }
    } finally {
      setIsLoggingIn(false);
    }
  };

  const handleSignupSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setSignupError('');

    const res = registerSchoolAccount({
      schoolCode,
      inviteCode,
      username: signupUsername,
      password: signupPassword,
      confirmPassword,
    });

    if (!res.ok) {
      const errorMessages: Record<typeof res.errorKey, string> = {
        licenseExpired: tri(
          'د دې ښوونځي د فعالیت موده پای ته رسېدلې ده؛ د نوي کولو پرته نوی اکاونټ نشئ جوړولی.',
          'مدت فعالیت این مکتب به پایان رسیده است؛ بدون تمدید امکان ساخت اکانت جدید وجود ندارد.',
          'School activity duration has expired. Renew the license before creating new accounts.',
        ),
        emptySchoolCode: tri(
          'د ثبت شوي ښوونځي/مدرسې کوډ داخلول اړین دي.',
          'وارد کردن کود مکتب/مدرسه ثبت‌شده ضروری است.',
          'Registered school code is required.',
        ),
        invalidSchoolCode: tri(
          'ورکړل شوی کوډ د دې ثبت شوي ښوونځي له کوډ سره سمون نلري! بل ښوونځی یا نامجاز کس نشي ننوتلی.',
          'کود واردشده با کود مکتب ثبت‌شده مطابقت ندارد! مکتب دیگر یا شخص غیرمجاز اجازه ندارد.',
          'Entered code does not match this registered school. Access denied.',
        ),
        inviteCodeRequired: tri(
          'د دې ښوونځي لومړنی مدیر لا دمخه ثبت شوی؛ عادي کس پرته د مدیر له اجازې/تایید کوډ څخه اکاونټ نشي جوړولی.',
          'مدیر این مکتب قبلاً ثبت شده است؛ شخص عادی بدون کد تایید مدیر نمی‌تواند اکانت بسازد.',
          'This school already has a primary Admin. Self-registration is locked without an Admin Invite PIN.',
        ),
        invalidInviteCode: tri(
          'د مدیر د تایید کوډ ناسم دی. یوازې د ښوونځي مدیر کولی شي د کارکوونکو د اکاونټ اجازه ورکړي.',
          'کود تایید مدیر نادرست است. فقط مدیر مکتب می‌تواند اجازه ساخت اکانت بدهد.',
          'Invalid Admin Invite PIN. Contact your school Admin.',
        ),
        shortUsername: tri(
          'کارن نوم باید لږ تر لږه ۳ توري وي.',
          'نام کاربری باید حداقل ۳ حرف باشد.',
          'Username must be at least 3 characters.',
        ),
        duplicateUsername: tri(
          'دا کارن نوم مخکې ثبت شوی دی.',
          'این نام کاربری قبلاً ثبت شده است.',
          'Username already exists.',
        ),
        shortPassword: tri(
          'پټنوم باید لږ تر لږه ۴ توري وي.',
          'رمز عبور باید حداقل ۴ حرف باشد.',
          'Password must be at least 4 characters.',
        ),
        passwordMismatch: tri(
          'پټنوم او د هغه تایید سره برابر نه دي.',
          'رمز عبور و تکرار آن یکسان نیستند.',
          'Passwords do not match.',
        ),
      };
      setSignupError(errorMessages[res.errorKey]);
    }
  };

  const displaySchoolTitle = school
    ? `${school.Name}${school.Province ? ` · ${school.Province}` : ''}`
    : activationCert
      ? `${activationCert.schoolName}${activationCert.province ? ` · ${activationCert.province}` : ''}`
      : t.appSubtitle;

  return (
    <div
      dir={dir}
      data-testid="lock-screen-view"
      className="min-h-screen bg-[#EEF4F3] flex flex-col justify-between py-6 px-4 sm:px-6"
    >
      {/* Top Bar */}
      <header className="max-w-4xl w-full mx-auto flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="rounded-xl bg-white border border-slate-200/90 p-1 shadow-xs shrink-0">
            <BrandLogo size={46} variant="full" title={t.appName} />
          </div>
          <div>
            <div className="text-base font-bold text-slate-900">{t.appName}</div>
            <div className="text-xs text-slate-600">{displaySchoolTitle}</div>
          </div>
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
                lang === item.code ? 'bg-teal-700 text-white' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>
      </header>

      {/* Main Entry Auth Card */}
      <main className="max-w-md w-full mx-auto my-8">
        <div className="rounded-2xl border border-slate-200 bg-white p-6 sm:p-7 space-y-5 shadow-xs">
          {/* 3-Step Security Flow Header */}
          <div className="flex items-center justify-between gap-2 text-[11px] font-medium border-b border-slate-100 pb-3.5">
            <span className="inline-flex items-center gap-1 text-emerald-700 font-semibold">
              <CheckCircle2 className="w-3.5 h-3.5" />
              <span>{tri('۱. د ښوونځي ثبت', '۱. ثبت مکتب', '1. School Verified')}</span>
            </span>
            <span className="text-slate-300">•</span>
            <span
              className={
                tab === 'signup'
                  ? 'text-teal-800 font-bold'
                  : hasAccounts
                    ? 'text-emerald-700'
                    : 'text-slate-500'
              }
            >
              {tri('۲. د اکاونټ جوړول', '۲. ساخت اکانت', '2. Create Account')}
            </span>
            <span className="text-slate-300">•</span>
            <span className={tab === 'login' ? 'text-teal-800 font-bold' : 'text-slate-500'}>
              {tri('۳. ننوتل', '۳. ورود', '3. Sign In')}
            </span>
          </div>

          {isLicenseExpired && (
            <div
              role="alert"
              data-testid="lock-expired-banner"
              className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-900 space-y-1.5"
            >
              <div className="font-semibold">
                {tri(
                  `د ښوونځي د فعالیت وخت پای ته رسېدلی${licenseExpiresAt ? ` (${licenseExpiresAt})` : ''}!`,
                  `مدت فعالیت مکتب به پایان رسیده است${licenseExpiresAt ? ` (${licenseExpiresAt})` : ''}!`,
                  `School activity license expired${licenseExpiresAt ? ` (${licenseExpiresAt})` : ''}!`,
                )}
              </div>
              <p className="text-[11px] leading-relaxed">
                {tri(
                  'سیستم اوس یوازې د لیدلو په حالت کې دی او نوي معلومات نشئ ثبتولی. د جواز نوي کولو لپاره نوی کوډ داخل کړئ.',
                  'سیستم فقط در حالت مشاهده قرار دارد و امکان ثبت معلومات جدید نیست.',
                  'System is strictly Read-Only. Enter a renewed license code to unlock data entry.',
                )}
              </p>
              <button
                type="button"
                onClick={() => setRenewalMode(true)}
                className="font-bold text-teal-800 underline cursor-pointer"
              >
                {tri('د جواز نوي کول / کوډ داخلول', 'تمدید جواز / وارد کردن کود', 'Renew License Code')}
              </button>
            </div>
          )}

          {/* Tabs: Create Account & Sign In */}
          {!isDemoMode && (
            <div className="grid grid-cols-2 gap-1 rounded-xl border border-slate-200 bg-slate-50 p-1">
              <button
                type="button"
                data-testid="auth-tab-signup"
                onClick={() => {
                  setTab('signup');
                  setSignupError('');
                }}
                className={`inline-flex items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-semibold cursor-pointer ${
                  tab === 'signup'
                    ? 'bg-teal-700 text-white shadow-2xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <UserPlus className="w-3.5 h-3.5" />
                <span>{tri('د اکاونټ جوړول', 'ساخت اکانت', 'Create Account')}</span>
              </button>
              <button
                type="button"
                data-testid="auth-tab-login"
                onClick={() => {
                  setTab('login');
                  setLoginError('');
                }}
                className={`inline-flex items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-semibold cursor-pointer ${
                  tab === 'login'
                    ? 'bg-teal-700 text-white shadow-2xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <LogIn className="w-3.5 h-3.5" />
                <span>{tri('ننوتل', 'ورود', 'Sign In')}</span>
              </button>
            </div>
          )}

          {isDemoMode && (
            <div
              data-testid="demo-lock-notice"
              className="flex items-start gap-2.5 rounded-xl border border-[#0B3B66]/20 bg-[#F4F8FB] px-3.5 py-2.5 text-xs text-slate-800"
            >
              <Eye className="w-4 h-4 text-[#0B3B66] shrink-0 mt-0.5" />
              <div className="space-y-0.5">
                <div className="font-bold text-[#0B3B66]">
                  {tri('Demo حالت (یوازې د لیدلو لپاره)', 'حالت Demo (فقط برای مشاهده)', 'Demo Mode (Read-Only Preview)')}
                </div>
                <div>
                  {tri(
                    'کارن نوم: admin · پټنوم: admin',
                    'نام کاربری: admin · رمز عبور: admin',
                    'Username: admin · Password: admin',
                  )}
                </div>
              </div>
            </div>
          )}

          {tab === 'signup' ? (
            !hasSchool ? (
              <div
                data-testid="signup-needs-school-notice"
                className="rounded-xl border border-teal-200 bg-teal-50/70 p-4 text-xs text-teal-950 space-y-3 leading-relaxed"
              >
                <div>
                  {tri(
                    'د نوي اکاونټ جوړولو لپاره لومړی د تعلیمي مرکز پروفایل ثبت کړئ. که مو مخکې په بل موبایل یا کمپیوټر کې ثبت کړی وي، مستقیم «ننوتل» برخه وکاروئ.',
                    'برای ساخت اکانت جدید ابتدا مشخصات مکتب/مدرسه را ثبت کنید. اگر قبلاً در دستگاه دیگری ثبت کرده‌اید، از بخش «ورود» استفاده نمایید.',
                    'Complete the new school profile before creating the first local account, or switch to Sign In if this school already exists on another device.',
                  )}
                </div>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    data-testid="lock-go-onboarding-btn"
                    onClick={() => setBypassOnboardingToLogin(false)}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-teal-700 px-3.5 py-2 text-xs font-semibold text-white hover:bg-teal-800 cursor-pointer"
                  >
                    <Building2 className="w-3.5 h-3.5" />
                    <span>
                      {tri('د ښوونځي پروفایل ثبتول', 'ثبت مشخصات مکتب', 'Register New School')}
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setTab('login')}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-teal-300 bg-white px-3.5 py-2 text-xs font-semibold text-teal-800 hover:bg-teal-50 cursor-pointer"
                  >
                    <LogIn className="w-3.5 h-3.5" />
                    <span>{tri('ننوتل', 'ورود', 'Sign In')}</span>
                  </button>
                </div>
              </div>
            ) : (
              <form onSubmit={handleSignupSubmit} className="space-y-4">
                {!hasAccounts ? (
                  <div
                    data-testid="first-admin-signup-notice"
                    className="rounded-xl border border-teal-200 bg-teal-50/70 px-3.5 py-2.5 text-xs text-teal-950 leading-relaxed"
                  >
                    {tri(
                      'دا د دې ښوونځي لومړنی اکاونټ (د مدیر اکاونټ) دی. یوازې د خپل ثبت شوي ښوونځي کوډ، کارن نوم او پټنوم ولیکئ — کوم بل امنیتي پن نه غواړي.',
                      'این اولین حساب کاربری (حساب مدیر) این مکتب است. تنها کود مکتب ثبت‌شده، نام کاربری و رمز عبور را وارد کنید — نیاز به پین اضافی نیست.',
                      'This creates the primary school Admin account using only your registered school code — no extra PIN is needed.',
                    )}
                  </div>
                ) : (
                  <div
                    data-testid="claimed-school-signup-notice"
                    className="rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-950 space-y-2 leading-relaxed"
                  >
                    <div>
                      {staffInviteEnabled
                        ? inviteRoleMode === 'teacherClassAttendance'
                          ? tri(
                              `دا د تایید کوډ د ښوونکي اکاونټ لپاره دی: له ثبت وروسته به یوازې${inviteClassLabel ? ` د «${inviteClassLabel}» ټولګي` : ''} د شاګردانو حاضري اخیستلی شئ او نورو برخو ته به لاسرسی نلرئ.`,
                              `این کد تایید برای حساب معلم است: پس از ثبت فقط حاضری شاگردان${inviteClassLabel ? ` صنف «${inviteClassLabel}»` : ''} را گرفته می‌توانید.`,
                              `Teacher Attendance Invite: after creating your account, you will only have student attendance access${inviteClassLabel ? ` for "${inviteClassLabel}"` : ''}.`,
                            )
                          : tri(
                              'د دې ښوونځي لومړنی مدیر لا دمخه ثبت شوی دی. که تاسو مدیر یاست د «ننوتل» له لارې داخل شئ؛ نوی کارکوونکی دلته د ښوونځي کوډ او د مدیر لخوا ورکړل شوي تایید کوډ (INV-...) ته اړتیا لري.',
                              'مدیر این مکتب قبلاً ثبت شده است. کارمندان جدید به کود مکتب و کود تایید مدیر (INV-...) نیاز دارند.',
                              'Primary Admin already exists. New staff require both the school code and the Admin Invite PIN (INV-...).',
                            )
                        : tri(
                            'د دې ښوونځي لومړنی مدیر لا دمخه ثبت شوی دی او اوس مهال د نوي کارکوونکي خپلسری ثبت قلف دی. مدیر باید د «ننوتل» له لارې داخل شي او د «کاروونکي او امنیت» برخې څخه کارن اضافه یا د تایید کوډ (INV-...) فعال کړي.',
                            'مدیر این مکتب قبلاً ثبت شده و ثبت‌نام خودکار قفل است. مدیر باید وارد شده و از بخش کاربران و امنیت حساب بسازد یا پین تایید (INV-...) را فعال کند.',
                            'Primary Admin already exists and staff self-registration is locked. Sign in as Admin to add users or enable an Invite PIN in Users & Security.',
                          )}
                    </div>
                    <button
                      type="button"
                      onClick={() => setTab('login')}
                      className="font-semibold text-teal-800 underline cursor-pointer"
                    >
                      {tri('د ننوتلو برخې ته تلل ←', 'رفتن به بخش ورود ←', 'Go to Sign In →')}
                    </button>
                  </div>
                )}

                {signupError && (
                  <div
                    role="alert"
                    data-testid="signup-error-banner"
                    className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-900"
                  >
                    <AlertCircle className="w-4 h-4 text-rose-700 shrink-0 mt-0.5" />
                    <span>{signupError}</span>
                  </div>
                )}

                {(!hasAccounts || staffInviteEnabled) && (
                  <>
                    <Field
                      label={tri('د ثبت شوي ښوونځي کوډ', 'کود مکتب ثبت‌شده', 'Registered School Code')}
                      required
                    >
                      {(id) => (
                        <div className="relative">
                          <KeyRound className="w-4 h-4 text-slate-400 absolute top-1/2 -translate-y-1/2 start-3 pointer-events-none" />
                          <input
                            id={id}
                            data-testid="signup-school-code-input"
                            className={`${inputClassName} ps-9 font-mono-num`}
                            placeholder={tri(
                              'د خپل ثبت شوي ښوونځي ځانګړی کوډ ولیکئ',
                              'کود اختصاصی مکتب خود را بنویسید',
                              'Enter registered school code',
                            )}
                            value={schoolCode}
                            onChange={(e) => setSchoolCode(e.target.value)}
                            required
                          />
                        </div>
                      )}
                    </Field>

                    {hasAccounts && staffInviteEnabled && (
                      <Field
                        label={tri(
                          'د مدیر د تایید کوډ (امنیتي پن)',
                          'کود تایید مدیر (پین امنیتی)',
                          'Admin Invite PIN',
                        )}
                        required
                      >
                        {(id) => (
                          <input
                            id={id}
                            data-testid="signup-invite-code-input"
                            className={`${inputClassName} font-mono-num`}
                            placeholder={tri(
                              'د ښوونځي د مدیر لخوا ورکړل شوی کوډ (مثلاً INV-...)',
                              'کود تایید دریافت‌شده از مدیر مکتب',
                              'Invite PIN from school Admin',
                            )}
                            value={inviteCode}
                            onChange={(e) => setInviteCode(e.target.value)}
                            required
                          />
                        )}
                      </Field>
                    )}

                    <Field label={t.username} required>
                      {(id) => (
                        <input
                          id={id}
                          data-testid="signup-username-input"
                          className={inputClassName}
                          value={signupUsername}
                          onChange={(e) => setSignupUsername(e.target.value)}
                          required
                        />
                      )}
                    </Field>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <Field label={t.password} required>
                        {(id) => (
                          <input
                            id={id}
                            type="password"
                            data-testid="signup-password-input"
                            className={inputClassName}
                            value={signupPassword}
                            onChange={(e) => setSignupPassword(e.target.value)}
                            required
                          />
                        )}
                      </Field>
                      <Field label={tri('د پټنوم تایید', 'تایید رمز عبور', 'Confirm Password')} required>
                        {(id) => (
                          <input
                            id={id}
                            type="password"
                            data-testid="signup-confirm-password-input"
                            className={inputClassName}
                            value={confirmPassword}
                            onChange={(e) => setConfirmPassword(e.target.value)}
                            required
                          />
                        )}
                      </Field>
                    </div>

                    <button
                      type="submit"
                      disabled={isLicenseExpired}
                      data-testid="signup-submit-btn"
                      className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-teal-700 py-2.5 text-sm font-semibold text-white hover:bg-teal-800 disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
                    >
                      <UserPlus className="w-4 h-4" />
                      <span>
                        {tri('اکاونټ جوړول او ننوتل', 'ساخت اکانت و ورود', 'Create Account & Enter')}
                      </span>
                    </button>
                  </>
                )}
              </form>
            )
          ) : (
            <form onSubmit={handleLoginSubmit} className="space-y-4">
              {!hasAccounts && (
                <div
                  data-testid="cloud-signin-hint"
                  className="flex items-start gap-2.5 rounded-xl border border-teal-200 bg-teal-50/70 px-3.5 py-2.5 text-xs text-teal-950 leading-relaxed"
                >
                  <Cloud className="w-4 h-4 text-teal-700 shrink-0 mt-0.5" />
                  <span>
                    {tri(
                      'که مو مخکې په بل موبایل یا کمپیوټر کې دې ښوونځي ته اکاونټ جوړ کړی وي، خپل کارن نوم او پټنوم دلته ولیکئ؛ سیسټم به له کلاوډ ډیټابیس سره وصل او هماغه ثبت شوی ښوونځی به راخلاص کړي.',
                      'اگر قبلاً در موبایل یا کمپیوتر دیگری حساب ساخته‌اید، نام کاربری و رمز خود را بنویسید تا سیستم به دیتابیس کلود وصل شده و مکتب ثبت‌شده شما را باز کند.',
                      'If you already created an account on another device, enter your username and password here to connect to the cloud database and unlock your registered school.',
                    )}
                  </span>
                </div>
              )}

              {loginError && (
                <div
                  role="alert"
                  data-testid="login-error-banner"
                  className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-900"
                >
                  <AlertCircle className="w-4 h-4 text-rose-700 shrink-0 mt-0.5" />
                  <span>{loginError}</span>
                </div>
              )}

              <Field label={t.username} required>
                {(id) => (
                  <input
                    id={id}
                    data-testid="login-username-input"
                    className={inputClassName}
                    value={loginUsername}
                    onChange={(e) => setLoginUsername(e.target.value)}
                    required
                  />
                )}
              </Field>
              <Field label={t.password} required>
                {(id) => (
                  <input
                    id={id}
                    type="password"
                    data-testid="login-password-input"
                    className={inputClassName}
                    value={loginPassword}
                    onChange={(e) => setLoginPassword(e.target.value)}
                    required
                  />
                )}
              </Field>
              <button
                type="submit"
                disabled={isLoggingIn}
                data-testid="login-submit-btn"
                className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-teal-700 py-2.5 text-sm font-semibold text-white hover:bg-teal-800 disabled:opacity-50 cursor-pointer"
              >
                <Lock className="w-4 h-4" />
                <span>
                  {isLoggingIn
                    ? tri('له ډیټابیس سره وصلېدل...', 'در حال اتصال به دیتابیس...', 'Connecting & Signing In...')
                    : tri('سیسټم ته ننوتل', 'ورود به سیستم', 'Sign In')}
                </span>
              </button>
            </form>
          )}

          <div className="border-t border-slate-100 pt-3 flex flex-wrap items-center justify-between gap-2">
            {isDemoMode ? (
              <button
                type="button"
                data-testid="lock-exit-demo-btn"
                onClick={exitDemoMode}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 hover:text-slate-900 cursor-pointer"
              >
                <BackIcon className="w-3.5 h-3.5 text-slate-500" />
                <span>{tri('له Demo وتل / خپل ښوونځی ثبتول', 'خروج از Demo / ثبت مکتب', 'Exit Demo / Register School')}</span>
              </button>
            ) : !hasSchool ? (
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  data-testid="back-to-onboarding-btn"
                  onClick={() => setBypassOnboardingToLogin(false)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-50 hover:text-slate-900 cursor-pointer"
                >
                  <BackIcon className="w-3.5 h-3.5 text-slate-500" />
                  <span>{tri('د نوي ښوونځي ثبت', 'ثبت مکتب جدید', 'School Setup')}</span>
                </button>
                <button
                  type="button"
                  data-testid="lock-enter-demo-btn"
                  onClick={enterDemoMode}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[#0B3B66]/25 bg-[#F4F8FB] px-3 py-1.5 text-xs font-semibold text-[#0B3B66] hover:bg-slate-100 cursor-pointer"
                >
                  <Eye className="w-3.5 h-3.5 text-[#C89526]" />
                  <span>{tri('Demo اکاونټ', 'اکانت Demo', 'Demo')}</span>
                </button>
              </div>
            ) : (
              <button
                type="button"
                data-testid="switch-school-license-btn"
                onClick={() => setRenewalMode(true)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-50 hover:text-slate-900 cursor-pointer"
              >
                <KeyRound className="w-3.5 h-3.5 text-slate-500" />
                <span>{tri('د ښوونځي کوډ بدلول', 'تغییر کود مکتب', 'Switch / Renew School')}</span>
              </button>
            )}
            <button
              type="button"
              data-testid="open-super-admin-from-lock-btn"
              onClick={() => setSuperAdminPortalOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-teal-50 hover:text-teal-900 cursor-pointer"
            >
              <ShieldCheck className="w-3.5 h-3.5 text-teal-700" />
              <span>{tri('د سوپر اډمین ننوتل', 'ورود سوپر ادمین', 'Super Admin')}</span>
            </button>
          </div>
        </div>
      </main>

      <footer className="max-w-4xl w-full mx-auto text-center text-[11px] text-slate-500">
        {t.appName}
      </footer>
    </div>
  );
};
