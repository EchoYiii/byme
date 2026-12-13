import {
  app,
  BrowserWindow,
  Menu,
  Tray,
  ipcMain,
  nativeImage,
  screen,
  Notification as NativeNotification,
} from 'electron';
import log from 'electron-log';
import Store = require('electron-store');
import { existsSync, statSync } from 'fs';
import { writeFile } from 'fs/promises';
import * as path from 'path';
import { AppUsageService } from './services/appUsageService';
import {
  HistoryService,
  type EditHistoryInput,
  type EditHistoryQuery,
  type OperationHistoryQuery,
  type OperationRecordInput,
} from './services/historyService';

interface StoreShape {
  [key: string]: unknown;
}

const PET_WINDOW_SIZE = 120;
const PET_BUBBLE_WINDOW_WIDTH = 360;
const PET_BUBBLE_WINDOW_HEIGHT = 320;
const MAIN_WINDOW_WIDTH = 380;
const MAIN_WINDOW_HEIGHT = 580;
const MAIN_WINDOW_MIN_WIDTH = 320;
const MAIN_WINDOW_MIN_HEIGHT = 420;
const DESKTOP_WIDGET_DEFAULT_WIDTH = 320;
const DESKTOP_WIDGET_DEFAULT_HEIGHT = 430;
const DESKTOP_WIDGET_MIN_WIDTH = 260;
const DESKTOP_WIDGET_MIN_HEIGHT = 260;
const DEV_SERVER_URL = 'http://localhost:5173';

let store: Store<StoreShape> | null = null;
let mainWindow: BrowserWindow | null = null;
let petWindow: BrowserWindow | null = null;
const desktopWidgetWindows = new Map<DesktopWidgetType, BrowserWindow>();
let tray: Tray | null = null;
let historyService: HistoryService | null = null;
let appUsageService: AppUsageService | null = null;
let isQuitting = false;

const MODEL_API_KEY_STORE_KEY = 'secrets.modelApiKey';

function getStoredModelApiKey(): string {
  const value = store?.get(MODEL_API_KEY_STORE_KEY);
  return typeof value === 'string' ? value.trim() : '';
}

log.initialize();
log.info('ByMe Application starting...');

if (process.platform === 'win32') {
  app.setAppUserModelId('com.byme.desktop-companion');
}

interface ReminderNotificationInput {
  id?: string;
  title?: string;
  body?: string;
  type?: string;
}

interface ReminderNotificationResult {
  ok: boolean;
  supported: boolean;
  reason?: string;
}

interface WindowBoundsInput {
  x?: number;
  y?: number;
  width?: number;
  height?: number;
}

type DesktopWidgetType = 'todos' | 'notes' | 'reminders';

const DESKTOP_WIDGET_TYPES: DesktopWidgetType[] = ['todos', 'notes', 'reminders'];
const DESKTOP_WIDGET_LABELS: Record<DesktopWidgetType, string> = {
  todos: 'ToDo',
  notes: '便签',
  reminders: '提醒',
};

interface ModelProviderConfig {
  name?: string;
  wireApi?: string;
  baseUrl?: string;
  requiresOpenAiAuth?: boolean;
}

interface ModelCallSettings {
  enabled?: boolean;
  model?: string;
  modelReasoningEffort?: string;
  disableResponseStorage?: boolean;
  modelProvider?: string;
  preferredAuthMethod?: string;
  providers?: Record<string, ModelProviderConfig>;
}

interface ModelContentRequest {
  settings?: ModelCallSettings;
  instructions?: string;
  input?: string;
}

interface ModelContentResult {
  ok: boolean;
  text?: string;
  reason?: string;
}

interface ObsidianFileInput {
  folderPath?: string;
  filename?: string;
  content?: string;
}

interface ObsidianFileResult {
  ok: boolean;
  path?: string;
  reason?: string;
}

function isDevelopmentMode() {
  return process.env.NODE_ENV === 'development' || process.argv.includes('--dev');
}

function getRendererFilePath() {
  return path.join(__dirname, '../dist/index.html');
}

function getPreloadPath() {
  return path.join(__dirname, 'preload.js');
}

function getIconPath() {
  return path.join(__dirname, '../kingfisher-icon.png');
}

function getWindowIconPath() {
  return path.join(__dirname, '../kingfisher-icon.ico');
}

function getRuntimeDataPath() {
  if (app.isPackaged) {
    return path.join(app.getPath('userData'), 'data');
  }

  return path.join(app.getAppPath(), 'data');
}

function recordMainOperation(input: OperationRecordInput) {
  if (!historyService) {
    return;
  }

  void historyService.recordOperation({ ...input, source: 'main' });
}

function readResponseText(value: unknown): string | null {
  if (!value || typeof value !== 'object') {
    return null;
  }

  const data = value as Record<string, unknown>;
  if (typeof data.output_text === 'string' && data.output_text.trim()) {
    return data.output_text.trim();
  }

  const output = Array.isArray(data.output) ? data.output : [];
  const chunks: string[] = [];
  for (const item of output) {
    if (!item || typeof item !== 'object') {
      continue;
    }

    const content = Array.isArray((item as Record<string, unknown>).content)
      ? ((item as Record<string, unknown>).content as unknown[])
      : [];
    for (const part of content) {
      if (!part || typeof part !== 'object') {
        continue;
      }

      const text = (part as Record<string, unknown>).text;
      if (typeof text === 'string' && text.trim()) {
        chunks.push(text.trim());
      }
    }
  }

  return chunks.length > 0 ? chunks.join('\n') : null;
}

