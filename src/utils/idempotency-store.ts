/**
 * File-backed idempotency store.
 * TypeScript port of regency-po-service/src/services/idempotencyStore.js
 *
 * Persists results to a JSONL file and keeps an in-memory Map for fast lookups.
 * Returns cached result only when a previous attempt SUCCEEDED — allows retries
 * on failures.
 */
import { appendFileSync, existsSync, mkdirSync, readFileSync } from 'fs';
import { join } from 'path';
import { logger } from './logger';

export interface IdempotencyRecord {
  idempotencyKey: string;
  success: boolean;
  leadId: string | null;
  processedAt: string;
  error: string | null;
}

const LEDGER_PATH = join(process.cwd(), 'data', 'processed-referrals.jsonl');

// In-memory index keyed by idempotencyKey
const cache = new Map<string, IdempotencyRecord>();
let loaded = false;

function ensureLoaded(): void {
  if (loaded) return;
  loaded = true;

  const dir = join(process.cwd(), 'data');
  if (!existsSync(dir)) mkdirSync(dir, { recursive: true });

  if (!existsSync(LEDGER_PATH)) return;

  const lines = readFileSync(LEDGER_PATH, 'utf-8')
    .split('\n')
    .filter(Boolean);

  for (const line of lines) {
    try {
      const record = JSON.parse(line) as IdempotencyRecord;
      // Only cache successful records — failed ones allow retry
      if (record.success) {
        cache.set(record.idempotencyKey, record);
      }
    } catch {
      logger.warn('Skipping malformed idempotency ledger line', { line: line.slice(0, 100) });
    }
  }

  logger.info(`Loaded ${cache.size} idempotency records from ledger`);
}

export function checkIdempotency(key: string): IdempotencyRecord | null {
  ensureLoaded();
  return cache.get(key) ?? null;
}

export function recordResult(record: IdempotencyRecord): void {
  ensureLoaded();

  // Always append to file (audit trail for both success + failure)
  appendFileSync(LEDGER_PATH, JSON.stringify(record) + '\n', 'utf-8');

  // Only cache successes (allow retries on failure)
  if (record.success) {
    cache.set(record.idempotencyKey, record);
  }
}
