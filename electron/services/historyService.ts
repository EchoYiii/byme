import { promises as fs } from 'fs';
import { randomUUID } from 'crypto';
import * as path from 'path';

export type HistorySource = 'renderer' | 'main' | 'backend';
export type EditAction = 'create' | 'update' | 'delete';

export interface EditHistoryInput {
  entityType: string;
  entityId: string;
  action: EditAction;
  before?: unknown;
  after?: unknown;
  source?: HistorySource;
  metadata?: Record<string, unknown>;
}

export interface EditHistoryRecord extends EditHistoryInput {
  id: string;
  timestamp: number;
  source: HistorySource;
}

export interface EditHistoryQuery {
  entityType?: string;
  entityId?: string;
  startAt?: number;
  endAt?: number;
  limit?: number;
}

export interface OperationRecordInput {
  action: string;
  scope: string;
  targetType?: string;
  targetId?: string;
  source?: HistorySource;
  details?: Record<string, unknown>;
}

export interface OperationRecord extends OperationRecordInput {
  id: string;
  timestamp: number;
  source: HistorySource;
}

export interface OperationHistoryQuery {
  action?: string;
  scope?: string;
  targetType?: string;
  targetId?: string;
  startAt?: number;
  endAt?: number;
  limit?: number;
}

const EDIT_HISTORY_FILE = 'edit-history.jsonl';
const OPERATION_HISTORY_FILE = 'operation-history.jsonl';

function normalizeLimit(limit?: number) {
  if (!Number.isFinite(limit)) {
    return 100;
  }

  return Math.max(1, Math.min(Math.floor(limit as number), 5000));
}

async function readJsonLines<T>(filePath: string): Promise<T[]> {
  try {
    const raw = await fs.readFile(filePath, 'utf8');
    return raw
      .split('\n')
      .map((line) => line.trim())
      .filter(Boolean)
      .reduce<T[]>((records, line) => {
        try {
          records.push(JSON.parse(line) as T);
        } catch {
          // Skip a partially written or corrupted line instead of dropping the whole file.
        }
        return records;
      }, []);
  } catch (error) {
    const nodeError = error as NodeJS.ErrnoException;
    if (nodeError.code === 'ENOENT') {
      return [];
    }
    throw error;
  }
}

export class HistoryService {
  private readonly storageDir: string;
  private readonly editHistoryPath: string;
  private readonly operationHistoryPath: string;

  constructor(storageDir: string) {
    this.storageDir = storageDir;
    this.editHistoryPath = path.join(storageDir, EDIT_HISTORY_FILE);
    this.operationHistoryPath = path.join(storageDir, OPERATION_HISTORY_FILE);
  }

  async initialize() {
    await fs.mkdir(this.storageDir, { recursive: true });
  }

  getStorageDir() {
    return this.storageDir;
  }

  async recordEdit(input: EditHistoryInput): Promise<EditHistoryRecord> {
    const record: EditHistoryRecord = {
      id: randomUUID(),
      timestamp: Date.now(),
      source: input.source ?? 'renderer',
      ...input,
    };

    await this.appendRecord(this.editHistoryPath, record);
    return record;
  }

  async recordOperation(input: OperationRecordInput): Promise<OperationRecord> {
    const record: OperationRecord = {
      id: randomUUID(),
      timestamp: Date.now(),
      source: input.source ?? 'renderer',
      ...input,
    };

    await this.appendRecord(this.operationHistoryPath, record);
    return record;
  }

  async listEditHistory(query: EditHistoryQuery = {}): Promise<EditHistoryRecord[]> {
    const limit = normalizeLimit(query.limit);
    const records = await readJsonLines<EditHistoryRecord>(this.editHistoryPath);
    return records
      .filter((record) => {
        if (query.entityType && record.entityType !== query.entityType) {
          return false;
        }

        if (query.entityId && record.entityId !== query.entityId) {
          return false;
        }

        if (Number.isFinite(query.startAt) && record.timestamp < Number(query.startAt)) {
          return false;
        }

        if (Number.isFinite(query.endAt) && record.timestamp >= Number(query.endAt)) {
          return false;
        }

        return true;
      })
      .slice(-limit)
      .reverse();
  }

  async listOperationHistory(query: OperationHistoryQuery = {}): Promise<OperationRecord[]> {
    const limit = normalizeLimit(query.limit);
    const records = await readJsonLines<OperationRecord>(this.operationHistoryPath);
    return records
      .filter((record) => {
        if (query.action && record.action !== query.action) {
          return false;
        }

        if (query.scope && record.scope !== query.scope) {
          return false;
        }

        if (query.targetType && record.targetType !== query.targetType) {
          return false;
        }

        if (query.targetId && record.targetId !== query.targetId) {
          return false;
        }

        if (Number.isFinite(query.startAt) && record.timestamp < Number(query.startAt)) {
          return false;
        }

        if (Number.isFinite(query.endAt) && record.timestamp >= Number(query.endAt)) {
          return false;
        }

        return true;
      })
      .slice(-limit)
      .reverse();
  }

  private async appendRecord(filePath: string, record: EditHistoryRecord | OperationRecord) {
    await this.initialize();
    await fs.appendFile(filePath, `${JSON.stringify(record)}\n`, 'utf8');
  }
}
