import test from 'node:test';
import assert from 'node:assert/strict';
import {
  checkLicenseStatus,
  classifySuperAdminAuthError,
  computeEffectiveShamsiDate,
  computeInstitutionScopeKey,
  computeLicenseId,
  createSignedCertificate,
  DEVELOPER_CONTACT,
  doesDatabaseMatchCertificate,
  durationPresetToDays,
  generateOfflineSignedCode,
  generateStaffInviteCode,
  generateUniqueLicenseCode,
  isCertificateActive,
  isSuperAdminEmail,
  isValidShamsiExpiryDate,
  normalizeLicenseField,
  normalizeShamsiExpiryInput,
  sha256Hex,
  validateAccountSignup,
  verifyLocalCertificateIntegrity,
  verifyOfflineSignedCode,
  verifySchoolRegistrationCode,
} from './licensing';

test('sha256Hex produces standard NIST SHA-256 digest synchronously', () => {
  assert.equal(
    sha256Hex('abc'),
    'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad',
  );
});

test('normalizeLicenseField & computeLicenseId handle Pashto/Arabic glyph and spacing differences deterministically', () => {
  assert.equal(normalizeLicenseField('  ليسه  خوشحال   خان  '), 'لیسه خوشحال خان');
  assert.equal(normalizeLicenseField('كابل'), normalizeLicenseField('کابل'));

  const id1 = computeLicenseId('کابل', 'پغمان', 'ليسه خوشحال خان', 'kbl-4421-ab');
  const id2 = computeLicenseId('  كابل ', ' پغمان ', 'لیسه  خوشحال خان', 'KBL-4421-AB');
  assert.equal(id1, id2);
  assert.equal(id1.length, 64);

  // Any change to one of the 4 fields changes the license ID completely
  const idWrongDistrict = computeLicenseId('کابل', 'چهارآسیاب', 'لیسه خوشحال خان', 'KBL-4421-AB');
  assert.notEqual(id1, idWrongDistrict);
});

test('generateOfflineSignedCode & verifyOfflineSignedCode bind strictly to Province, District, School Name, and expiry', () => {
  const token = generateOfflineSignedCode({
    province: 'ننګرهار',
    district: 'جلال آباد',
    schoolName: 'دارالعلوم نجم المدارس',
    institutionType: 'Madrasa',
    levelType: 'DarulUloom',
    uniqueCode: 'NGR-9012-XY',
    expiresAt: '1406-01-01',
  });

  assert.ok(token.startsWith('MKO-'));

  // Valid matching 4 fields before expiry
  const okRes = verifyOfflineSignedCode('ننګرهار', 'جلال آباد', 'دارالعلوم نجم المدارس', token, '1405-06-01');
  assert.equal(okRes.valid, true);
  assert.equal(okRes.license?.institutionType, 'Madrasa');
  assert.equal(okRes.license?.uniqueCode, 'NGR-9012-XY');

  // Wrong province/district/name must fail
  assert.equal(
    verifyOfflineSignedCode('کندهار', 'جلال آباد', 'دارالعلوم نجم المدارس', token, '1405-06-01').valid,
    false,
  );
  assert.equal(
    verifyOfflineSignedCode('ننګرهار', 'کامه', 'دارالعلوم نجم المدارس', token, '1405-06-01').valid,
    false,
  );
  assert.equal(
    verifyOfflineSignedCode('ننګرهار', 'جلال آباد', 'بله مدرسه', token, '1405-06-01').valid,
    false,
  );

  // Tampered signature must fail
  const tampered = `${token.slice(0, -1)}Z`;
  assert.equal(
    verifyOfflineSignedCode('ننګرهار', 'جلال آباد', 'دارالعلوم نجم المدارس', tampered, '1405-06-01').valid,
    false,
  );

  // Expired token must fail
  assert.deepEqual(
    verifyOfflineSignedCode('ننګرهار', 'جلال آباد', 'دارالعلوم نجم المدارس', token, '1406-02-01'),
    { valid: false, reason: 'expired' },
  );
});

test('createSignedCertificate & isCertificateActive enforce offline certificate integrity, suspension, and expiry', () => {
  const cert = createSignedCertificate(
    {
      id: computeLicenseId('کابل', 'مرکز', 'الفلاح لېسه', 'KBL-1122-MN'),
      province: 'کابل',
      district: 'مرکز',
      schoolName: 'الفلاح لېسه',
      institutionType: 'School',
      levelType: 'HighSchool',
      uniqueCode: 'KBL-1122-MN',
      adminUsername: 'admin',
      adminPassword: 'pass',
      planName: 'Annual',
      expiresAt: '1406-01-01',
      status: 'Active',
    },
    '1405-01-10',
    'online',
  );

  assert.equal(verifyLocalCertificateIntegrity(cert), true);
  assert.deepEqual(isCertificateActive(cert, '1405-05-01'), { active: true });
  assert.deepEqual(isCertificateActive(cert, '1406-05-01'), { active: false, reason: 'expired' });

  // Tampering schoolName locally breaks signature
  const tampered = { ...cert, schoolName: 'Fake School' };
  assert.equal(verifyLocalCertificateIntegrity(tampered), false);
  assert.deepEqual(isCertificateActive(tampered, '1405-05-01'), { active: false, reason: 'tampered' });

  assert.deepEqual(checkLicenseStatus({ status: 'Suspended', expiresAt: '' }, '1405-05-01'), {
    ok: false,
    status: 'Suspended',
  });
});

