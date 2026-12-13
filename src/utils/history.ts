import type { EditHistoryInput, EditHistoryRecord, OperationRecord, OperationRecordInput } from '../types';

function warnHistoryFailure(action: string, error: unknown) {
  console.warn(`[history] Failed to ${action}.`, error);
}

export async function recordEditHistory(input: EditHistoryInput): Promise<EditHistoryRecord | null> {
  if (!window.electronAPI) {
    return null;
  }

  try {
    return await window.electronAPI.recordEditHistory(input);
  } catch (error) {
    warnHistoryFailure('record edit history', error);
    return null;
  }
}

export async function recordOperationHistory(input: OperationRecordInput): Promise<OperationRecord | null> {
  if (!window.electronAPI) {
    return null;
  }

  try {
    return await window.electronAPI.recordOperationHistory(input);
  } catch (error) {
    warnHistoryFailure('record operation history', error);
    return null;
  }
}
