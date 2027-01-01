import 'dotenv/config';
import express, { type Request, type Response, type NextFunction } from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { verifyFirebaseIdToken, type VerifiedFirebaseUser } from './server/firebaseAuthVerify.ts';
import { ServerQuotaStore } from './server/quotaStore.ts';
import {
  generateLessonPlanWithGemini,
  generateQuestionsWithGemini,
} from './server/geminiAssistant.ts';
import {
  validateLessonPlanInput,
  validateQuestionGenInput,
} from './src/logic/lessonAssistant.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const firebaseConfigRaw = fs.readFileSync(
  path.resolve(__dirname, 'firebase-applet-config.json'),
  'utf8',
);
const firebaseConfig = JSON.parse(firebaseConfigRaw) as { projectId?: string };
const FIREBASE_PROJECT_ID = String(firebaseConfig.projectId || '').trim();

const PORT = Number(process.env.PORT || 3000);
const isProduction = process.env.NODE_ENV === 'production';

const quotaStore = new ServerQuotaStore();

interface AuthedRequest extends Request {
  firebaseUser?: VerifiedFirebaseUser;
}

async function requireFirebaseAuth(
  req: AuthedRequest,
  res: Response,
  next: NextFunction,
): Promise<void> {
  const authHeader = req.headers.authorization || '';
  if (!authHeader.startsWith('Bearer ')) {
    res.status(401).json({
      error: 'UNAUTHENTICATED',
      message: 'د دې برخې لپاره مهرباني وکړئ لومړی خپل ګوګل حساب وصل کړئ.',
    });
    return;
  }
  const idToken = authHeader.slice('Bearer '.length).trim();
  if (!idToken) {
    res.status(401).json({
      error: 'UNAUTHENTICATED',
      message: 'د پېژندنې توکن نشته.',
    });
    return;
  }
  try {
    const verified = await verifyFirebaseIdToken(idToken, {
      projectId: FIREBASE_PROJECT_ID,
    });
    req.firebaseUser = verified;
    next();
  } catch {
    res.status(401).json({
      error: 'INVALID_AUTH_TOKEN',
      message: 'ستاسو د حساب پېژندنه تایید نشوه. مهرباني وکړئ بیا ننوځئ.',
    });
  }
}

function mapAiErrorToResponse(err: unknown): { status: number; code: string; message: string } {
  const code = err instanceof Error ? err.message : 'UPSTREAM_ERROR';
  if (code === 'MISSING_API_KEY' || code === 'API_KEY_INVALID') {
    return {
      status: 503,
      code,
      message: 'د هوښیار مرستیال خدمت دا مهال تنظیم شوی نه دی. مهرباني وکړئ له ادارې سره اړیکه ونیسئ.',
    };
  }
  if (code === 'RATE_LIMITED') {
    return {
      status: 429,
      code,
      message: 'هوښیار مرستیال لنډمهاله ډېر مصروف دی. څو شېبې وروسته بیا هڅه وکړئ.',
    };
  }
  if (code === 'NETWORK_ERROR') {
    return {
      status: 502,
      code,
      message: 'د هوښیار مرستیال سرور سره اړیکه ونه شوه. انټرنېټ وګورئ او بیا هڅه وکړئ.',
    };
  }
  return {
    status: 500,
    code: 'UPSTREAM_ERROR',
    message: 'د منځپانګې په جوړولو کې ستونزه راغله. مهرباني وکړئ بیا هڅه وکړئ.',
  };
}