test('isSuperAdminEmail & generateUniqueLicenseCode behave safely', () => {
  assert.equal(isSuperAdminEmail('salamraihan53@gmail.com'), true);
  assert.equal(isSuperAdminEmail(' SALAMRAIHAN53@GMAIL.COM '), true);
  assert.equal(isSuperAdminEmail('other@gmail.com'), false);
  assert.equal(isSuperAdminEmail(null), false);

  const code = generateUniqueLicenseCode('KBL');
  assert.match(code, /^KBL-[A-Z0-9]{4}-[A-Z0-9]{4}$/);
});

test('verifySchoolRegistrationCode & validateAccountSignup protect registered schools from other schools and outsiders', () => {
  const cert = createSignedCertificate(
    {
      id: computeLicenseId('کابل', 'کابل مرکز', 'خوشحال خان لېسه', 'KBL-8821-XP'),
      province: 'کابل',
      district: 'کابل مرکز',
      schoolName: 'خوشحال خان لېسه',
      institutionType: 'School',
      levelType: 'HighSchool',
      uniqueCode: 'KBL-8821-XP',
      adminUsername: 'admin',
      adminPassword: 'pass',
      planName: 'Standard',
      expiresAt: '',
      status: 'Active',
    },
    '1405-01-01',
    'offline-token',
  );

  const offlineToken = generateOfflineSignedCode({
    province: 'کابل',
    district: 'کابل مرکز',
    schoolName: 'خوشحال خان لېسه',
    institutionType: 'School',
    levelType: 'HighSchool',
    uniqueCode: 'KBL-8821-XP',
    expiresAt: '',
  });

  // Accepts exact code or its matching offline token, rejects other school's code
  assert.equal(verifySchoolRegistrationCode('kbl-8821-xp', cert), true);
  assert.equal(verifySchoolRegistrationCode(offlineToken, cert), true);
  assert.equal(verifySchoolRegistrationCode('OTHER-SCHOOL-11', cert), false);

  // First account creation requires valid school code
  assert.deepEqual(
    validateAccountSignup({
      enteredSchoolCode: 'WRONG-999',
      cert,
      isFirstAccount: true,
      username: 'modir',
      password: 'secret',
      confirmPassword: 'secret',
      existingUsernames: [],
    }),
    { ok: false, errorKey: 'invalidSchoolCode' },
  );

  assert.deepEqual(
    validateAccountSignup({
      enteredSchoolCode: 'KBL-8821-XP',
      cert,
      isFirstAccount: true,
      username: 'modir',
      password: 'secret',
      confirmPassword: 'secret',
      existingUsernames: [],
    }),
    { ok: true },
  );

  // Subsequent self-registration is blocked when Admin Invite PIN is locked
  assert.deepEqual(
    validateAccountSignup({
      enteredSchoolCode: 'KBL-8821-XP',
      cert,
      isFirstAccount: false,
      expectedInviteCode: '',
      enteredInviteCode: '',
      username: 'outsider',
      password: 'secret',
      confirmPassword: 'secret',
      existingUsernames: ['modir'],
    }),
    { ok: false, errorKey: 'inviteCodeRequired' },
  );

  // Allowed only when BOTH registered school code and Admin Invite PIN match
  const invite = generateStaffInviteCode();
  assert.match(invite, /^INV-[A-Z0-9]{6}$/);
  assert.deepEqual(
    validateAccountSignup({
      enteredSchoolCode: 'KBL-8821-XP',
      cert,
      isFirstAccount: false,
      expectedInviteCode: invite,
      enteredInviteCode: 'INV-WRONG1',
      username: 'teacher1',
      password: 'secret',
      confirmPassword: 'secret',
      existingUsernames: ['modir'],
    }),
    { ok: false, errorKey: 'invalidInviteCode' },
  );
  assert.deepEqual(
    validateAccountSignup({
      enteredSchoolCode: 'KBL-8821-XP',
      cert,
      isFirstAccount: false,
      expectedInviteCode: invite,
      enteredInviteCode: invite,
      username: 'teacher1',
      password: 'secret',
      confirmPassword: 'secret',
      existingUsernames: ['modir'],
    }),
    { ok: true },
  );
});

