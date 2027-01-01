import { GoogleGenAI } from '@google/genai';
import {
  clampText,
  computeTotalMarks,
  sanitizeGeneratedQuestions,
  sanitizeLessonPeriods,
} from '../src/logic/lessonAssistant.ts';
import type {
  LessonPlanInput,
  LessonPlanRecord,
  QuestionGenInput,
  QuestionType,
} from '../src/types/schema';

const GEMINI_MODEL = 'gemini-3.5-flash-lite';
const GEMINI_REQUEST_TIMEOUT_MS = 45_000;

function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    throw new Error('MISSING_API_KEY');
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}

function classifyGeminiError(err: unknown): Error {
  const msg = err instanceof Error ? err.message : String(err);
  if (msg === 'MISSING_API_KEY') return new Error('MISSING_API_KEY');
  if (/API_KEY_INVALID|PERMISSION_DENIED|\b403\b/i.test(msg)) {
    return new Error('API_KEY_INVALID');
  }
  if (/RESOURCE_EXHAUSTED|\b429\b/i.test(msg)) {
    return new Error('RATE_LIMITED');
  }
  if (/timeout|REQUEST_TIMEOUT|ECONNRESET|ENOTFOUND|fetch failed/i.test(msg)) {
    return new Error('NETWORK_ERROR');
  }
  return new Error('UPSTREAM_ERROR');
}

async function withTimeout<T>(promise: Promise<T>, timeoutMs: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      promise,
      new Promise<never>((_resolve, reject) => {
        timer = setTimeout(() => reject(new Error('REQUEST_TIMEOUT')), timeoutMs);
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

async function callGeminiJson(params: {
  systemInstruction: string;
  prompt: string;
  schema: Record<string, unknown>;
}): Promise<Record<string, unknown>> {
  const ai = getGeminiClient();
  let lastErr: unknown;

  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const interaction = await withTimeout(
        ai.interactions.create({
          model: GEMINI_MODEL,
          input: params.prompt,
          system_instruction: params.systemInstruction,
          generation_config: { thinking_level: 'minimal' },
          store: false,
          response_format: {
            type: 'text',
            mime_type: 'application/json',
            schema: params.schema,
          },
        }),
        GEMINI_REQUEST_TIMEOUT_MS,
      );
      const text = interaction.output_text?.trim() || '';
      if (!text) {
        throw new Error('INVALID_OUTPUT');
      }
      const parsed = JSON.parse(text) as Record<string, unknown>;
      if (!parsed || typeof parsed !== 'object') {
        throw new Error('INVALID_OUTPUT');
      }
      return parsed;
    } catch (err) {
      lastErr = err;
      const errMsg = err instanceof Error ? err.message : String(err);
      if (attempt === 0 && /\b503\b|\b500\b|UNAVAILABLE/i.test(errMsg)) {
        await new Promise((r) => setTimeout(r, 600));
        continue;
      }
      if (errMsg === 'INVALID_OUTPUT') throw err;
      throw classifyGeminiError(err);
    }
  }
  throw classifyGeminiError(lastErr);
}

const QUESTION_TYPE_DESC: Record<QuestionType, string> = {
  mcq: 'څو انتخابي (MCQ) د 4 واضحو انتخابونو سره',
  true_false: 'سم او ناسم (True/False)',
  descriptive: 'تشریحي پوښتنه',
  short_answer: 'لنډ ځواب پوښتنه',
  fill_blank: 'تش ځای ډکول (____ وکاروئ)',
  applied: 'تطبیقي / عملي پوښتنه',
};

export interface GeneratedLessonPlanPayload {
  title: string;
  summary: string;
  teachingAids: string[];
  periods: LessonPlanRecord['periods'];
}

export async function generateLessonPlanWithGemini(
  input: Required<LessonPlanInput>,
): Promise<GeneratedLessonPlanPayload> {
  const systemInstruction =
    'تاسو د افغانستان د ښوونځیو او مدرسو لپاره یو مسلکي ښوونیز متخصص یاست. ' +
    'درسي پلان په معیاري، روښانه، عملي او لنډ پښتو ژبه ولیکئ؛ بې‌ځایه اوږده تشریح مه ورکوئ.';

  const prompt = [
    'د لاندې معلوماتو له مخې یو منظم ورځنی درسي پلان په پښتو جوړ کړئ:',
    `- ټولګی: ${input.className}`,
    `- مضمون: ${input.subjectName}`,
    `- موضوع: ${input.topic}`,
    input.teachingDate ? `- نېټه: ${input.teachingDate}` : '',
    `- ساعتونه: ${input.periodCount} (په periods کې دقیقاً ${input.periodCount} جلا ساعتونه)`,
    `- د هر ساعت موده: ${input.periodDurationMinutes} دقیقې`,
    input.objectives ? `- موخې: ${input.objectives}` : '',
    input.teachingMethod ? `- طریقه: ${input.teachingMethod}` : '',
    'هر ساعت دې ۲–۳ لنډې موخې، لنډ تکرار، روښانه نوی درس، ۲–۳ د ښوونکي/زده‌کوونکو فعالیتونه، لنډه ارزونه او کورنۍ دنده ولري.',
  ]
    .filter(Boolean)
    .join('\n');

  const schema = {
    type: 'object',
    properties: {
      title: { type: 'string', description: 'د ورځني درسي پلان سرلیک په پښتو' },
      summary: { type: 'string', description: 'د درس لنډه علمي پېژندنه په پښتو' },
      teachingAids: {
        type: 'array',
        items: { type: 'string' },
        description: 'تدریسي وسایل او مواد',
      },
      periods: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            periodNumber: { type: 'integer' },
            durationMinutes: { type: 'integer' },
            title: { type: 'string' },
            objectives: { type: 'array', items: { type: 'string' } },
            previousLessonReview: { type: 'string' },
            newLessonPresentation: { type: 'string' },
            teacherActivities: { type: 'array', items: { type: 'string' } },
            studentActivities: { type: 'array', items: { type: 'string' } },
            assessment: { type: 'string' },
            homework: { type: 'string' },
            notes: { type: 'string' },
          },
          required: [
            'periodNumber',
            'durationMinutes',
            'title',
            'objectives',
            'previousLessonReview',
            'newLessonPresentation',
            'teacherActivities',
            'studentActivities',
            'assessment',
            'homework',
          ],
        },
      },
    },
    required: ['title', 'summary', 'teachingAids', 'periods'],
  };

  const parsed = await callGeminiJson({ systemInstruction, prompt, schema });
  const teachingAids = Array.isArray(parsed.teachingAids)
    ? parsed.teachingAids.map((x) => clampText(x, 200)).filter(Boolean).slice(0, 20)
    : [];
  const periods = sanitizeLessonPeriods(
    parsed.periods,
    input.periodCount,
    input.periodDurationMinutes,
  );
  if (periods.length === 0) {
    throw new Error('INVALID_OUTPUT');
  }

  return {
    title: clampText(parsed.title, 260) || `${input.subjectName} — ${input.topic}`,
    summary: clampText(parsed.summary, 2000),
    teachingAids,
    periods,
  };
}

