import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {
  computeQuotaSnapshot,
  computeTotalMarks,
  createEmptyRawQuotaRecord,
  formatResetCountdown,
  LESSON_PLAN_DAILY_LIMIT,
  QUESTION_GEN_DAILY_LIMIT,
  QUOTA_WINDOW_MS,
  refundQuotaBucket,
  tryConsumeQuotaBucket,
  validateLessonPlanInput,
  validateQuestionGenInput,
} from './lessonAssistant';
import { verifyFirebaseIdToken } from '../../server/firebaseAuthVerify';
import { ServerQuotaStore } from '../../server/quotaStore';
import { Packer } from 'docx';
import {
  buildLessonPlanDocx,
  buildQuestionSetDocx,
  sanitizeWordFilename,
} from '../utils/lessonWordExport';

test('enforces 6 lesson plans and 5 question sets per rolling 23-hour window independently', () => {
  const start = Date.UTC(2026, 11, 28, 8, 0, 0);
  let lpBucket = { used: 0, windowStartedAtMs: null as number | null };
  let qsBucket = { used: 0, windowStartedAtMs: null as number | null };

  for (let i = 0; i < LESSON_PLAN_DAILY_LIMIT; i++) {
    const r = tryConsumeQuotaBucket(lpBucket, LESSON_PLAN_DAILY_LIMIT, start + i * 1000);
    assert.equal(r.allowed, true);
    lpBucket = r.next;
  }
  // 7th lesson plan blocked before 23h elapses
  const lpBlocked = tryConsumeQuotaBucket(
    lpBucket,
    LESSON_PLAN_DAILY_LIMIT,
    start + QUOTA_WINDOW_MS - 1000,
  );
  assert.equal(lpBlocked.allowed, false);
  assert.equal(lpBlocked.snapshot.remaining, 0);

  // Question bucket remains unaffected (still 5 remaining)
  for (let i = 0; i < QUESTION_GEN_DAILY_LIMIT; i++) {
    const r = tryConsumeQuotaBucket(qsBucket, QUESTION_GEN_DAILY_LIMIT, start + 3600_000 + i * 1000);
    assert.equal(r.allowed, true);
    qsBucket = r.next;
  }
  const qsBlocked = tryConsumeQuotaBucket(
    qsBucket,
    QUESTION_GEN_DAILY_LIMIT,
    start + 3600_000 + QUOTA_WINDOW_MS - 500,
  );
  assert.equal(qsBlocked.allowed, false);
  assert.equal(qsBlocked.snapshot.remaining, 0);

  // At exact 23h after first lesson plan, lesson plan bucket resets while question bucket is still blocked
  const afterLpReset = computeQuotaSnapshot(
    {
      ...createEmptyRawQuotaRecord('teacher_uid_1'),
      lessonPlans: lpBucket,
      questions: qsBucket,
    },
    'teacher_uid_1',
    start + QUOTA_WINDOW_MS,
  );
  assert.equal(afterLpReset.lessonPlans.remaining, 6);
  assert.equal(afterLpReset.lessonPlans.used, 0);
  assert.equal(afterLpReset.questions.remaining, 0);

  // Refund restores one slot cleanly when upstream AI call fails
  const refunded = refundQuotaBucket(lpBucket, start, LESSON_PLAN_DAILY_LIMIT, start + 2000);
  assert.equal(refunded.used, 5);
});

test('formatResetCountdown renders readable Pashto, Dari, and English strings', () => {
  assert.equal(formatResetCountdown(0, 'ps'), 'چمتو دی');
  assert.equal(formatResetCountdown((2 * 60 + 15) * 60_000, 'ps'), '2 ساعته او 15 دقیقې');
  assert.equal(formatResetCountdown((2 * 60 + 15) * 60_000, 'fa'), '2 ساعت و 15 دقیقه');
  assert.equal(formatResetCountdown((2 * 60 + 15) * 60_000, 'en'), '2h 15m');
});

test('validateLessonPlanInput and validateQuestionGenInput reject malformed inputs', () => {
  assert.equal(validateLessonPlanInput({ className: '', subjectName: 'Math', topic: 'Algebra', periodCount: 1, periodDurationMinutes: 45 }).ok, false);
  assert.equal(validateLessonPlanInput({ className: '7', subjectName: 'Math', topic: 'Algebra', periodCount: 9, periodDurationMinutes: 45 }).ok, false);
  assert.equal(validateLessonPlanInput({ className: '7', subjectName: 'Math', topic: 'Algebra', periodCount: 2, periodDurationMinutes: 45 }).ok, true);

  assert.equal(validateQuestionGenInput({ className: '7', subjectName: 'Math', chapter: '1', topic: 'Sets', questionCount: 0, questionTypes: ['mcq'], teachingDate: '' }).ok, false);
  assert.equal(validateQuestionGenInput({ className: '7', subjectName: 'Math', chapter: '1', topic: 'Sets', questionCount: 5, questionTypes: [], teachingDate: '' }).ok, false);
  const validQs = validateQuestionGenInput({ className: '7', subjectName: 'Math', chapter: '1', topic: 'Sets', questionCount: 10, questionTypes: ['mcq', 'applied'], teachingDate: '1405-01-10' });
  assert.equal(validQs.ok, true);
  assert.equal(computeTotalMarks([{ marks: 2 }, { marks: 1.5 }, { marks: 3 }]), 6.5);
});