function readResponseContentText(value: unknown): string | null {
  if (!value || typeof value !== 'object') {
    return null;
  }

  const content = Array.isArray((value as Record<string, unknown>).content)
    ? ((value as Record<string, unknown>).content as unknown[])
    : [];
  const chunks: string[] = [];
  for (const part of content) {
    if (!part || typeof part !== 'object') {
      continue;
    }

    const text = (part as Record<string, unknown>).text;
    if (typeof text === 'string' && text.trim()) {
      chunks.push(text.trim());
    }
  }

  return chunks.length > 0 ? chunks.join('\n') : null;
}

function readStreamingResponseText(text: string): string | null {
  const deltaChunks: string[] = [];
  let completedText: string | null = null;
  const events = text.split(/\n\n+/);

  for (const event of events) {
    const dataLines = event
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter((line) => line.startsWith('data:'))
      .map((line) => line.slice(5).trim())
      .filter((line) => line && line !== '[DONE]');

    for (const dataLine of dataLines) {
      const parsed = parseJsonResponse(dataLine);
      if (!parsed || typeof parsed !== 'object') {
        continue;
      }

      const data = parsed as Record<string, unknown>;
      const eventType = typeof data.type === 'string' ? data.type : '';
      const delta = data.delta;
      if (eventType === 'response.output_text.delta' && typeof delta === 'string') {
        deltaChunks.push(delta);
        continue;
      }

      const choices = Array.isArray(data.choices) ? data.choices : [];
      for (const choice of choices) {
        if (!choice || typeof choice !== 'object') {
          continue;
        }

        const choiceData = choice as Record<string, unknown>;
        const choiceDelta = choiceData.delta && typeof choiceData.delta === 'object'
          ? (choiceData.delta as Record<string, unknown>).content
          : null;
        const choiceText = typeof choiceDelta === 'string' ? choiceDelta : choiceData.text;
        if (typeof choiceText === 'string') {
          deltaChunks.push(choiceText);
        }
      }

      if (eventType === 'response.content_part.done') {
        completedText = readResponseContentText(data.part) ?? completedText;
      }

      if (eventType === 'response.output_item.done') {
        completedText = readResponseContentText(data.item) ?? completedText;
      }

      if (eventType === 'response.completed') {
        completedText = readResponseText(data.response) ?? completedText;
      }
    }
  }

  const streamedText = deltaChunks.join('').trim();
  return streamedText || completedText;
}

function normalizeModelBaseUrl(baseUrl: string) {
  const url = new URL(baseUrl);
  if (url.protocol !== 'https:') {
    throw new Error('Only HTTPS model provider URLs are allowed.');
  }

  return url.toString().replace(/\/+$/, '');
}

function getDefaultObsidianFolder() {
  return path.join(app.getPath('userData'), 'obsidian');
}

function isForbiddenWriteDirectory(resolvedFolder: string): boolean {
  const normalized = resolvedFolder.toLowerCase();
  const windowsRoot = process.env.SystemRoot ? path.resolve(process.env.SystemRoot).toLowerCase() : 'c:\\windows';
  const forbidden = [
    windowsRoot,
    path.join(windowsRoot, 'system32').toLowerCase(),
    path.resolve(process.env.ProgramFiles ?? 'C:\\Program Files').toLowerCase(),
    path.resolve(process.env.ProgramData ?? 'C:\\ProgramData').toLowerCase(),
    app.getPath('home').toLowerCase(),
  ];
  return forbidden.some((root) => normalized === root || normalized.startsWith(`${root}${path.sep}`));
}

