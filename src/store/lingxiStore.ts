import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { WORK_CATEGORY_LABELS } from '../constants/app';
import { createId } from '../utils/ids';
import { getTimeSlot, isSameLocalDay, toTimestamp } from '../utils/date';
import { generateModelDailySummary } from '../utils/modelOutput';
import type {
  ActivityLog,
  ActivityDistributionItem,
  AppearanceSettings,
  AppStyle,
  AppUsageSummary,
  DailyAppUsage,
  DailyRecordItem,
  DailySummary,
  EditHistoryRecord,
  ModelCallSettings,
  MoodState,
  PrivacySettings,
  Reminder,
  SpiritState,
  StickyNote,
  TodoItem,
  WeatherInfo,
  WorkCategory,
  WorkState,
} from '../types';

interface LingXiStore extends SpiritState {
  stickyNotes: StickyNote[];
  todos: TodoItem[];
  reminders: Reminder[];
  activityLogs: ActivityLog[];
  dailySummary: DailySummary | null;
  summaryRecords: DailySummary[];
  lastAutoSummaryDate: string | null;
  privacySettings: PrivacySettings;
  appearanceSettings: AppearanceSettings;
  modelSettings: ModelCallSettings;

  setWorkState: (state: WorkState) => void;
  setMood: (mood: MoodState) => void;
  setWeather: (weather: WeatherInfo) => void;
  updateTimeSlot: () => void;

  addStickyNote: (note: StickyNote) => void;
  updateStickyNote: (id: string, updates: Partial<StickyNote>) => void;
  removeStickyNote: (id: string) => void;

  addTodo: (todo: TodoItem) => void;
  updateTodo: (id: string, updates: Partial<TodoItem>) => void;
  removeTodo: (id: string) => void;
  toggleTodo: (id: string) => void;

  addReminder: (reminder: Reminder) => void;
  updateReminder: (id: string, updates: Partial<Reminder>) => void;
  removeReminder: (id: string) => void;

  logActivity: (activity: ActivityLog) => void;
  generateDailySummary: (date?: SummaryTargetDate) => Promise<DailySummary>;
  generateScheduledDailySummary: (date?: SummaryTargetDate) => Promise<DailySummary | null>;
  deleteSummaryRecord: (id: string) => void;
  clearOldLogs: () => void;

  updatePrivacySettings: (settings: Partial<PrivacySettings>) => void;
  updateAppearanceStyle: (appStyle: AppStyle) => void;
  updateModelSettings: (settings: Partial<ModelCallSettings>) => void;
}

type PersistedStore = Partial<LingXiStore>;
type SummaryTargetDate = Date | string;

const DEFAULT_PRIVACY_SETTINGS: PrivacySettings = {
  screenTrackingEnabled: false,
  cloudSyncEnabled: false,
  blockedApps: [],
  blockedTimeRanges: [],
  showWhatSpiritSees: false,
};

const DEFAULT_APPEARANCE_SETTINGS: AppearanceSettings = {
  appStyle: 'classic',
};

const DEFAULT_MODEL_SETTINGS: ModelCallSettings = {
  enabled: false,
  model: 'gpt-5.5',
  modelReasoningEffort: 'high',
  disableResponseStorage: true,
  modelProvider: 'crs',
  preferredAuthMethod: 'apikey',
  providers: {
    crs: {
      name: 'crs',
      wireApi: 'responses',
      baseUrl: 'https://www.abocrs.site/openai/v1',
      requiresOpenAiAuth: true,
    },
  },
};

function normalizeReminder(reminder: Reminder): Reminder {
  return {
    ...reminder,
    time: toTimestamp(reminder.time),
  };
}

function normalizeTodo(todo: TodoItem): TodoItem {
  return {
    ...todo,
    priority: todo.priority ?? 'medium',
    completed: Boolean(todo.completed),
    createdAt: toTimestamp(todo.createdAt),
    completedAt: todo.completedAt ? toTimestamp(todo.completedAt) : undefined,
  };
}