test('ServerQuotaStore persists quotas per UID and refunds failed generations atomically', async () => {
  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'maktab-ai-quota-'));
  const storePath = path.join(tmpDir, 'quotas.json');
  const store = new ServerQuotaStore(storePath);
  const baseMs = Date.UTC(2026, 11, 28, 10, 0, 0);

  try {
    const first = await store.reserve('uidA', 'questions', baseMs);
    assert.equal(first.allowed, true);
    assert.equal(first.quota.questions.remaining, 4);

    // Different UID keeps its own independent quota
    const otherUser = await store.getSnapshot('uidB', baseMs);
    assert.equal(otherUser.questions.remaining, 5);

    // Refund brings uidA back to 5
    const afterRefund = await store.refund('uidA', 'questions', first.reservedWindowStartedAtMs, baseMs + 500);
    assert.equal(afterRefund.questions.remaining, 5);
    assert.equal(afterRefund.questions.used, 0);

    // Re-instantiating the store simulates server restart — data persists
    for (let i = 0; i < 5; i++) {
      const r = await store.reserve('uidA', 'questions', baseMs + 1000 + i);
      assert.equal(r.allowed, true);
    }
    const restarted = new ServerQuotaStore(storePath);
    const blocked = await restarted.reserve('uidA', 'questions', baseMs + 5000);
    assert.equal(blocked.allowed, false);
    assert.equal(blocked.quota.questions.remaining, 0);
  } finally {
    await fs.rm(tmpDir, { recursive: true, force: true });
  }
});

test('verifyFirebaseIdToken accepts valid RS256 token and rejects tampered or wrong-audience tokens', async () => {
  const { publicKey, privateKey } = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });
  const publicPem = publicKey.export({ type: 'spki', format: 'pem' }).toString();
  const projectId = 'decoded-reality-jn2tx';
  const nowSec = Math.floor(Date.now() / 1000);

  const signJwt = (header: Record<string, unknown>, payload: Record<string, unknown>) => {
    const h = Buffer.from(JSON.stringify(header)).toString('base64url');
    const p = Buffer.from(JSON.stringify(payload)).toString('base64url');
    const signer = crypto.createSign('RSA-SHA256');
    signer.update(`${h}.${p}`);
    signer.end();
    const sig = signer.sign(privateKey).toString('base64url');
    return `${h}.${p}.${sig}`;
  };

  const goodToken = signJwt(
    { alg: 'RS256', kid: 'test-kid' },
    {
      aud: projectId,
      iss: `https://securetoken.google.com/${projectId}`,
      sub: 'teacher_12345',
      email: 'teacher@example.com',
      email_verified: true,
      iat: nowSec - 10,
      auth_time: nowSec - 10,
      exp: nowSec + 3600,
    },
  );

  const verified = await verifyFirebaseIdToken(goodToken, {
    projectId,
    nowSeconds: nowSec,
    certsOverride: { 'test-kid': publicPem },
  });
  assert.equal(verified.uid, 'teacher_12345');
  assert.equal(verified.email, 'teacher@example.com');

  const badAud = signJwt(
    { alg: 'RS256', kid: 'test-kid' },
    {
      aud: 'other-project',
      iss: `https://securetoken.google.com/${projectId}`,
      sub: 'teacher_12345',
      iat: nowSec - 10,
      auth_time: nowSec - 10,
      exp: nowSec + 3600,
    },
  );
  await assert.rejects(
    verifyFirebaseIdToken(badAud, {
      projectId,
      nowSeconds: nowSec,
      certsOverride: { 'test-kid': publicPem },
    }),
    /INVALID_TOKEN_AUD/,
  );

  const tampered = `${goodToken.slice(0, -4)}AAAA`;
  await assert.rejects(
    verifyFirebaseIdToken(tampered, {
      projectId,
      nowSeconds: nowSec,
      certsOverride: { 'test-kid': publicPem },
    }),
    /INVALID_TOKEN_SIGNATURE/,
  );
});