export interface GeneratedQuestionSetPayload {
  title: string;
  instructions: string;
  totalMarks: number;
  questions: ReturnType<typeof sanitizeGeneratedQuestions>;
}

export async function generateQuestionsWithGemini(
  input: Required<QuestionGenInput>,
): Promise<GeneratedQuestionSetPayload> {
  const systemInstruction =
    'تاسو د معیاري ازموینو متخصص یاست. ټولې پوښتنې، انتخابونه او ځوابونه په لنډ، دقیق او علمي پښتو ژبه ولیکئ. ' +
    'د MCQ لپاره دقیقاً 4 انتخابونه، د سم/ناسم لپاره سم ځواب یوازې «سم» یا «ناسم»، او د تش ځای لپاره «____» وکاروئ.';

  const typesText = input.questionTypes.map((t) => `${t}: ${QUESTION_TYPE_DESC[t]}`).join(' | ');
  const prompt = [
    'د لاندې معلوماتو له مخې معیاري پوښتنې په پښتو جوړې کړئ:',
    `- ټولګی: ${input.className}`,
    `- مضمون: ${input.subjectName}`,
    input.chapter ? `- فصل: ${input.chapter}` : '',
    `- موضوع: ${input.topic}`,
    `- دقیق شمېر: ${input.questionCount}`,
    `- ډولونه: ${typesText}`,
    'پوښتنې دې متوازنې ووېشل شي. د هرې پوښتنې سم ځواب، نمرې او ډېر لنډ وضاحت ولیکئ.',
  ]
    .filter(Boolean)
    .join('\n');

  const schema = {
    type: 'object',
    properties: {
      title: { type: 'string' },
      instructions: { type: 'string' },
      questions: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            number: { type: 'integer' },
            type: {
              type: 'string',
              enum: ['mcq', 'true_false', 'descriptive', 'short_answer', 'fill_blank', 'applied'],
            },
            prompt: { type: 'string' },
            options: { type: 'array', items: { type: 'string' } },
            correctAnswer: { type: 'string' },
            marks: { type: 'number' },
            explanation: { type: 'string' },
          },
          required: ['number', 'type', 'prompt', 'options', 'correctAnswer', 'marks'],
        },
      },
    },
    required: ['title', 'instructions', 'questions'],
  };

  const parsed = await callGeminiJson({ systemInstruction, prompt, schema });
  const questions = sanitizeGeneratedQuestions(parsed.questions, input.questionTypes);
  if (questions.length === 0) {
    throw new Error('INVALID_OUTPUT');
  }

  return {
    title: clampText(parsed.title, 260) || `د ${input.subjectName} پوښتنې — ${input.topic}`,
    instructions:
      clampText(parsed.instructions, 2000) ||
      'مهرباني وکړئ ټولې پوښتنې په غور ولولئ او په پاک خط ځوابونه ورکړئ.',
    totalMarks: computeTotalMarks(questions),
    questions,
  };
}