function toDateKey(date: Date) {
  const year = date.getFullYear();
  const month = `${date.getMonth() + 1}`.padStart(2, '0');
  const day = `${date.getDate()}`.padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function getDayBounds(date: Date) {
  const start = new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
  return {
    start,
    end: start + 24 * 60 * 60 * 1000,
  };
}

function formatDuration(ms: number) {
  const minutes = Math.max(0, Math.round(ms / 60000));
  const hours = Math.floor(minutes / 60);
  const restMinutes = minutes % 60;

  if (hours > 0 && restMinutes > 0) {
    return `${hours} 小时 ${restMinutes} 分钟`;
  }

  if (hours > 0) {
    return `${hours} 小时`;
  }

  return `${minutes} 分钟`;
}

function compactText(value: string, maxLength = 240) {
  const compact = value.replace(/\s+/g, ' ').trim();
  return compact.length > maxLength ? `${compact.slice(0, maxLength)}...` : compact;
}

const CATEGORY_PATTERNS: Array<{ category: WorkCategory; pattern: RegExp }> = [
  {
    category: 'development',
    pattern: /code|visual studio|cursor|github|git\b|terminal|powershell|cmd|node|python|npm|vite|react|typescript|localhost|api|开发|代码|编程/i,
  },
  {
    category: 'design',
    pattern: /figma|photoshop|illustrator|sketch|design|canva|设计|画图|原型|视觉/i,
  },
  {
    category: 'meeting',
    pattern: /zoom|teams|meeting|tencentmeeting|google meet|腾讯会议|飞书会议|视频会议|会议室|会议/i,
  },
  {
    category: 'communication',
    pattern: /wechat|微信|ding|钉钉|lark|飞书|slack|outlook|mail|邮箱|邮件|消息|聊天/i,
  },
  {
    category: 'document',
    pattern: /word|excel|powerpoint|wps|notion|obsidian|语雀|飞书文档|文档|表格|幻灯片|写作/i,
  },
  {
    category: 'browsing',
    pattern: /chrome|edge|firefox|browser|safari|浏览器|网页|搜索|百度|google|bing/i,
  },
];

function inferCategoryFromText(searchable: string): WorkCategory {
  for (const item of CATEGORY_PATTERNS) {
    if (item.pattern.test(searchable)) {
      return item.category;
    }
  }

  return 'other';
}


const META_ACTIVITY_PATTERNS = [
  /ByMe/i,
  /更新今日总结|今日总结|工作日志|总结生成|总结记录|AI总结|源摘要指纹/i,
  /daily[_-]?summary|summarypanel|show-summary/i,
  /设置|settings/i,
  /正在加载|loading/i,
  /localhost:5173|vite/i,
];

function isMetaActivityText(value: string) {
  const text = value.trim();
  if (!text) {
    return true;
  }

  return META_ACTIVITY_PATTERNS.some((pattern) => pattern.test(text));
}

function isMetaApp(app: Pick<AppUsageSummary, 'appName' | 'processName'>) {
  return /^(ByMe|Electron)$/i.test(app.appName.trim()) || /^(ByMe|Electron)$/i.test(app.processName.trim());
}

function isMeaningfulOperation(app: Pick<AppUsageSummary, 'appName' | 'processName'>, title: string) {
  const cleanTitle = title.trim();
  if (!cleanTitle || cleanTitle === '无标题窗口') {
    return false;
  }

  if (isMetaActivityText(cleanTitle)) {
    return false;
  }

  if (isMetaApp(app) && !/\.(pdf|md|docx?|xlsx?|pptx?)\b/i.test(cleanTitle)) {
    return false;
  }

  return true;
}

function buildContentAppUsage(appUsage: AppUsageSummary[]) {
  return appUsage
    .map((app) => {
      const meaningfulOperations = app.mainOperations.filter((operation) =>
        operation.durationMs > 0 && isMeaningfulOperation(app, operation.title)
      );
      const meaningfulDurationMs = meaningfulOperations.reduce((sum, operation) => sum + operation.durationMs, 0);

      if (meaningfulOperations.length === 0) {
        return null;
      }

      return {
        ...app,
        durationMs: Math.min(app.durationMs, meaningfulDurationMs || app.durationMs),
        mainOperations: meaningfulOperations,
      } satisfies AppUsageSummary;
    })
    .filter((app): app is AppUsageSummary => Boolean(app))
    .sort((a, b) => b.durationMs - a.durationMs);
}

function filterContentActivityLogs(logs: ActivityLog[]) {
  return logs.filter((log) => !isMetaActivityText(`${log.appName} ${log.windowTitle}`));
}

function buildActivityDistribution(appUsage: AppUsageSummary[], todayLogs: ActivityLog[]): ActivityDistributionItem[] {
  type Bucket = Omit<ActivityDistributionItem, 'percentage' | 'appNames' | 'highlights'> & {
    appDurations: Map<string, number>;
    highlightDurations: Map<string, number>;
  };

  const buckets = new Map<WorkCategory, Bucket>();
  const ensureBucket = (category: WorkCategory) => {
    const existing = buckets.get(category);
    if (existing) {
      return existing;
    }

    const bucket: Bucket = {
      category,
      durationMs: 0,
      signalCount: 0,
      appDurations: new Map(),
      highlightDurations: new Map(),
    };
    buckets.set(category, bucket);
    return bucket;
  };

  const addSignal = (category: WorkCategory, durationMs: number, appName: string, title?: string, signalCount = 1) => {
    const safeDuration = Math.max(0, Math.round(durationMs));
    if (safeDuration <= 0) {
      return;
    }

    const bucket = ensureBucket(category);
    bucket.durationMs += safeDuration;
    bucket.signalCount += Math.max(1, signalCount);

    if (appName) {
      bucket.appDurations.set(appName, (bucket.appDurations.get(appName) ?? 0) + safeDuration);
    }

    const cleanTitle = title?.trim();
    if (cleanTitle) {
      bucket.highlightDurations.set(cleanTitle, (bucket.highlightDurations.get(cleanTitle) ?? 0) + safeDuration);
    }
  };

  if (appUsage.length > 0) {
    for (const app of appUsage) {
      const fallbackCategory = inferCategoryFromText(`${app.appName} ${app.processName}`);
      const operations = app.mainOperations.filter((operation) => operation.durationMs > 0 && isMeaningfulOperation(app, operation.title));
      const operationTotalMs = operations.reduce((sum, operation) => sum + operation.durationMs, 0);
      const scale = operationTotalMs > app.durationMs && operationTotalMs > 0 ? app.durationMs / operationTotalMs : 1;
      let assignedMs = 0;

      for (const operation of operations) {
        const operationDurationMs = Math.round(operation.durationMs * scale);
        const category = inferCategoryFromText(`${app.appName} ${app.processName} ${operation.title}`);
        addSignal(category, operationDurationMs, app.appName, operation.title, operation.count);
        assignedMs += operationDurationMs;
      }

      const remainderMs = app.durationMs - assignedMs;
      if (operations.length === 0 || remainderMs > 60 * 1000) {
        addSignal(fallbackCategory, Math.max(remainderMs, operations.length === 0 ? app.durationMs : 0), app.appName, undefined, 1);
      }
    }
  } else {
    for (const log of filterContentActivityLogs(todayLogs)) {
      addSignal(log.category, 5 * 60 * 1000, log.appName, log.windowTitle, 1);
    }
  }

  const totalDurationMs = Array.from(buckets.values()).reduce((sum, bucket) => sum + bucket.durationMs, 0);
  if (totalDurationMs <= 0) {
    return [];
  }

  return Array.from(buckets.values())
    .sort((a, b) => b.durationMs - a.durationMs)
    .map((bucket) => ({
      category: bucket.category,
      durationMs: bucket.durationMs,
      percentage: Math.round((bucket.durationMs / totalDurationMs) * 100),
      appNames: Array.from(bucket.appDurations.entries())
        .sort(([, durationA], [, durationB]) => durationB - durationA)
        .slice(0, 3)
        .map(([appName]) => appName),
      highlights: Array.from(bucket.highlightDurations.entries())
        .sort(([, durationA], [, durationB]) => durationB - durationA)
        .slice(0, 2)
        .map(([title]) => compactText(title, 72)),
      signalCount: bucket.signalCount,
    }));
}

function buildUsageFromActivityLogs(logs: ActivityLog[], date = new Date()): DailyAppUsage {
  const appMap = new Map<string, AppUsageSummary>();

  for (const log of filterContentActivityLogs(logs)) {
    const key = log.appName || '未知应用';
    const app =
      appMap.get(key) ??
      ({
        appName: key,
        processName: key,
        durationMs: 0,
        mainOperations: [],
      } satisfies AppUsageSummary);
    app.durationMs += 5 * 60 * 1000;

    const title = log.windowTitle || '无标题窗口';
    const operation = app.mainOperations.find((item) => item.title === title);
    if (operation) {
      operation.durationMs += 5 * 60 * 1000;
      operation.count += 1;
      operation.lastSeenAt = log.timestamp;
    } else {
      app.mainOperations.push({
        title,
        durationMs: 5 * 60 * 1000,
        count: 1,
        lastSeenAt: log.timestamp,
      });
    }

    appMap.set(key, app);
  }

  const apps = Array.from(appMap.values()).sort((a, b) => b.durationMs - a.durationMs);

  return {
    date: toDateKey(date),
    generatedAt: Date.now(),
    totalDurationMs: apps.reduce((sum, app) => sum + app.durationMs, 0),
    sampleIntervalMs: 5 * 60 * 1000,
    apps,
  };
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === 'object' ? (value as Record<string, unknown>) : null;
}

function readText(value: unknown) {
  return typeof value === 'string' ? value : '';
}

function buildCurrentDailyRecords(state: LingXiStore, today: Date): DailyRecordItem[] {
  const noteRecords = state.stickyNotes
    .filter((note) => isSameLocalDay(note.createdAt, today))
    .map<DailyRecordItem>((note) => ({
      id: note.id,
      type: 'note',
      title: compactText(note.content.split(/\r?\n/)[0] || '未命名便签', 80),
      content: compactText(note.content),
      tags: note.tags,
      timestamp: note.createdAt,
      source: 'current',
    }));

  const todoRecords = state.todos
    .filter((todo) => isSameLocalDay(todo.createdAt, today) || Boolean(todo.completedAt && isSameLocalDay(todo.completedAt, today)))
    .map<DailyRecordItem>((todo) => ({
      id: todo.id,
      type: 'todo',
      title: compactText(todo.title, 80),
      content: todo.note ? compactText(todo.note) : undefined,
      status: todo.completed ? '已完成' : '进行中',
      timestamp: todo.completedAt ?? todo.createdAt,
      source: 'current',
    }));

  const reminderRecords = state.reminders
    .filter((reminder) => isSameLocalDay(reminder.time, today))
    .map<DailyRecordItem>((reminder) => ({
      id: reminder.id,
      type: 'reminder',
      title: compactText(reminder.title, 80),
      status: reminder.status === 'triggered' ? '已触发' : reminder.status === 'dismissed' ? '已完成' : '待提醒',
      timestamp: reminder.time,
      source: 'current',
    }));

  return [...noteRecords, ...todoRecords, ...reminderRecords];
}

function buildHistoryDailyRecord(record: EditHistoryRecord): DailyRecordItem | null {
  const snapshot = asRecord(record.after ?? record.before);
  if (!snapshot) {
    return null;
  }

  const source: DailyRecordItem['source'] = 'history';
  const actionLabel = record.action === 'delete' ? '已删除' : record.action === 'update' ? '已更新' : '已创建';

  if (record.entityType === 'sticky-note') {
    const content = readText(snapshot.content);
    if (!content) {
      return null;
    }

    const rawTags = snapshot.tags;
    const tags = Array.isArray(rawTags) ? rawTags.filter((tag): tag is string => typeof tag === 'string') : undefined;
    return {
      id: record.entityId,
      type: 'note',
      title: compactText(content.split(/\r?\n/)[0] || '未命名便签', 80),
      content: compactText(content),
      status: actionLabel,
      tags,
      timestamp: record.timestamp,
      source,
    };
  }

  if (record.entityType === 'todo') {
    const title = readText(snapshot.title);
    if (!title) {
      return null;
    }

    return {
      id: record.entityId,
      type: 'todo',
      title: compactText(title, 80),
      content: readText(snapshot.note) ? compactText(readText(snapshot.note)) : undefined,
      status: record.action === 'delete' ? '已删除' : snapshot.completed ? '已完成' : actionLabel,
      timestamp: record.timestamp,
      source,
    };
  }

  if (record.entityType === 'reminder') {
    const title = readText(snapshot.title);
    if (!title) {
      return null;
    }

    return {
      id: record.entityId,
      type: 'reminder',
      title: compactText(title, 80),
      status: record.action === 'delete' ? '已删除' : readText(snapshot.status) || actionLabel,
      timestamp: record.timestamp,
      source,
    };
  }

  return null;
}

function mergeDailyRecords(currentRecords: DailyRecordItem[], historyRecords: DailyRecordItem[]) {
  const latestByKey = new Map<string, DailyRecordItem>();

  for (const record of [...currentRecords, ...historyRecords].sort((a, b) => a.timestamp - b.timestamp)) {
    latestByKey.set(`${record.type}:${record.id}`, record);
  }

  return Array.from(latestByKey.values()).sort((a, b) => a.timestamp - b.timestamp);
}

function normalizeSummary(summary: DailySummary): DailySummary {
  return {
    ...summary,
    id: summary.id ?? createId('summary'),
    appUsage: summary.appUsage ?? [],
    mainOperations: summary.mainOperations ?? [],
    dailyRecords: summary.dailyRecords ?? [],
    activityDistribution: summary.activityDistribution ?? buildActivityDistribution(summary.appUsage ?? [], []),
    activityLogCount: summary.activityLogCount ?? 0,
    windowActivityCount: summary.windowActivityCount ?? 0,
  };
}

function mergeSummaryByDate(records: DailySummary[], summary: DailySummary): DailySummary[] {
  return [summary, ...records.filter((record) => record.date !== summary.date)]
    .sort((a, b) => b.date.localeCompare(a.date) || b.generatedAt - a.generatedAt)
    .slice(0, 500);
}

function dedupeSummaryRecords(records: DailySummary[]): DailySummary[] {
  const latestByDate = new Map<string, DailySummary>();

  for (const summary of records.map(normalizeSummary)) {
    const current = latestByDate.get(summary.date);
    if (!current || summary.generatedAt > current.generatedAt) {
      latestByDate.set(summary.date, summary);
    }
  }

  return Array.from(latestByDate.values()).sort(
    (a, b) => b.date.localeCompare(a.date) || b.generatedAt - a.generatedAt
  );
}

function normalizeSummaryTargetDate(date?: SummaryTargetDate) {
  if (date instanceof Date) {
    return date;
  }

  if (typeof date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(date)) {
    return new Date(`${date}T12:00:00`);
  }

  if (typeof date === 'string') {
    const parsed = new Date(date);
    if (!Number.isNaN(parsed.getTime())) {
      return parsed;
    }
  }

  return new Date();
}

async function getDailyAppUsageForDate(targetDate: Date, dayLogs: ActivityLog[]) {
  if (window.electronAPI?.getDailyAppUsage) {
    try {
      return await window.electronAPI.getDailyAppUsage(toDateKey(targetDate));
    } catch (error) {
      console.warn('[summary] Failed to read app usage from Electron.', error);
    }
  }

  return buildUsageFromActivityLogs(dayLogs, targetDate);
}

async function getTodayEditHistory(today: Date) {
  if (!window.electronAPI?.listEditHistory) {
    return [];
  }

  const { start, end } = getDayBounds(today);
  try {
    return await window.electronAPI.listEditHistory({ startAt: start, endAt: end, limit: 5000 });
  } catch (error) {
    console.warn('[summary] Failed to read edit history from Electron.', error);
    return [];
  }
}

const TODO_PRIORITY_LABELS: Record<TodoItem['priority'], string> = {
  high: '高优先级',
  medium: '中优先级',
  low: '低优先级',
};

const TODO_PRIORITY_SCORE: Record<TodoItem['priority'], number> = {
  high: 3,
  medium: 2,
  low: 1,
};

function pushUnique(items: string[], value: string) {
  if (!items.includes(value)) {
    items.push(value);
  }
}

function buildCategoryPriority(item: ActivityDistributionItem) {
  const label = WORK_CATEGORY_LABELS[item.category];
  const primaryApp = item.appNames[0];
  const primaryHighlight = item.highlights[0] ? `「${item.highlights[0]}」` : '';
  const context = primaryApp ? `${primaryApp}${primaryHighlight}` : `${label}事项`;

  switch (item.category) {
    case 'development':
      return `把今天最耗时的开发线索 ${context} 收口成一个可验证结果`;
    case 'design':
      return `继续打磨 ${context}，明天先定稿最关键的一个页面或方案`;
    case 'meeting':
      return '先整理会议结论，把负责人、截止时间和下一步写成 ToDo';
    case 'communication':
      return '优先清理关键沟通消息，只保留需要推进的 1-2 个动作';
    case 'document':
      return `把 ${context} 补到可交付版本，避免只停留在草稿`;
    case 'browsing':
      return '给资料检索设一个明确问题，结束前沉淀 3 条可复用结论';
    default:
      return '先定义明天第一个可完成产出，再开始打开软件';
  }
}

function buildTomorrowPriority({
  state,
  today,
  distribution,
  dailyRecords,
  meetingTime,
}: {
  state: LingXiStore;
  today: Date;
  distribution: ActivityDistributionItem[];
  dailyRecords: DailyRecordItem[];
  meetingTime: number;
}) {
  const priorities: string[] = [];
  const openTodos = state.todos
    .filter((todo) => !todo.completed)
    .sort((a, b) => TODO_PRIORITY_SCORE[b.priority] - TODO_PRIORITY_SCORE[a.priority] || a.createdAt - b.createdAt);
  const topTodo = openTodos.find((todo) => todo.priority === 'high') ?? openTodos[0];
  const strongestActivity = distribution.find((item) => item.category !== 'other') ?? distribution[0];
  const noteToConvert = dailyRecords
    .filter((record) => record.type === 'note')
    .sort((a, b) => b.timestamp - a.timestamp)[0];

  if (topTodo) {
    pushUnique(priorities, `先处理${TODO_PRIORITY_LABELS[topTodo.priority]} ToDo「${compactText(topTodo.title, 36)}」`);
  }

  if (strongestActivity && strongestActivity.percentage >= 20) {
    pushUnique(priorities, buildCategoryPriority(strongestActivity));
  }

  if (meetingTime >= 30) {
    pushUnique(priorities, '把会议或沟通后的跟进动作补成 ToDo，并给最关键一项设置提醒');
  }

  if (noteToConvert && priorities.length < 3) {
    pushUnique(priorities, `把便签「${compactText(noteToConvert.title, 36)}」转成一个明确下一步`);
  }

  const completedToday = state.todos.some((todo) => todo.completedAt && isSameLocalDay(todo.completedAt, today));
  if (!completedToday && openTodos.length > 0) {
    pushUnique(priorities, '明天先完成一个最小闭环任务，再补充新的待办');
  }

  if (priorities.length === 0 && distribution.length > 0) {
    pushUnique(priorities, '预留 90 分钟免打扰专注块，先产出一个可见结果');
  }

  if (priorities.length === 0) {
    return ['安排首个专注时段并写下交付目标', '补充今天遗漏的关键记录', '设置一个明天真正会触发行动的提醒'];
  }

  return priorities.slice(0, 3);
}

async function buildDailySummary(state: LingXiStore, date?: SummaryTargetDate): Promise<DailySummary> {
  const today = normalizeSummaryTargetDate(date);
  const todayLabel = toDateKey(today);
  const todayLogs = state.activityLogs.filter((log) => isSameLocalDay(log.timestamp, today));
  const [dailyUsage, editHistory] = await Promise.all([getDailyAppUsageForDate(today, todayLogs), getTodayEditHistory(today)]);
  const appUsage = buildContentAppUsage((dailyUsage?.apps ?? []).filter((app) => app.durationMs > 0));
  const historyRecords = editHistory
    .map(buildHistoryDailyRecord)
    .filter((record): record is DailyRecordItem => Boolean(record));
  const dailyRecords = mergeDailyRecords(buildCurrentDailyRecords(state, today), historyRecords);

  const totalWorkTime =
    appUsage.length > 0
      ? Math.round(appUsage.reduce((sum, app) => sum + app.durationMs, 0) / 60000)
      : filterContentActivityLogs(todayLogs).length * 5;
  const activityDistribution = buildActivityDistribution(appUsage, todayLogs);
  const meetingDurationMs = activityDistribution.find((item) => item.category === 'meeting')?.durationMs ?? 0;
  const meetingTime = meetingDurationMs > 0 ? Math.round(meetingDurationMs / 60000) : todayLogs.filter((log) => log.category === 'meeting').length * 5;
  const sortedCategories = activityDistribution.map((item) => item.category);

  const topApps = appUsage.slice(0, 5);
  const notesCreatedToday = dailyRecords.filter((record) => record.type === 'note').length;
  const todosCreatedToday = state.todos.filter((todo) => isSameLocalDay(todo.createdAt, today)).length;
  const todosCompletedToday = state.todos.filter((todo) => todo.completedAt && isSameLocalDay(todo.completedAt, today)).length;
  const remindersToday = dailyRecords.filter((record) => record.type === 'reminder').length;
  const windowActivityCount = appUsage.reduce((sum, app) => sum + app.mainOperations.length, 0);
  const topContentTitles = appUsage
    .flatMap((app) => app.mainOperations.map((operation) => compactText(operation.title, 42)))
    .filter((title, index, titles) => title && titles.indexOf(title) === index)
    .slice(0, 4);
  const mainOperations = appUsage.map((app) => {
    const operations = app.mainOperations
      .slice(0, 5)
      .map((operation) => operation.title)
      .join('、');
    return operations
      ? `${app.appName} 使用 ${formatDuration(app.durationMs)}，主要操作：${operations}`
      : `${app.appName} 使用 ${formatDuration(app.durationMs)}`;
  });

  const accomplishments =
    appUsage.length > 0 || todayLogs.length > 0 || dailyRecords.length > 0
      ? [
          appUsage.length > 0
            ? `今天主要围绕 ${topContentTitles.map((title) => `「${title}」`).join('、')} 展开`
            : `记录了 ${filterContentActivityLogs(todayLogs).length} 条有效内容活动`,
          topApps[0]
            ? `最集中的内容入口是 ${topApps[0].appName}，有效停留约 ${formatDuration(topApps[0].durationMs)}`
            : '保持了稳定的个人工作节奏',
          meetingTime > 0 ? `完成 ${meetingTime} 分钟会议协作` : '保持了稳定的个人工作节奏',
          todosCompletedToday > 0
            ? `勾掉了 ${todosCompletedToday} 个 ToDo`
            : todosCreatedToday > 0
              ? `维护了 ${todosCreatedToday} 个今日 ToDo`
              : '明确下一步行动后，可以记录到 ToDo 清单',
          dailyRecords.length > 0
            ? `沉淀了 ${dailyRecords.length} 条当日记录（便签 ${notesCreatedToday}、提醒 ${remindersToday}）`
            : '今天的想法值得继续沉淀成便签',
        ]
      : ['今天还没有活动记录', '可以从一条便签或一个提醒开始', 'ByMe 会继续陪你把节奏建立起来'];

  const tomorrowPriority = buildTomorrowPriority({
    state,
    today,
    distribution: activityDistribution,
    dailyRecords,
    meetingTime,
  });

  const localSummary: DailySummary = {
    id: createId('summary'),
    date: todayLabel,
    totalWorkTime,
    efficientTimeSlot: totalWorkTime >= 120 ? '上午 10:00 - 12:00' : '下午 14:00 - 16:00',
    meetingTime,
    topProjects: sortedCategories.slice(0, 3),
    activityDistribution,
    accomplishments,
    tomorrowPriority,
    appUsage,
    mainOperations,
    dailyRecords,
    activityLogCount: todayLogs.length,
    windowActivityCount,
    generatedAt: Date.now(),
  };

  if (!state.modelSettings.enabled) {
    return localSummary;
  }

  try {
    const modelSummary = await generateModelDailySummary(state.modelSettings, localSummary);
    return modelSummary ? { ...localSummary, ...modelSummary } : localSummary;
  } catch (error) {
    console.warn('[summary] Failed to generate model summary.', error);
    return localSummary;
  }
}

export const useLingXiStore = create<LingXiStore>()(
  persist(
    (set, get) => ({
      workState: 'idle',
      mood: 'relaxed',
      weather: { condition: 'sunny' },
      timeSlot: getTimeSlot(),

      stickyNotes: [],
      todos: [],
      reminders: [],
      activityLogs: [],
      dailySummary: null,
      summaryRecords: [],
      lastAutoSummaryDate: null,
      privacySettings: DEFAULT_PRIVACY_SETTINGS,
      appearanceSettings: DEFAULT_APPEARANCE_SETTINGS,
      modelSettings: DEFAULT_MODEL_SETTINGS,

      setWorkState: (workState) => set({ workState }),
      setMood: (mood) => set({ mood }),
      setWeather: (weather) => set({ weather }),
      updateTimeSlot: () => set({ timeSlot: getTimeSlot() }),

      addStickyNote: (note) => set((state) => ({ stickyNotes: [...state.stickyNotes, note] })),
      updateStickyNote: (id, updates) =>
        set((state) => ({
          stickyNotes: state.stickyNotes.map((note) => (note.id === id ? { ...note, ...updates } : note)),
        })),
      removeStickyNote: (id) =>
        set((state) => ({
          stickyNotes: state.stickyNotes.filter((note) => note.id !== id),
        })),

      addTodo: (todo) =>
        set((state) => ({
          todos: [normalizeTodo(todo), ...state.todos],
        })),
      updateTodo: (id, updates) =>
        set((state) => ({
          todos: state.todos.map((todo) => (todo.id === id ? normalizeTodo({ ...todo, ...updates }) : todo)),
        })),
      removeTodo: (id) =>
        set((state) => ({
          todos: state.todos.filter((todo) => todo.id !== id),
        })),
      toggleTodo: (id) =>
        set((state) => ({
          todos: state.todos.map((todo) =>
            todo.id === id
              ? {
                  ...todo,
                  completed: !todo.completed,
                  completedAt: todo.completed ? undefined : Date.now(),
                }
              : todo
          ),
        })),

      addReminder: (reminder) =>
        set((state) => ({
          reminders: [...state.reminders, normalizeReminder(reminder)],
        })),
      updateReminder: (id, updates) =>
        set((state) => ({
          reminders: state.reminders.map((reminder) =>
            reminder.id === id ? normalizeReminder({ ...reminder, ...updates }) : reminder
          ),
        })),
      removeReminder: (id) =>
        set((state) => ({
          reminders: state.reminders.filter((reminder) => reminder.id !== id),
        })),

      logActivity: (activity) =>
        set((state) => ({
          activityLogs: [...state.activityLogs.slice(-999), activity],
        })),

      generateDailySummary: async (date) => {
        const summary = await buildDailySummary(get(), date);
        set((state) => ({
          dailySummary: summary,
          summaryRecords: mergeSummaryByDate(state.summaryRecords, summary),
        }));
        return summary;
      },

      generateScheduledDailySummary: async (date) => {
        const targetDate = normalizeSummaryTargetDate(date);
        const targetDateKey = toDateKey(targetDate);
        if (get().lastAutoSummaryDate === targetDateKey) {
          return null;
        }

        const summary = await buildDailySummary(get(), targetDate);
        set((state) => ({
          dailySummary: summary,
          summaryRecords: mergeSummaryByDate(state.summaryRecords, summary),
          lastAutoSummaryDate: targetDateKey,
        }));
        return summary;
      },

      deleteSummaryRecord: (id) =>
        set((state) => {
          const nextRecords = state.summaryRecords.filter((summary) => summary.id !== id);
          return {
            summaryRecords: nextRecords,
            dailySummary: state.dailySummary?.id === id ? nextRecords[0] ?? null : state.dailySummary,
          };
        }),

      clearOldLogs: () => {
        const oneWeekAgo = Date.now() - 7 * 24 * 60 * 60 * 1000;
        set((state) => ({
          activityLogs: state.activityLogs.filter((log) => log.timestamp > oneWeekAgo),
        }));
      },

      updatePrivacySettings: (settings) => {
        if (typeof settings.screenTrackingEnabled === 'boolean') {
          void window.electronAPI?.setAppUsageTrackingEnabled(settings.screenTrackingEnabled);
        }

        set((state) => ({
          privacySettings: { ...state.privacySettings, ...settings },
        }));
      },

      updateAppearanceStyle: (appStyle) => {
        set((state) => ({
          appearanceSettings: { ...state.appearanceSettings, appStyle },
        }));
      },

      updateModelSettings: (settings) => {
        set((state) => ({
          modelSettings: {
            ...state.modelSettings,
            ...settings,
            providers: settings.providers ?? state.modelSettings.providers,
          },
        }));
      },
    }),
    {
      name: 'byme-storage-v4',
      partialize: (state) => ({
        stickyNotes: state.stickyNotes,
        todos: state.todos,
        reminders: state.reminders,
        dailySummary: state.dailySummary,
        summaryRecords: state.summaryRecords,
        lastAutoSummaryDate: state.lastAutoSummaryDate,
        privacySettings: state.privacySettings,
        appearanceSettings: state.appearanceSettings,
        modelSettings: state.modelSettings,
      }),
      migrate: (persistedState) => {
        const state = persistedState as PersistedStore;
        const summaryRecords = dedupeSummaryRecords(state.summaryRecords ?? (state.dailySummary ? [state.dailySummary] : []));
        return {
          stickyNotes: state.stickyNotes ?? [],
          todos: state.todos?.map(normalizeTodo) ?? [],
          reminders: state.reminders?.map(normalizeReminder) ?? [],
          dailySummary: state.dailySummary ? normalizeSummary(state.dailySummary) : summaryRecords[0] ?? null,
          summaryRecords,
          lastAutoSummaryDate: state.lastAutoSummaryDate ?? null,
          privacySettings: { ...DEFAULT_PRIVACY_SETTINGS, ...state.privacySettings },
          appearanceSettings: { ...DEFAULT_APPEARANCE_SETTINGS, ...state.appearanceSettings },
          modelSettings: {
            ...DEFAULT_MODEL_SETTINGS,
            ...state.modelSettings,
            providers: {
              ...DEFAULT_MODEL_SETTINGS.providers,
              ...(state.modelSettings?.providers ?? {}),
            },
          },
        };
      },
      version: 13,
    }
  )
);