async function startServer(): Promise<void> {
  const app = express();
  app.disable('x-powered-by');
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    next();
  });
  app.use(express.json({ limit: '64kb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true });
  });

  app.get('/api/ai/quota', requireFirebaseAuth, async (req: AuthedRequest, res: Response) => {
    try {
      const uid = req.firebaseUser!.uid;
      const quota = await quotaStore.getSnapshot(uid);
      res.json({ ok: true, quota });
    } catch {
      res.status(500).json({
        error: 'QUOTA_READ_ERROR',
        message: 'د استعمال ظرفیت لوستل ونه شول.',
      });
    }
  });

  app.post('/api/ai/lesson-plan', requireFirebaseAuth, async (req: AuthedRequest, res: Response) => {
    const uid = req.firebaseUser!.uid;
    const validated = validateLessonPlanInput(req.body);
    if (!validated.ok) {
      res.status(400).json({
        error: validated.errorKey,
        message: 'مهرباني وکړئ ټول اړین معلومات په سمه توګه ډک کړئ.',
      });
      return;
    }

    let reservedWindowStartedAtMs: number | null = null;
    try {
      const reservation = await quotaStore.reserve(uid, 'lessonPlans');
      if (!reservation.allowed) {
        res.status(429).json({
          error: 'QUOTA_EXCEEDED',
          quota: reservation.quota,
          message: 'ستاسو د ورځنیو درسي پلانونو محدودیت (۶ ځله په ۲۳ ساعتونو کې) پوره شوی دی.',
        });
        return;
      }
      reservedWindowStartedAtMs = reservation.reservedWindowStartedAtMs;

      const generated = await generateLessonPlanWithGemini(validated.value);
      res.json({
        ok: true,
        plan: {
          ...validated.value,
          ...generated,
        },
        quota: reservation.quota,
      });
    } catch (err) {
      let latestQuota = undefined;
      if (reservedWindowStartedAtMs !== null) {
        try {
          latestQuota = await quotaStore.refund(uid, 'lessonPlans', reservedWindowStartedAtMs);
        } catch {
          // Keep original error response even if refund logging fails
        }
      }
      const mapped = mapAiErrorToResponse(err);
      res.status(mapped.status).json({
        error: mapped.code,
        message: mapped.message,
        quota: latestQuota,
      });
    }
  });

  app.post('/api/ai/questions', requireFirebaseAuth, async (req: AuthedRequest, res: Response) => {
    const uid = req.firebaseUser!.uid;
    const validated = validateQuestionGenInput(req.body);
    if (!validated.ok) {
      res.status(400).json({
        error: validated.errorKey,
        message: 'مهرباني وکړئ د پوښتنو ټول اړین معلومات په سمه توګه ډک کړئ.',
      });
      return;
    }

    let reservedWindowStartedAtMs: number | null = null;
    try {
      const reservation = await quotaStore.reserve(uid, 'questions');
      if (!reservation.allowed) {
        res.status(429).json({
          error: 'QUOTA_EXCEEDED',
          quota: reservation.quota,
          message: 'ستاسو د پوښتنو جوړولو محدودیت (۵ ځله په ۲۳ ساعتونو کې) پوره شوی دی.',
        });
        return;
      }
      reservedWindowStartedAtMs = reservation.reservedWindowStartedAtMs;

      const generated = await generateQuestionsWithGemini(validated.value);
      res.json({
        ok: true,
        questionSet: {
          ...validated.value,
          ...generated,
        },
        quota: reservation.quota,
      });
    } catch (err) {
      let latestQuota = undefined;
      if (reservedWindowStartedAtMs !== null) {
        try {
          latestQuota = await quotaStore.refund(uid, 'questions', reservedWindowStartedAtMs);
        } catch {
          // Keep original error response even if refund fails
        }
      }
      const mapped = mapAiErrorToResponse(err);
      res.status(mapped.status).json({
        error: mapped.code,
        message: mapped.message,
        quota: latestQuota,
      });
    }
  });

  app.all('/api/*', (_req, res) => {
    res.status(404).json({ error: 'NOT_FOUND', message: 'غوښتل شوې لار ونه موندل شوه.' });
  });

  if (!isProduction) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    const status =
      typeof err === 'object' && err !== null && 'status' in err
        ? Number((err as { status?: unknown }).status)
        : 500;
    if (status === 400 || status === 413) {
      res.status(status).json({
        error: status === 413 ? 'PAYLOAD_TOO_LARGE' : 'INVALID_JSON',
        message: 'لېږل شوي معلومات ناسم یا ډېر لوی دي.',
      });
      return;
    }
    res.status(500).json({
      error: 'INTERNAL_ERROR',
      message: 'په سرور کې داخلي ستونزه راغله. مهرباني وکړئ بیا هڅه وکړئ.',
    });
  });

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`MaktabPlus server running on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