test('sanitizeWordFilename cleans invalid path characters and preserves Pashto Unicode', () => {
  assert.equal(sanitizeWordFilename('د مثلث: ډولونه / ۱', 'lesson-plan'), 'د-مثلث-ډولونه-۱.docx');
  assert.equal(sanitizeWordFilename('', 'fallback-name'), 'fallback-name.docx');
  assert.equal(sanitizeWordFilename('exam.docx', 'fallback'), 'exam.docx');
});

test('buildLessonPlanDocx and buildQuestionSetDocx generate valid OOXML .docx buffers', async () => {
  const planDoc = buildLessonPlanDocx(
    {
      id: 'lp_1',
      ownerUid: 'uid1',
      schoolId: 'sch1',
      schoolName: 'مکتب پلس عالي لیسه',
      teacherName: 'احمد',
      className: 'اوم ټولګی',
      subjectName: 'ریاضي',
      topic: 'د مثلث ډولونه',
      teachingDate: '1405-01-15',
      periodCount: 1,
      periodDurationMinutes: 45,
      objectives: '',
      teachingMethod: 'فعال',
      title: 'د مثلث ډولونه',
      summary: 'د زاویو او ضلعو له مخې د مثلث پېژندنه.',
      teachingAids: ['تخته', 'مارکر', 'خط‌کش'],
      periods: [
        {
          periodNumber: 1,
          durationMinutes: 45,
          title: 'د مثلث ډولونه',
          objectives: ['زده‌کوونکي به د مثلث ۳ ډولونه وپېژني.'],
          previousLessonReview: 'د زاویو تعریف',
          newLessonPresentation: 'مثلث درې ضلعې لري.',
          teacherActivities: ['د بېلګو ښودل'],
          studentActivities: ['په کتابچه کې رسمول'],
          assessment: 'شفاهي پوښتنې',
          homework: 'درې مثلثه رسم کړئ.',
          notes: '',
        },
      ],
      archived: false,
      createdAt: '2026-12-29T00:00:00Z',
      updatedAt: '2026-12-29T00:00:00Z',
    },
    { schoolNameFallback: 'مکتب', academicYearLabel: '۱۴۰۵', lang: 'ps' },
  );
  const planBuf = await Packer.toBuffer(planDoc);
  assert.ok(planBuf.length > 1500);
  // Valid OOXML ZIP header ("PK\x03\x04")
  assert.equal(planBuf[0], 0x50);
  assert.equal(planBuf[1], 0x4b);
  assert.equal(planBuf[2], 0x03);
  assert.equal(planBuf[3], 0x04);

  const qsDoc = buildQuestionSetDocx(
    {
      id: 'qs_1',
      ownerUid: 'uid1',
      schoolId: 'sch1',
      schoolName: 'مکتب پلس عالي لیسه',
      teacherName: 'احمد',
      className: 'اتم ټولګی',
      subjectName: 'ساینس',
      chapter: 'دوهم فصل',
      topic: 'د اوبو دوران',
      teachingDate: '1405-01-15',
      questionTypes: ['mcq', 'true_false', 'short_answer'],
      title: 'د اوبو دوران پوښتنې',
      instructions: 'په پاک خط ځوابونه ورکړئ.',
      totalMarks: 5,
      questions: [
        {
          number: 1,
          type: 'mcq',
          prompt: 'تبخیر څه ته وايي؟',
          options: ['د اوبو بخار کېدل', 'د اوبو کنګل کېدل', 'اورښت', 'ذوب'],
          correctAnswer: 'د اوبو بخار کېدل',
          marks: 2,
          explanation: 'په تودوخه اوبه بخار کېږي.',
        },
        {
          number: 2,
          type: 'true_false',
          prompt: 'باران د اوبو د دوران برخه ده.',
          options: [],
          correctAnswer: 'سم',
          marks: 1,
          explanation: '',
        },
        {
          number: 3,
          type: 'short_answer',
          prompt: 'تکثیف په لنډ ډول تعریف کړئ.',
          options: [],
          correctAnswer: 'د بخار بدلېدل په اوبو.',
          marks: 2,
          explanation: '',
        },
      ],
      archived: false,
      createdAt: '2026-12-29T00:00:00Z',
      updatedAt: '2026-12-29T00:00:00Z',
    },
    'both',
    { schoolNameFallback: 'مکتب', academicYearLabel: '۱۴۰۵', lang: 'ps' },
  );
  const qsBuf = await Packer.toBuffer(qsDoc);
  assert.ok(qsBuf.length > 2000);
  assert.equal(qsBuf[0], 0x50);
  assert.equal(qsBuf[1], 0x4b);
});