function sanitizeMarkdownFilename(value: string) {
  const cleaned = value.replace(/[<>:"/\\|?*\x00-\x1F]/g, '-').replace(/\s+/g, ' ').trim();
  return cleaned.endsWith('.md') ? cleaned : `${cleaned || 'note'}.md`;
}

async function writeObsidianFile(input: ObsidianFileInput = {}): Promise<ObsidianFileResult> {
  const folderPath = typeof input.folderPath === 'string' && input.folderPath.trim()
    ? input.folderPath.trim()
    : getDefaultObsidianFolder();
  const filename = sanitizeMarkdownFilename(input.filename ?? 'note.md');
  const content = typeof input.content === 'string' ? input.content : '';

  if (!content.trim()) {
    return { ok: false, reason: 'Markdown content is empty.' };
  }

  try {
    const resolvedFolder = path.resolve(folderPath);
    if (isForbiddenWriteDirectory(resolvedFolder)) {
      return { ok: false, reason: '拒绝写入系统或用户根目录。请选择 Obsidian 库目录。' };
    }
    if (!existsSync(resolvedFolder) || !statSync(resolvedFolder).isDirectory()) {
      return {
        ok: false,
        reason: `目标目录不存在：${resolvedFolder}。请填写 Obsidian 已有库目录或库内已有文件夹。`,
      };
    }

    const targetPath = path.join(resolvedFolder, filename);
    if (path.dirname(targetPath) !== resolvedFolder) {
      return { ok: false, reason: '文件名不合法。' };
    }
    await writeFile(targetPath, content, 'utf8');
    recordMainOperation({
      action: 'obsidian_file_written',
      scope: 'obsidian',
      targetType: 'markdown-file',
      targetId: targetPath,
    });
    return { ok: true, path: targetPath };
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    recordMainOperation({
      action: 'obsidian_file_write_failed',
      scope: 'obsidian',
      targetType: 'markdown-file',
      details: { folderPath, filename, reason },
    });
    return { ok: false, reason };
  }
}

function parseJsonResponse(text: string): unknown {
  if (!text.trim()) {
    return null;
  }

  try {
    return JSON.parse(text) as unknown;
  } catch {
    return { output_text: text };
  }
}

function readErrorText(value: unknown, fallbackText: string, status: number) {
  const fallback = fallbackText.trim().slice(0, 500);
  if (!value || typeof value !== 'object') {
    return fallback || `Model request failed with ${status}.`;
  }

  const data = value as Record<string, unknown>;
  const error = data.error;
  if (typeof error === 'string' && error.trim()) {
    return error.trim();
  }

  if (error && typeof error === 'object') {
    const errorData = error as Record<string, unknown>;
    for (const key of ['message', 'detail', 'type', 'code']) {
      const candidate = errorData[key];
      if (typeof candidate === 'string' && candidate.trim()) {
        return candidate.trim();
      }
    }
  }

  for (const key of ['message', 'detail', 'reason']) {
    const candidate = data[key];
    if (typeof candidate === 'string' && candidate.trim()) {
      return candidate.trim();
    }
  }

  return fallback || `Model request failed with ${status}.`;
}

function buildResponsesPayloadVariants({
  model,
  instructions,
  input,
  reasoningEffort,
  storeResponse,
}: {
  model: string;
  instructions?: string;
  input: string;
  reasoningEffort?: string;
  storeResponse: boolean;
}) {
  const responseInput = [
    {
      role: 'user',
      content: input,
    },
  ];
  const typedResponseInput = [
    {
      role: 'user',
      content: [
        {
          type: 'input_text',
          text: input,
        },
      ],
    },
  ];
  const combinedInput = [
    {
      role: 'user',
      content: instructions ? `${instructions}\n\n${input}` : input,
    },
  ];
  const basePayload: Record<string, unknown> = {
    model,
    ...(instructions ? { instructions } : {}),
    input: responseInput,
  };
  const stringInputPayload: Record<string, unknown> = {
    model,
    ...(instructions ? { instructions } : {}),
    input,
  };

  return [
    {
      label: 'standard_stream_list_input',
      payload: {
        ...basePayload,
        reasoning: {
          effort: reasoningEffort ?? 'high',
        },
        store: storeResponse,
        stream: true,
      },
    },
    {
      label: 'stream_list_input_without_reasoning',
      payload: {
        ...basePayload,
        store: storeResponse,
        stream: true,
      },
    },
    {
      label: 'minimal_stream_list_input',
      payload: {
        ...basePayload,
        stream: true,
      },
    },
    {
      label: 'minimal_stream_typed_list_input',
      payload: {
        model,
        ...(instructions ? { instructions } : {}),
        input: typedResponseInput,
        stream: true,
      },
    },
    {
      label: 'minimal_combined_stream_list_input',
      payload: {
        model,
        input: combinedInput,
        stream: true,
      },
    },
    {
      label: 'standard_list_input',
      payload: {
        ...basePayload,
        reasoning: {
          effort: reasoningEffort ?? 'high',
        },
        store: storeResponse,
      },
    },
    {
      label: 'list_input_without_reasoning',
      payload: {
        ...basePayload,
        store: storeResponse,
      },
    },
    {
      label: 'minimal_list_input',
      payload: basePayload,
    },
    {
      label: 'standard_string_input',
      payload: {
        ...stringInputPayload,
        reasoning: {
          effort: reasoningEffort ?? 'high',
        },
        store: storeResponse,
      },
    },
    {
      label: 'string_input_without_reasoning',
      payload: {
        ...stringInputPayload,
        store: storeResponse,
      },
    },
    {
      label: 'minimal_string_input',
      payload: stringInputPayload,
    },
    {
      label: 'minimal_combined_input',
      payload: {
        model,
        input: instructions ? `${instructions}\n\n${input}` : input,
      },
    },
  ];
}

async function generateModelContent(rawInput: unknown): Promise<ModelContentResult> {
  const request = rawInput && typeof rawInput === 'object' ? (rawInput as ModelContentRequest) : {};
  const settings = request.settings ?? {};
  const providerKey = settings.modelProvider ?? '';
  const provider = settings.providers?.[providerKey];
  const model = settings.model?.trim();
  const apiKey = getStoredModelApiKey();
  const instructions = request.instructions?.trim();
  const input = request.input?.trim();

  if (!settings.enabled) {
    return { ok: false, reason: 'Model output is disabled.' };
  }

  if (!provider || provider.wireApi !== 'responses') {
    return { ok: false, reason: 'Unsupported model provider.' };
  }

  if (!model || !apiKey || !input) {
    return { ok: false, reason: 'Missing model, API key, or input.' };
  }

  try {
    const baseUrl = normalizeModelBaseUrl(provider.baseUrl ?? '');
    const payloadVariants = buildResponsesPayloadVariants({
      model,
      instructions,
      input,
      reasoningEffort: settings.modelReasoningEffort,
      storeResponse: !settings.disableResponseStorage,
    });
    let lastFailure: { status: number; reason: string; attempt: string } | null = null;
    let requiresListInput = false;

    for (const variant of payloadVariants) {
      if (requiresListInput && variant.label.includes('string')) {
        continue;
      }

      const response = await fetch(`${baseUrl}/responses`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${apiKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(variant.payload),
      });

      const responseText = await response.text();
      const responseJson = parseJsonResponse(responseText);
      if (!response.ok) {
        const reason = readErrorText(responseJson, responseText, response.status);
        if (/input must be a list/i.test(reason)) {
          requiresListInput = true;
        }

        if (!lastFailure || !/input must be a list/i.test(reason)) {
          lastFailure = { status: response.status, reason, attempt: variant.label };
        }

        if (response.status === 400) {
          continue;
        }

        return { ok: false, reason };
      }

      const isStreamingResponse = (variant.payload as Record<string, unknown>).stream === true;
      const text = isStreamingResponse ? readStreamingResponseText(responseText) : readResponseText(responseJson);
      if (!text) {
        lastFailure = {
          status: response.status,
          reason: 'Model response did not contain text.',
          attempt: variant.label,
        };
        continue;
      }

      recordMainOperation({
        action: 'model_content_generated',
        scope: 'model',
        targetType: 'model-provider',
        targetId: providerKey,
        details: { model, provider: provider.name ?? providerKey, attempt: variant.label },
      });
      return { ok: true, text };
    }

    const reason = lastFailure
      ? `${lastFailure.reason} (HTTP ${lastFailure.status}, attempt: ${lastFailure.attempt})`
      : 'Model request failed.';
    recordMainOperation({
      action: 'model_content_failed',
      scope: 'model',
      targetType: 'model-provider',
      targetId: providerKey,
      details: { model, reason },
    });
    return { ok: false, reason };
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    recordMainOperation({
      action: 'model_content_failed',
      scope: 'model',
      targetType: 'model-provider',
      targetId: providerKey,
      details: { model, reason },
    });
    return { ok: false, reason };
  }
}

function getDefaultPetPosition() {
  const { width: screenWidth, height: screenHeight } = screen.getPrimaryDisplay().workAreaSize;
  return {
    x: screenWidth - PET_WINDOW_SIZE - 20,
    y: screenHeight - PET_WINDOW_SIZE - 80,
  };
}

function clampToWorkArea(x: number, y: number, width: number, height: number) {
  const { workArea } = screen.getPrimaryDisplay();
  return {
    x: Math.min(Math.max(Math.round(x), workArea.x), workArea.x + workArea.width - width),
    y: Math.min(Math.max(Math.round(y), workArea.y), workArea.y + workArea.height - height),
  };
}

function clampBoundsToWorkArea(bounds: { x: number; y: number; width: number; height: number }) {
  const { workArea } = screen.getDisplayMatching(bounds);
  const width = Math.min(Math.round(bounds.width), workArea.width);
  const height = Math.min(Math.round(bounds.height), workArea.height);

  return {
    x: Math.min(Math.max(Math.round(bounds.x), workArea.x), workArea.x + workArea.width - width),
    y: Math.min(Math.max(Math.round(bounds.y), workArea.y), workArea.y + workArea.height - height),
    width,
    height,
  };
}

function clampMainWindowBounds(bounds: { x: number; y: number; width: number; height: number }) {
  const clamped = clampBoundsToWorkArea(bounds);
  const isUnchanged =
    clamped.x === Math.round(bounds.x) &&
    clamped.y === Math.round(bounds.y) &&
    clamped.width === Math.round(bounds.width) &&
    clamped.height === Math.round(bounds.height);
  return isUnchanged ? null : clamped;
}

function normalizeMainWindowBounds(input: WindowBoundsInput) {
  const currentBounds = mainWindow?.getBounds() ?? {
    x: 0,
    y: 0,
    width: MAIN_WINDOW_WIDTH,
    height: MAIN_WINDOW_HEIGHT,
  };
  const proposedBounds = {
    x: Number.isFinite(input.x) ? Number(input.x) : currentBounds.x,
    y: Number.isFinite(input.y) ? Number(input.y) : currentBounds.y,
    width: Number.isFinite(input.width) ? Number(input.width) : currentBounds.width,
    height: Number.isFinite(input.height) ? Number(input.height) : currentBounds.height,
  };

  return clampBoundsToWorkArea({
    ...proposedBounds,
    width: Math.max(Math.round(proposedBounds.width), MAIN_WINDOW_MIN_WIDTH),
    height: Math.max(Math.round(proposedBounds.height), MAIN_WINDOW_MIN_HEIGHT),
  });
}

function isDesktopWidgetType(value: unknown): value is DesktopWidgetType {
  return typeof value === 'string' && DESKTOP_WIDGET_TYPES.includes(value as DesktopWidgetType);
}

function getDesktopWidgetStoreKey(type: DesktopWidgetType) {
  return `desktopWidgetBounds.${type}`;
}

function getDesktopWidgetDefaultBounds(type: DesktopWidgetType) {
  const display = screen.getPrimaryDisplay();
  const { workArea } = display;
  const index = DESKTOP_WIDGET_TYPES.indexOf(type);
  const sizeByType: Record<DesktopWidgetType, { width: number; height: number }> = {
    todos: { width: 320, height: 420 },
    notes: { width: 340, height: 460 },
    reminders: { width: 330, height: 430 },
  };
  const size = sizeByType[type] ?? {
    width: DESKTOP_WIDGET_DEFAULT_WIDTH,
    height: DESKTOP_WIDGET_DEFAULT_HEIGHT,
  };

  return {
    x: workArea.x + workArea.width - size.width - 28 - index * 26,
    y: workArea.y + 72 + index * 34,
    width: size.width,
    height: size.height,
  };
}

function normalizeDesktopWidgetBounds(type: DesktopWidgetType, input: WindowBoundsInput) {
  const fallbackBounds = getDesktopWidgetDefaultBounds(type);
  const proposedBounds = {
    x: Number.isFinite(input.x) ? Number(input.x) : fallbackBounds.x,
    y: Number.isFinite(input.y) ? Number(input.y) : fallbackBounds.y,
    width: Number.isFinite(input.width) ? Number(input.width) : fallbackBounds.width,
    height: Number.isFinite(input.height) ? Number(input.height) : fallbackBounds.height,
  };
  const display = screen.getDisplayMatching(proposedBounds);
  const { workArea } = display;
  const width = Math.min(Math.max(Math.round(proposedBounds.width), DESKTOP_WIDGET_MIN_WIDTH), workArea.width);
  const height = Math.min(Math.max(Math.round(proposedBounds.height), DESKTOP_WIDGET_MIN_HEIGHT), workArea.height);

  return {
    x: Math.min(Math.max(Math.round(proposedBounds.x), workArea.x), workArea.x + workArea.width - width),
    y: Math.min(Math.max(Math.round(proposedBounds.y), workArea.y), workArea.y + workArea.height - height),
    width,
    height,
  };
}

function getStoredDesktopWidgetBounds(type: DesktopWidgetType) {
  const storedBounds = store?.get(getDesktopWidgetStoreKey(type));
  if (!storedBounds || typeof storedBounds !== 'object') {
    return normalizeDesktopWidgetBounds(type, {});
  }

  return normalizeDesktopWidgetBounds(type, storedBounds as WindowBoundsInput);
}

function saveDesktopWidgetBounds(type: DesktopWidgetType, window: BrowserWindow) {
  if (window.isDestroyed()) {
    return;
  }

  store?.set(getDesktopWidgetStoreKey(type), window.getBounds());
}

function setPetBubbleVisible(visible: boolean) {
  if (!petWindow || petWindow.isDestroyed()) {
    return false;
  }

  const bounds = petWindow.getBounds();
  const nextWidth = visible ? PET_BUBBLE_WINDOW_WIDTH : PET_WINDOW_SIZE;
  const nextHeight = visible ? PET_BUBBLE_WINDOW_HEIGHT : PET_WINDOW_SIZE;
  const anchorRight = bounds.x + bounds.width;
  const anchorBottom = bounds.y + bounds.height;
  const position = clampToWorkArea(anchorRight - nextWidth, anchorBottom - nextHeight, nextWidth, nextHeight);

  petWindow.setBounds(
    {
      ...position,
      width: nextWidth,
      height: nextHeight,
    },
    false
  );
  return true;
}

function getWindowWebPreferences() {
  return {
    nodeIntegration: false,
    contextIsolation: true,
    backgroundThrottling: false,
    preload: getPreloadPath(),
  };
}

async function loadRenderer(window: BrowserWindow, hash?: string) {
  if (isDevelopmentMode()) {
    await window.loadURL(`${DEV_SERVER_URL}${hash ? `/#${hash}` : '/'}`);
    return;
  }

  await window.loadFile(getRendererFilePath(), hash ? { hash } : undefined);
}

function createTrayIcon() {
  const iconPath = getIconPath();
  if (!existsSync(iconPath)) {
    log.warn(`Tray icon not found at ${iconPath}`);
    return nativeImage.createEmpty();
  }

  const icon = nativeImage.createFromPath(iconPath);
  if (process.platform === 'darwin') {
    icon.setTemplateImage(true);
  }
  return icon;
}

function createPetWindow() {
  if (petWindow && !petWindow.isDestroyed()) {
    return petWindow;
  }

  const pos = getDefaultPetPosition();
  petWindow = new BrowserWindow({
    width: PET_WINDOW_SIZE,
    height: PET_WINDOW_SIZE,
    x: pos.x,
    y: pos.y,
    title: 'ByMe-灵感停靠站',
    frame: false,
    transparent: true,
    backgroundColor: '#00000000',
    alwaysOnTop: true,
    resizable: false,
    skipTaskbar: true,
    hasShadow: false,
    icon: getWindowIconPath(),
    webPreferences: getWindowWebPreferences(),
  });

  petWindow.on('page-title-updated', (event) => {
    event.preventDefault();
  });

  void loadRenderer(petWindow, '/pet');

  petWindow.on('closed', () => {
    petWindow = null;
  });

  log.info('Pet window created');
  recordMainOperation({
    action: 'pet_window_created',
    scope: 'window',
    targetType: 'pet-window',
  });
  return petWindow;
}

function createDesktopWidgetWindow(type: DesktopWidgetType) {
  const existingWindow = desktopWidgetWindows.get(type);
  if (existingWindow && !existingWindow.isDestroyed()) {
    return existingWindow;
  }

  const bounds = getStoredDesktopWidgetBounds(type);
  const widgetWindow = new BrowserWindow({
    ...bounds,
    minWidth: DESKTOP_WIDGET_MIN_WIDTH,
    minHeight: DESKTOP_WIDGET_MIN_HEIGHT,
    title: `ByMe-${DESKTOP_WIDGET_LABELS[type]}桌面组件`,
    frame: false,
    transparent: true,
    backgroundColor: '#00000000',
    alwaysOnTop: false,
    resizable: true,
    skipTaskbar: true,
    show: false,
    hasShadow: true,
    icon: getWindowIconPath(),
    webPreferences: getWindowWebPreferences(),
  });

  desktopWidgetWindows.set(type, widgetWindow);
  void loadRenderer(widgetWindow, `/widget/${type}`);

  widgetWindow.on('page-title-updated', (event) => {
    event.preventDefault();
  });

  widgetWindow.on('move', () => saveDesktopWidgetBounds(type, widgetWindow));
  widgetWindow.on('resize', () => saveDesktopWidgetBounds(type, widgetWindow));
  widgetWindow.on('closed', () => {
    desktopWidgetWindows.delete(type);
  });

  recordMainOperation({
    action: 'desktop_widget_created',
    scope: 'desktop-widget',
    targetType: 'desktop-widget',
    targetId: type,
    details: { label: DESKTOP_WIDGET_LABELS[type] },
  });

  return widgetWindow;
}

function createMainWindow() {
  if (mainWindow && !mainWindow.isDestroyed()) {
    return mainWindow;
  }

  const { width: screenWidth, height: screenHeight } = screen.getPrimaryDisplay().workAreaSize;
  mainWindow = new BrowserWindow({
    width: MAIN_WINDOW_WIDTH,
    height: MAIN_WINDOW_HEIGHT,
    minWidth: MAIN_WINDOW_MIN_WIDTH,
    minHeight: MAIN_WINDOW_MIN_HEIGHT,
    x: screenWidth - MAIN_WINDOW_WIDTH - 20,
    y: screenHeight - MAIN_WINDOW_HEIGHT - 20,
    frame: false,
    transparent: true,
    alwaysOnTop: true,
    resizable: true,
    skipTaskbar: true,
    show: false,
    icon: getWindowIconPath(),
    webPreferences: getWindowWebPreferences(),
  });

  void loadRenderer(mainWindow);

  mainWindow.on('will-move', (event, newBounds) => {
    const clamped = clampMainWindowBounds(newBounds);
    if (!clamped) return;
    event.preventDefault();
    mainWindow?.setBounds(clamped, false);
  });

  mainWindow.on('moved', () => {
    const window = mainWindow;
    if (!window) return;
    const clamped = clampMainWindowBounds(window.getBounds());
    if (clamped) window.setBounds(clamped, false);
  });

  mainWindow.on('close', (event) => {
    if (!isQuitting) {
      event.preventDefault();
      mainWindow?.hide();
      recordMainOperation({
        action: 'main_window_close_to_hide',
        scope: 'window',
        targetType: 'main-window',
      });
    }
  });

  mainWindow.on('closed', () => {
    mainWindow = null;
  });

  mainWindow.on('blur', () => {
    mainWindow?.hide();
    recordMainOperation({
      action: 'main_window_blur_hide',
      scope: 'window',
      targetType: 'main-window',
    });
  });

  log.info('Main window created');
  recordMainOperation({
    action: 'main_window_created',
    scope: 'window',
    targetType: 'main-window',
  });
  return mainWindow;
}

function showMainWindow() {
  const window = mainWindow ?? createMainWindow();
  const clamped = clampMainWindowBounds(window.getBounds());
  if (clamped) window.setBounds(clamped, false);
  window.show();
  window.focus();
  recordMainOperation({
    action: 'main_window_shown',
    scope: 'window',
    targetType: 'main-window',
  });
  return window;
}

function showMainWindowTab(tab: DesktopWidgetType) {
  const window = showMainWindow();
  const sendTab = () => window.webContents.send('show-tab', tab);
  if (window.webContents.isLoading()) {
    window.webContents.once('did-finish-load', sendTab);
  } else {
    sendTab();
  }
  recordMainOperation({
    action: 'main_window_tab_requested',
    scope: 'desktop-widget',
    targetType: 'tab',
    targetId: tab,
  });
}

function showDesktopWidget(type: DesktopWidgetType) {
  const widgetWindow = createDesktopWidgetWindow(type);
  widgetWindow.show();
  widgetWindow.focus();
  recordMainOperation({
    action: 'desktop_widget_shown',
    scope: 'desktop-widget',
    targetType: 'desktop-widget',
    targetId: type,
    details: { label: DESKTOP_WIDGET_LABELS[type] },
  });
  return { ok: true };
}

function closeDesktopWidget(type: DesktopWidgetType) {
  const widgetWindow = desktopWidgetWindows.get(type);
  if (widgetWindow && !widgetWindow.isDestroyed()) {
    saveDesktopWidgetBounds(type, widgetWindow);
    widgetWindow.close();
  }

  recordMainOperation({
    action: 'desktop_widget_closed',
    scope: 'desktop-widget',
    targetType: 'desktop-widget',
    targetId: type,
  });
  return { ok: true };
}

function showRemindersPanel() {
  showMainWindow();
  mainWindow?.webContents.send('show-reminders');
}

function cleanNotificationText(value: unknown, fallback: string, maxLength = 120) {
  if (typeof value !== 'string') {
    return fallback;
  }

  const cleaned = value.trim().replace(/\s+/g, ' ');
  return cleaned ? cleaned.slice(0, maxLength) : fallback;
}

function showNativeReminderNotification(input: ReminderNotificationInput = {}): ReminderNotificationResult {
  const reminderId = cleanNotificationText(input.id, 'unknown-reminder', 80);
  const reminderType = cleanNotificationText(input.type, 'custom', 40);
  const title = cleanNotificationText(input.title, 'ByMe 提醒', 60);
  const body = cleanNotificationText(input.body, '提醒时间到了', 180);

  if (!NativeNotification.isSupported()) {
    const reason = 'Electron native notification is not supported on this system.';
    recordMainOperation({
      action: 'reminder_native_notification_failed',
      scope: 'reminders',
      targetType: 'notification',
      targetId: reminderId,
      details: { reason, title, type: reminderType },
    });
    return { ok: false, supported: false, reason };
  }

  try {
    const notification = new NativeNotification({
      title,
      body,
      icon: getWindowIconPath(),
      silent: false,
      timeoutType: 'never',
    });

    notification.once('show', () => {
      recordMainOperation({
        action: 'reminder_native_notification_shown',
        scope: 'reminders',
        targetType: 'notification',
        targetId: reminderId,
        details: { title, type: reminderType },
      });
    });

    notification.once('failed', (_event, error) => {
      recordMainOperation({
        action: 'reminder_native_notification_failed',
        scope: 'reminders',
        targetType: 'notification',
        targetId: reminderId,
        details: { reason: String(error), title, type: reminderType },
      });
    });

    notification.once('click', () => {
      showRemindersPanel();
      recordMainOperation({
        action: 'reminder_native_notification_clicked',
        scope: 'reminders',
        targetType: 'notification',
        targetId: reminderId,
        details: { title, type: reminderType },
      });
    });

    notification.show();
    return { ok: true, supported: true };
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    recordMainOperation({
      action: 'reminder_native_notification_failed',
      scope: 'reminders',
      targetType: 'notification',
      targetId: reminderId,
      details: { reason, title, type: reminderType },
    });
    return { ok: false, supported: true, reason };
  }
}

function createTray() {
  if (tray) return tray;

  tray = new Tray(createTrayIcon());
  const contextMenu = Menu.buildFromTemplate([
    {
      label: '📋 打开面板',
      click: () => {
        showMainWindow();
        recordMainOperation({
          action: 'tray_open_panel_click',
          scope: 'tray',
          targetType: 'main-window',
        });
      },
    },
    {
      label: '💡 关于 ByMe',
      click: () => {
        showMainWindow();
        mainWindow?.webContents.send('show-about');
        recordMainOperation({
          action: 'tray_about_click',
          scope: 'tray',
          targetType: 'main-window',
        });
      },
    },
    {
      label: '📌 桌面组件',
      submenu: DESKTOP_WIDGET_TYPES.map((type) => ({
        label: `固定 ${DESKTOP_WIDGET_LABELS[type]}`,
        click: () => {
          showDesktopWidget(type);
        },
      })),
    },
    { type: 'separator' },
    {
      label: '❌ 退出',
      click: () => {
        isQuitting = true;
        recordMainOperation({
          action: 'tray_quit_click',
          scope: 'tray',
          targetType: 'application',
        });
        app.quit();
      },
    },
  ]);

  tray.setToolTip('ByMe-随时随地记录灵感');
  tray.setContextMenu(contextMenu);
  tray.on('click', () => {
    if (mainWindow?.isVisible()) {
      mainWindow.hide();
      recordMainOperation({
        action: 'tray_toggle_hide',
        scope: 'tray',
        targetType: 'main-window',
      });
    } else {
      showMainWindow();
      recordMainOperation({
        action: 'tray_toggle_show',
        scope: 'tray',
        targetType: 'main-window',
      });
    }
  });

  log.info('Tray created');
  return tray;
}

function isTrustedSender(event: Electron.IpcMainInvokeEvent | Electron.IpcMainEvent): boolean {
  const url = event.sender.getURL();
  if (isDevelopmentMode()) {
    return url.startsWith(`${DEV_SERVER_URL}/`);
  }
  return url.startsWith('file://');
}

function assertTrustedSender(event: Electron.IpcMainInvokeEvent | Electron.IpcMainEvent): void {
  if (!isTrustedSender(event)) {
    const origin = event.sender.getURL();
    recordMainOperation({
      action: 'ipc_untrusted_sender_blocked',
      scope: 'security',
      targetType: 'ipc-sender',
      details: { origin: origin.slice(0, 200) },
    });
    throw new Error('Untrusted IPC sender.');
  }
}

function setupIpcHandlers() {
  ipcMain.handle('hide-window', () => {
    mainWindow?.hide();
    recordMainOperation({
      action: 'main_window_hidden',
      scope: 'window',
      targetType: 'main-window',
    });
  });

  ipcMain.handle('show-main-window', () => {
    showMainWindow();
  });

  ipcMain.handle('show-main-window-tab', (_, tab: unknown) => {
    if (!isDesktopWidgetType(tab)) {
      return { ok: false, reason: 'Unsupported tab.' };
    }

    showMainWindowTab(tab);
    return { ok: true };
  });

  ipcMain.handle('show-desktop-widget', (_, type: unknown) => {
    if (!isDesktopWidgetType(type)) {
      return { ok: false, reason: 'Unsupported desktop widget.' };
    }

    return showDesktopWidget(type);
  });

  ipcMain.handle('close-desktop-widget', (_, type: unknown) => {
    if (!isDesktopWidgetType(type)) {
      return { ok: false, reason: 'Unsupported desktop widget.' };
    }

    return closeDesktopWidget(type);
  });

  ipcMain.handle('get-main-window-bounds', () => {
    if (!mainWindow || mainWindow.isDestroyed()) {
      return null;
    }

    return mainWindow.getBounds();
  });

  ipcMain.handle('resize-main-window', (_, bounds: WindowBoundsInput) => {
    if (!mainWindow || mainWindow.isDestroyed()) {
      return null;
    }

    const nextBounds = normalizeMainWindowBounds(bounds ?? {});
    mainWindow.setBounds(nextBounds, false);
    return nextBounds;
  });

  ipcMain.handle('show-reminder-notification', (event, input: ReminderNotificationInput) => {
    assertTrustedSender(event);
    return showNativeReminderNotification(input);
  });

  ipcMain.handle('has-model-api-key', () => Boolean(getStoredModelApiKey()));

  ipcMain.handle('set-model-api-key', (event, key: unknown) => {
    assertTrustedSender(event);
    if (typeof key !== 'string' || !key.trim()) {
      return false;
    }
    store?.set(MODEL_API_KEY_STORE_KEY, key.trim());
    recordMainOperation({
      action: 'model_api_key_updated',
      scope: 'settings',
      targetType: 'model-setting',
      source: 'main',
    });
    return true;
  });

  ipcMain.handle('get-app-path', () => app.getPath('userData'));

  ipcMain.handle('get-pet-position', () => {
    const [x, y] = petWindow?.getPosition() ?? [getDefaultPetPosition().x, getDefaultPetPosition().y];
    return [x, y];
  });

  ipcMain.handle('move-pet', (_, x: number, y: number) => {
    if (petWindow && Number.isFinite(x) && Number.isFinite(y)) {
      petWindow.setPosition(Math.round(x), Math.round(y), false);
    }
  });

  ipcMain.handle('set-pet-bubble-visible', (_, visible: boolean) => setPetBubbleVisible(Boolean(visible)));

  ipcMain.handle('get-daily-app-usage', (_, date?: string) => appUsageService?.getDailyUsage(date) ?? null);

  ipcMain.handle('set-app-usage-tracking-enabled', (_, enabled: boolean) => {
    if (!appUsageService) {
      return false;
    }

    return appUsageService.setEnabled(Boolean(enabled));
  });

  ipcMain.handle('generate-model-content', (event, input: unknown) => {
    assertTrustedSender(event);
    return generateModelContent(input);
  });

  ipcMain.handle('write-obsidian-file', (event, input: ObsidianFileInput) => {
    assertTrustedSender(event);
    return writeObsidianFile(input);
  });

  ipcMain.handle('record-edit-history', (_, input: EditHistoryInput) => {
    if (!historyService) {
      throw new Error('History service is not initialized.');
    }

    return historyService.recordEdit({ ...input, source: input.source ?? 'renderer' });
  });

  ipcMain.handle('record-operation-history', (_, input: OperationRecordInput) => {
    if (!historyService) {
      throw new Error('History service is not initialized.');
    }

    return historyService.recordOperation({ ...input, source: input.source ?? 'renderer' });
  });

  ipcMain.handle('list-edit-history', (_, query?: EditHistoryQuery) => {
    if (!historyService) {
      return [];
    }

    return historyService.listEditHistory(query);
  });

  ipcMain.handle('list-operation-history', (_, query?: OperationHistoryQuery) => {
    if (!historyService) {
      return [];
    }

    return historyService.listOperationHistory(query);
  });

  ipcMain.on('pet-clicked', () => {
    showMainWindow();
    recordMainOperation({
      action: 'pet_clicked',
      scope: 'pet',
      targetType: 'main-window',
    });
  });
  ipcMain.on('pet-drag-start', () => {
    petWindow?.setIgnoreMouseEvents(false);
    recordMainOperation({
      action: 'pet_drag_started',
      scope: 'pet',
      targetType: 'pet-window',
    });
  });
  ipcMain.on('pet-drag-end', (_, x: number, y: number) => {
    if (petWindow && Number.isFinite(x) && Number.isFinite(y)) {
      petWindow.setPosition(Math.round(x), Math.round(y), false);
    }

    recordMainOperation({
      action: 'pet_drag_ended',
      scope: 'pet',
      targetType: 'pet-window',
      details: { x, y },
    });
  });
}

app.whenReady().then(async () => {
  const dataPath = getRuntimeDataPath();
  store = new Store({
    cwd: dataPath,
    name: 'byme-config',
  });

  historyService = new HistoryService(path.join(dataPath, 'history'));
  await historyService.initialize();
  appUsageService = new AppUsageService(path.join(dataPath, 'app-usage'));
  await appUsageService.initialize();
  appUsageService.start();

  await historyService.recordOperation({
    action: 'app_ready',
    scope: 'application',
    targetType: 'application',
    source: 'main',
  });

  setupIpcHandlers();
  createPetWindow();
  createMainWindow();
  createTray();

  app.on('activate', () => {
    createPetWindow();
    createMainWindow();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});

let cleanupStarted = false;
app.on('before-quit', (event) => {
  isQuitting = true;
  recordMainOperation({
    action: 'app_before_quit',
    scope: 'application',
    targetType: 'application',
  });

  if (cleanupStarted) {
    return;
  }
  cleanupStarted = true;
  event.preventDefault();
  void (appUsageService?.stop() ?? Promise.resolve())
    .catch((error) => log.warn('Error during shutdown cleanup.', error))
    .finally(() => app.quit());
});

log.info('ByMe Application initialized');
