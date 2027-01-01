import fs from 'node:fs/promises';
import path from 'node:path';
import {
  computeQuotaSnapshot,
  createEmptyRawQuotaRecord,
  LESSON_PLAN_DAILY_LIMIT,
  QUESTION_GEN_DAILY_LIMIT,
  refundQuotaBucket,
  tryConsumeQuotaBucket,
  type RawTeacherQuotaRecord,
} from '../src/logic/lessonAssistant.ts';
import type { AiQuotaSnapshot } from '../src/types/schema';

export type QuotaBucketKey = 'lessonPlans' | 'questions';

const DEFAULT_STORE_PATH = path.resolve(process.cwd(), '.data', 'ai-usage-quotas.json');

interface StoreFileShape {
  version: number;
  teachers: Record<string, RawTeacherQuotaRecord>;
}

/**
 * Atomic server-side quota ledger keyed strictly by verified Firebase Auth UID.
 * Persists across browser clears, local account switches, and server restarts.
 */
export class ServerQuotaStore {
  private readonly filePath: string;
  private mutex: Promise<void> = Promise.resolve();

  constructor(filePath: string = DEFAULT_STORE_PATH) {
    this.filePath = filePath;
  }

  private async runExclusive<T>(fn: () => Promise<T>): Promise<T> {
    let release!: () => void;
    const prev = this.mutex;
    this.mutex = new Promise<void>((resolve) => {
      release = resolve;
    });
    await prev;
    try {
      return await fn();
    } finally {
      release();
    }
  }

  private async readAll(): Promise<StoreFileShape> {
    try {
      const content = await fs.readFile(this.filePath, 'utf8');
      const parsed = JSON.parse(content) as Partial<StoreFileShape>;
      if (parsed && typeof parsed.teachers === 'object' && parsed.teachers !== null) {
        return { version: 1, teachers: parsed.teachers };
      }
      return { version: 1, teachers: {} };
    } catch (err) {
      const code = (err as { code?: string })?.code;
      if (code === 'ENOENT') {
        return { version: 1, teachers: {} };
      }
      throw err;
    }
  }

  private async writeAll(data: StoreFileShape): Promise<void> {
    const dir = path.dirname(this.filePath);
    await fs.mkdir(dir, { recursive: true });
    const tmpPath = `${this.filePath}.${process.pid}.${Date.now()}.tmp`;
    await fs.writeFile(tmpPath, JSON.stringify(data, null, 2), 'utf8');
    await fs.rename(tmpPath, this.filePath);
  }

  private getLimit(bucket: QuotaBucketKey): number {
    return bucket === 'lessonPlans' ? LESSON_PLAN_DAILY_LIMIT : QUESTION_GEN_DAILY_LIMIT;
  }

  async getSnapshot(uid: string, nowMs = Date.now()): Promise<AiQuotaSnapshot> {
    return this.runExclusive(async () => {
      const store = await this.readAll();
      return computeQuotaSnapshot(store.teachers[uid], uid, nowMs);
    });
  }

  async reserve(
    uid: string,
    bucket: QuotaBucketKey,
    nowMs = Date.now(),
  ): Promise<{
    allowed: boolean;
    quota: AiQuotaSnapshot;
    reservedWindowStartedAtMs: number | null;
  }> {
    return this.runExclusive(async () => {
      const store = await this.readAll();
      const record = store.teachers[uid] || createEmptyRawQuotaRecord(uid, new Date(nowMs).toISOString());
      const limit = this.getLimit(bucket);
      const res = tryConsumeQuotaBucket(record[bucket], limit, nowMs);
      if (!res.allowed) {
        // Persist reset cleanup if needed
        store.teachers[uid] = {
          ...record,
          [bucket]: res.next,
          updatedAt: new Date(nowMs).toISOString(),
        };
        await this.writeAll(store);
        return {
          allowed: false,
          quota: computeQuotaSnapshot(store.teachers[uid], uid, nowMs),
          reservedWindowStartedAtMs: null,
        };
      }
      const nextRecord: RawTeacherQuotaRecord = {
        ...record,
        [bucket]: res.next,
        updatedAt: new Date(nowMs).toISOString(),
      };
      store.teachers[uid] = nextRecord;
      await this.writeAll(store);
      return {
        allowed: true,
        quota: computeQuotaSnapshot(nextRecord, uid, nowMs),
        reservedWindowStartedAtMs: res.next.windowStartedAtMs,
      };
    });
  }

  async refund(
    uid: string,
    bucket: QuotaBucketKey,
    reservedWindowStartedAtMs: number | null,
    nowMs = Date.now(),
  ): Promise<AiQuotaSnapshot> {
    return this.runExclusive(async () => {
      const store = await this.readAll();
      const record = store.teachers[uid] || createEmptyRawQuotaRecord(uid, new Date(nowMs).toISOString());
      const limit = this.getLimit(bucket);
      const refundedBucket = refundQuotaBucket(record[bucket], reservedWindowStartedAtMs, limit, nowMs);
      const nextRecord: RawTeacherQuotaRecord = {
        ...record,
        [bucket]: refundedBucket,
        updatedAt: new Date(nowMs).toISOString(),
      };
      store.teachers[uid] = nextRecord;
      await this.writeAll(store);
      return computeQuotaSnapshot(nextRecord, uid, nowMs);
    });
  }
}
