export interface ElectronAPI {
  hideWindow: () => Promise<void>;
  showMainWindow: () => Promise<void>;
  showMainWindowTab: (tab: DesktopWidgetType) => Promise<DesktopWidgetResult>;
  getMainWindowBounds: () => Promise<WindowBounds | null>;
  resizeMainWindow: (bounds: WindowBounds) => Promise<WindowBounds | null>;
  showDesktopWidget: (type: DesktopWidgetType) => Promise<DesktopWidgetResult>;
  closeDesktopWidget: (type: DesktopWidgetType) => Promise<DesktopWidgetResult>;
  getAppPath: () => Promise<string>;
  getPetPosition: () => Promise<[number, number]>;
  movePet: (x: number, y: number) => Promise<void>;
  setPetBubbleVisible: (visible: boolean) => Promise<boolean>;
  setModelApiKey: (key: string) => Promise<boolean>;
  hasModelApiKey: () => Promise<boolean>;
  showReminderNotification: (input: ReminderNotificationInput) => Promise<ReminderNotificationResult>;
  recordEditHistory: (input: EditHistoryInput) => Promise<EditHistoryRecord>;
  recordOperationHistory: (input: OperationRecordInput) => Promise<OperationRecord>;
  listEditHistory: (query?: EditHistoryQuery) => Promise<EditHistoryRecord[]>;
  listOperationHistory: (query?: OperationHistoryQuery) => Promise<OperationRecord[]>;
  getDailyAppUsage: (date?: string) => Promise<DailyAppUsage | null>;
  setAppUsageTrackingEnabled: (enabled: boolean) => Promise<boolean>;
  generateModelContent: (input: ModelContentRequest) => Promise<ModelContentResult>;
  writeObsidianFile: (input: ObsidianFileInput) => Promise<ObsidianFileResult>;
  onShowSummary: (callback: () => void) => () => void;
  onShowSettings: (callback: () => void) => () => void;
  onShowAbout: (callback: () => void) => () => void;
  onShowReminders: (callback: () => void) => () => void;
  onShowTab: (callback: (tab: DesktopWidgetType) => void) => () => void;
  onPetClicked: (callback: () => void) => () => void;
  sendPetClicked: () => void;
  sendPetDragStart: () => void;
  sendPetDragEnd: (x: number, y: number) => void;
}

export interface WindowBounds {
  x: number;
  y: number;
  width: number;
  height: number;
}

export type DesktopWidgetType = 'todos' | 'notes' | 'reminders';

export interface DesktopWidgetResult {
  ok: boolean;
  reason?: string;
}

declare global {
  interface Window {
    electronAPI?: ElectronAPI;
  }
}

export type WorkState = 'working' | 'resting' | 'meeting' | 'overtime' | 'idle';

export type MoodState = 'focused' | 'anxious' | 'tired' | 'relaxed';

export interface StickyNote {
  id: string;
  content: string;
  color: string;
  tags: string[];
  position: { x: number; y: number };
  isPinned: boolean;
  createdAt: number;
  updatedAt?: number;
  relatedToSummary: boolean;
}

export type TodoPriority = 'low' | 'medium' | 'high';

export interface TodoItem {
  id: string;
  title: string;
  note?: string;
  priority: TodoPriority;
  completed: boolean;
  createdAt: number;
  completedAt?: number;
}

export type ReminderType = 'countdown' | 'meeting' | 'custom';

export type ReminderStatus = 'active' | 'triggered' | 'dismissed';

export type ReminderTime = number;

export interface Reminder {
  id: string;
  title: string;
  time: ReminderTime;
  type: ReminderType;
  status: ReminderStatus;
}

export interface ReminderNotificationInput {
  id: string;
  title: string;
  body: string;
  type: ReminderType;
}

export interface ReminderNotificationResult {
  ok: boolean;
  supported: boolean;
  reason?: string;
}

export interface ObsidianFileInput {
  folderPath?: string;
  filename: string;
  content: string;
}

export interface ObsidianFileResult {
  ok: boolean;
  path?: string;
  reason?: string;
}

export interface ActivityLog {
  timestamp: number;
  appName: string;
  windowTitle: string;
  category: WorkCategory;
}

export type WorkCategory =
  | 'development'
  | 'design'
  | 'meeting'
  | 'communication'
  | 'browsing'
  | 'document'
  | 'other';

export interface DailySummary {
  id: string;
  date: string;
  totalWorkTime: number;
  efficientTimeSlot: string;
  meetingTime: number;
  topProjects: string[];
  activityDistribution?: ActivityDistributionItem[];
  accomplishments: string[];
  tomorrowPriority: string[];
  appUsage: AppUsageSummary[];
  mainOperations: string[];
  dailyRecords: DailyRecordItem[];
  activityLogCount: number;
  windowActivityCount: number;
  generatedAt: number;
  companionMessage?: string;
  modelOutputProvider?: string;
}

export interface ActivityDistributionItem {
  category: WorkCategory;
  durationMs: number;
  percentage: number;
  appNames: string[];
  highlights: string[];
  signalCount: number;
}

export type DailyRecordType = 'note' | 'todo' | 'reminder';

export interface DailyRecordItem {
  id: string;
  type: DailyRecordType;
  title: string;
  content?: string;
  status?: string;
  tags?: string[];
  timestamp: number;
  source: 'current' | 'history';
}

export interface AppWindowActivity {
  title: string;
  durationMs: number;
  count: number;
  lastSeenAt: number;
}

export interface AppUsageSummary {
  appName: string;
  processName: string;
  durationMs: number;
  mainOperations: AppWindowActivity[];
}

export interface DailyAppUsage {
  date: string;
  generatedAt: number;
  totalDurationMs: number;
  sampleIntervalMs: number;
  apps: AppUsageSummary[];
}

export interface WeatherInfo {
  condition: 'sunny' | 'cloudy' | 'rainy' | 'snowy' | 'night';
  temperature?: number;
}

export type TimeSlot = 'morning' | 'afternoon' | 'evening' | 'night';
export type AppStyle = 'classic' | 'sciFi' | 'forest' | 'sunset' | 'ink';

export interface SpiritState {
  workState: WorkState;
  mood: MoodState;
  weather: WeatherInfo;
  timeSlot: TimeSlot;
}

export interface AppearanceSettings {
  appStyle: AppStyle;
}

export type ModelReasoningEffort = 'minimal' | 'low' | 'medium' | 'high';
export type ModelWireApi = 'responses';
export type ModelAuthMethod = 'apikey';

export interface ModelProviderConfig {
  name: string;
  wireApi: ModelWireApi;
  baseUrl: string;
  requiresOpenAiAuth: boolean;
}

export interface ModelCallSettings {
  enabled: boolean;
  model: string;
  modelReasoningEffort: ModelReasoningEffort;
  disableResponseStorage: boolean;
  modelProvider: string;
  preferredAuthMethod: ModelAuthMethod;
  providers: Record<string, ModelProviderConfig>;
}

export interface ModelContentRequest {
  settings: ModelCallSettings;
  instructions: string;
  input: string;
}

export interface ModelContentResult {
  ok: boolean;
  text?: string;
  reason?: string;
}

export interface PrivacySettings {
  screenTrackingEnabled: boolean;
  cloudSyncEnabled: boolean;
  blockedApps: string[];
  blockedTimeRanges: { start: string; end: string }[];
  showWhatSpiritSees: boolean;
}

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