test('DEVELOPER_CONTACT and classifySuperAdminAuthError match official details without exposing email in auth errors', () => {
  assert.equal(DEVELOPER_CONTACT.developerName, 'Yaraan Technology');
  assert.equal(DEVELOPER_CONTACT.telegramUrl, 'https://t.me/YaraanMedia');
  assert.equal(DEVELOPER_CONTACT.whatsappDisplay, '0747844817');
  assert.equal(DEVELOPER_CONTACT.email, 'Yaraan817@gmail.com');
  assert.equal(isSuperAdminEmail('salamraihan53@gmail.com'), true);
  assert.equal(isSuperAdminEmail('Yaraan817@gmail.com'), false);

  assert.equal(classifySuperAdminAuthError('UNAUTHORIZED_SUPER_ADMIN'), 'unauthorizedEmail');
  assert.equal(classifySuperAdminAuthError('EMAIL_NOT_VERIFIED'), 'emailNotVerified');
  assert.equal(classifySuperAdminAuthError('Firebase: Error (auth/operation-not-allowed).'), 'providerDisabled');
  assert.equal(classifySuperAdminAuthError('Firebase: Error (auth/wrong-password).'), 'invalidCredentials');
});

test('Shamsi expiry normalization, duration presets, and monotonic clock guard prevent expiry bypass', () => {
  assert.equal(normalizeShamsiExpiryInput('۱۴۰۵/۰۹/۳۰'), '1405-09-30');
  assert.equal(normalizeShamsiExpiryInput('1406-1-5'), '1406-01-05');
  assert.equal(isValidShamsiExpiryDate('1405-09-30'), true);
  assert.equal(isValidShamsiExpiryDate('1405-15-01'), false);
  assert.equal(durationPresetToDays('1m'), 30);
  assert.equal(durationPresetToDays('3m'), 90);
  assert.equal(durationPresetToDays('6m'), 180);
  assert.equal(durationPresetToDays('1y'), 365);
  assert.equal(durationPresetToDays('unlimited'), null);

  // Even if device clock is rolled back to 1405-01-01 after having reached 1406-02-01, effective date stays 1406-02-01
  const effectiveToday = computeEffectiveShamsiDate('1405-01-01', '1406-02-01', '1405-01-10');
  assert.equal(effectiveToday, '1406-02-01');

  const cert = createSignedCertificate(
    {
      id: computeLicenseId('کابل', 'مرکز', 'الفلاح لېسه', 'KBL-1122-MN'),
      province: 'کابل',
      district: 'مرکز',
      schoolName: 'الفلاح لېسه',
      institutionType: 'School',
      levelType: 'HighSchool',
      uniqueCode: 'KBL-1122-MN',
      adminUsername: 'admin',
      adminPassword: 'pass',
      planName: 'Annual',
      expiresAt: '1406-01-01',
      status: 'Active',
    },
    '1405-01-10',
    'offline-token',
  );
  assert.deepEqual(isCertificateActive(cert, effectiveToday), { active: false, reason: 'expired' });
});

test('computeInstitutionScopeKey & doesDatabaseMatchCertificate isolate new schools cleanly from previous browser data', () => {
  const scopeA = computeInstitutionScopeKey('کابل', 'کابل مرکز', 'خوشحال خان ليسه');
  const scopeARenewed = computeInstitutionScopeKey(' كابل ', 'کابل  مرکز', 'خوشحال خان لیسه');
  const scopeB = computeInstitutionScopeKey('کابل', 'پغمان', 'رحمان بابا لېسه');

  assert.ok(scopeA.startsWith('inst_'));
  assert.equal(scopeA, scopeARenewed);
  assert.notEqual(scopeA, scopeB);

  const certB = createSignedCertificate(
    {
      id: computeLicenseId('کابل', 'پغمان', 'رحمان بابا لېسه', 'KBL-9999-BB'),
      province: 'کابل',
      district: 'پغمان',
      schoolName: 'رحمان بابا لېسه',
      institutionType: 'School',
      levelType: 'HighSchool',
      uniqueCode: 'KBL-9999-BB',
      adminUsername: 'admin',
      adminPassword: 'pass',
      planName: 'Annual',
      expiresAt: '1406-01-01',
      status: 'Active',
    },
    '1405-01-10',
    'offline-token',
  );

  // Legacy DB belonging to School A must NOT match newly activated School B
  assert.equal(
    doesDatabaseMatchCertificate(
      {
        schools: [{ Name: 'خوشحال خان لېسه', Province: 'کابل', District: 'کابل مرکز', Code: 'KBL-8821-XP' }],
        users: [{ LicenseId: 'other-id' }],
      },
      certB,
    ),
    false,
  );

  // Matching School B DB (even after renewal with a new uniqueCode) MUST stay matched
  assert.equal(
    doesDatabaseMatchCertificate(
      {
        schools: [{ Name: 'رحمان بابا لېسه', Province: 'کابل', District: 'پغمان', Code: 'OLD-CODE-1' }],
        users: [{ LicenseId: 'old-license-id' }],
      },
      certB,
    ),
    true,
  );

  // Empty DB is always compatible
  assert.equal(doesDatabaseMatchCertificate({ schools: [], users: [] }, certB), true);
});



