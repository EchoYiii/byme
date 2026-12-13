import { Suspense, lazy, useEffect, useState } from 'react';
import type { PointerEvent as ReactPointerEvent } from 'react';
import { TAB_DEFINITIONS, type TabType } from './constants/app';
import PetWindow from './components/PetWindow';
import DesktopWidgetWindow from './components/DesktopWidgetWindow';
import ReminderWatcher from './components/ReminderWatcher';
import { useLingXiStore } from './store/lingxiStore';
import { recordOperationHistory } from './utils/history';
import { syncDailySummaryToObsidian } from './utils/obsidianDailySummary';
import type { DesktopWidgetType, WindowBounds } from './types';

const panelLoaders = {
  todos: lazy(() => import('./components/TodoPanel')),
  notes: lazy(() => import('./components/NotesPanel')),
  reminders: lazy(() => import('./components/RemindersPanel')),
  summary: lazy(() => import('./components/SummaryPanel')),
} satisfies Record<TabType, React.LazyExoticComponent<() => JSX.Element>>;

const SettingsPanel = lazy(() => import('./components/SettingsPanel'));

type OverlayType = 'settings';
type ResizeDirection = 'n' | 'e' | 's' | 'w' | 'ne' | 'nw' | 'se' | 'sw';
type WindowMode = { kind: 'main' } | { kind: 'pet' } | { kind: 'widget'; type: DesktopWidgetType };

const MAIN_PANEL_MIN_WIDTH = 320;
const MAIN_PANEL_MIN_HEIGHT = 420;
const RESIZE_DIRECTIONS: ResizeDirection[] = ['n', 'e', 's', 'w', 'ne', 'nw', 'se', 'sw'];
const AUTO_SUMMARY_HOUR = 23;
const AUTO_SUMMARY_MINUTE = 59;
const DESKTOP_WIDGET_TYPES: DesktopWidgetType[] = ['todos', 'notes', 'reminders'];

function getWindowModeFromHash(hash = window.location.hash): WindowMode {
  if (hash === '#/pet') {
    return { kind: 'pet' };
  }

  const widgetMatch = hash.match(/^#\/widget\/([^/?#]+)/);
  const widgetType = widgetMatch?.[1];
  if (DESKTOP_WIDGET_TYPES.includes(widgetType as DesktopWidgetType)) {
    return { kind: 'widget', type: widgetType as DesktopWidgetType };
  }

  return { kind: 'main' };
}

function getResizedBounds(
  direction: ResizeDirection,
  startBounds: WindowBounds,
  deltaX: number,
  deltaY: number
): WindowBounds {
  const nextBounds = { ...startBounds };

  if (direction.includes('e')) {
    nextBounds.width = Math.max(MAIN_PANEL_MIN_WIDTH, startBounds.width + deltaX);
  }

  if (direction.includes('s')) {
    nextBounds.height = Math.max(MAIN_PANEL_MIN_HEIGHT, startBounds.height + deltaY);
  }

  if (direction.includes('w')) {
    nextBounds.width = Math.max(MAIN_PANEL_MIN_WIDTH, startBounds.width - deltaX);
    nextBounds.x = startBounds.x + (startBounds.width - nextBounds.width);
  }

  if (direction.includes('n')) {
    nextBounds.height = Math.max(MAIN_PANEL_MIN_HEIGHT, startBounds.height - deltaY);
    nextBounds.y = startBounds.y + (startBounds.height - nextBounds.height);
  }

  return {
    x: Math.round(nextBounds.x),
    y: Math.round(nextBounds.y),
    width: Math.round(nextBounds.width),
    height: Math.round(nextBounds.height),
  };
}

function toDateKey(date: Date) {
  const year = date.getFullYear();
  const month = `${date.getMonth() + 1}`.padStart(2, '0');
  const day = `${date.getDate()}`.padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function getNextAutoSummaryTime(now = new Date()) {
  const target = new Date(now);
  target.setHours(AUTO_SUMMARY_HOUR, AUTO_SUMMARY_MINUTE, 0, 0);

  if (
    now.getHours() === AUTO_SUMMARY_HOUR &&
    now.getMinutes() === AUTO_SUMMARY_MINUTE &&
    now.getTime() >= target.getTime()
  ) {
    return now;
  }

  if (target.getTime() <= now.getTime()) {
    target.setDate(target.getDate() + 1);
  }

  return target;
}

function MainApp() {
  const [activeTab, setActiveTab] = useState<TabType>('todos');
  const [activeOverlay, setActiveOverlay] = useState<OverlayType | null>(null);
  const { updateTimeSlot, privacySettings, appearanceSettings, generateScheduledDailySummary } = useLingXiStore();
  const ActivePanel = panelLoaders[activeTab];

  useEffect(() => {
    updateTimeSlot();
    const interval = window.setInterval(updateTimeSlot, 60000);
    return () => window.clearInterval(interval);
  }, [updateTimeSlot]);

  useEffect(() => {
    void window.electronAPI?.setAppUsageTrackingEnabled(privacySettings.screenTrackingEnabled);
  }, [privacySettings.screenTrackingEnabled]);

  useEffect(() => {
    let timeoutId: number | undefined;
    let cancelled = false;

    const scheduleNextSummary = () => {
      const targetTime = getNextAutoSummaryTime();
      const targetDateKey = toDateKey(targetTime);
      const delayMs = Math.max(0, targetTime.getTime() - Date.now());

      timeoutId = window.setTimeout(() => {
        void (async () => {
          try {
            const summary = await generateScheduledDailySummary(targetDateKey);
            if (summary) {
              const syncResult = await syncDailySummaryToObsidian(summary);
              await recordOperationHistory({
                action: 'daily_summary_auto_generated',
                scope: 'summary',
                targetType: 'daily-summary',
                targetId: summary.id,
                details: {
                  date: summary.date,
                  scheduledAt: '23:59',
                  obsidianSyncOk: syncResult.ok,
                  obsidianPath: syncResult.path,
                  obsidianSyncReason: syncResult.reason,
                },
              });

              if (!syncResult.ok) {
                console.warn('[summary] Failed to sync auto-generated daily summary to Obsidian.', syncResult.reason);
                await recordOperationHistory({
                  action: 'daily_summary_obsidian_sync_failed',
                  scope: 'summary',
                  targetType: 'daily-summary',
                  targetId: summary.id,
                  details: { date: summary.date, reason: syncResult.reason },
                });
              }
            }
          } catch (error) {
            console.warn('[summary] Failed to auto-generate daily summary.', error);
            await recordOperationHistory({
              action: 'daily_summary_auto_generate_failed',
              scope: 'summary',
              targetType: 'daily-summary',
              details: { date: targetDateKey, reason: error instanceof Error ? error.message : String(error) },
            });
          } finally {
            if (!cancelled) {
              scheduleNextSummary();
            }
          }
        })();
      }, delayMs);
    };

    scheduleNextSummary();

    return () => {
      cancelled = true;
      if (timeoutId !== undefined) {
        window.clearTimeout(timeoutId);
      }
    };
  }, [generateScheduledDailySummary]);

  useEffect(() => {
    if (!window.electronAPI) return;

    const unsubSummary = window.electronAPI.onShowSummary(() => setActiveTab('summary'));
    const unsubSettings = window.electronAPI.onShowSettings(() => setActiveOverlay('settings'));
    const unsubAbout = window.electronAPI.onShowAbout(() => setActiveOverlay('settings'));
    const unsubReminders = window.electronAPI.onShowReminders(() => {
      setActiveOverlay(null);
      setActiveTab('reminders');
    });
    const unsubShowTab = window.electronAPI.onShowTab((tab) => {
      if (DESKTOP_WIDGET_TYPES.includes(tab)) {
        setActiveOverlay(null);
        setActiveTab(tab);
      }
    });

    return () => {
      unsubSummary();
      unsubSettings();
      unsubAbout();
      unsubReminders();
      unsubShowTab();
    };
  }, []);

  useEffect(() => {
    const activeTabLabel = TAB_DEFINITIONS.find((tab) => tab.id === activeTab)?.label ?? activeTab;
    void recordOperationHistory({
      action: 'tab_switched',
      scope: 'main-panel',
      targetType: 'tab',
      targetId: activeTab,
      details: { label: activeTabLabel },
    });
  }, [activeTab]);

  const handleClose = async () => {
    await recordOperationHistory({
      action: 'main_panel_close_clicked',
      scope: 'main-panel',
      targetType: 'main-window',
    });
    await window.electronAPI?.hideWindow();
  };

  const handleOpenOverlay = async (overlay: OverlayType) => {
    setActiveOverlay(overlay);
    await recordOperationHistory({
      action: `${overlay}_opened`,
      scope: 'main-panel',
      targetType: overlay,
    });
  };

  const handleCloseOverlay = async () => {
    if (!activeOverlay) return;

    const closingOverlay = activeOverlay;
    setActiveOverlay(null);
    await recordOperationHistory({
      action: `${closingOverlay}_closed`,
      scope: 'main-panel',
      targetType: closingOverlay,
    });
  };


  const handleResizePointerDown = async (
    event: ReactPointerEvent<HTMLDivElement>,
    direction: ResizeDirection
  ) => {
    if (!window.electronAPI?.getMainWindowBounds || !window.electronAPI.resizeMainWindow) {
      return;
    }

    event.preventDefault();
    event.stopPropagation();

    const startPointer = { x: event.screenX, y: event.screenY };
    const startBounds = await window.electronAPI.getMainWindowBounds();
    if (!startBounds) return;

    document.body.classList.add('is-resizing-panel');

    const handlePointerMove = (moveEvent: PointerEvent) => {
      const nextBounds = getResizedBounds(
        direction,
        startBounds,
        moveEvent.screenX - startPointer.x,
        moveEvent.screenY - startPointer.y
      );
      void window.electronAPI?.resizeMainWindow(nextBounds);
    };

    const handlePointerUp = () => {
      document.body.classList.remove('is-resizing-panel');
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerup', handlePointerUp);
      window.removeEventListener('pointercancel', handlePointerUp);
    };

    window.addEventListener('pointermove', handlePointerMove);
    window.addEventListener('pointerup', handlePointerUp);
    window.addEventListener('pointercancel', handlePointerUp);
  };

  return (
    <div className="app-container" data-style={appearanceSettings.appStyle}>
      <div className="panel-resize-handles" aria-hidden="true">
        {RESIZE_DIRECTIONS.map((direction) => (
          <div
            key={direction}
            className={`panel-resize-handle panel-resize-handle-${direction}`}
            onPointerDown={(event) => void handleResizePointerDown(event, direction)}
          />
        ))}
      </div>

      <ReminderWatcher />

      <div className="header">
        <div className="brand-lockup" aria-label="ByMe">
          <span className="brand-mark" aria-hidden="true">B</span>
          <div>
            <span className="header-title">ByMe</span>
            <span className="header-kicker">灵感停靠站</span>
          </div>
        </div>
        <div className="header-actions">
          <button className="icon-btn settings-btn" onClick={() => void handleOpenOverlay('settings')} title="打开设置" aria-label="打开设置">
            <svg
              width="16"
              height="16"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.9"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path d="M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z" />
              <circle cx="12" cy="12" r="3" />
            </svg>
          </button>
          <button className="icon-btn" onClick={handleClose} title="隐藏面板" aria-label="隐藏面板">
            <svg width="16" height="16" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true">
              <path d="M4.646 4.646a.5.5 0 0 1 .708 0L8 7.293l2.646-2.647a.5.5 0 0 1 .708.708L8.707 8l2.647 2.646a.5.5 0 0 1-.708.708L8 8.707l-2.646 2.647a.5.5 0 0 1-.708-.708L7.293 8 4.646 5.354a.5.5 0 0 1 0-.708z" />
            </svg>
          </button>
        </div>
      </div>

      <div className="tabs" role="tablist" aria-label="功能导航">
        {TAB_DEFINITIONS.map((tab) => (
          <button
            key={tab.id}
            className={`tab ${activeTab === tab.id ? 'active' : ''}`}
            onClick={() => setActiveTab(tab.id)}
            role="tab"
            aria-selected={activeTab === tab.id}
          >
            {tab.label}
          </button>
        ))}
      </div>

      <div className="main-content">
        <Suspense fallback={<div className="panel-loading">正在加载面板...</div>}>
          <ActivePanel />
        </Suspense>
      </div>

      {activeOverlay && (
        <div className="settings-overlay" role="dialog" aria-modal="true" aria-label="设置面板">
          <div className="settings-backdrop" onClick={() => void handleCloseOverlay()} />
          <div className="settings-sheet">
            <div className="settings-sheet-header">
              <div>
                <div className="settings-sheet-title">设置</div>
                <div className="settings-sheet-subtitle">精灵状态、桌面气泡、外观、模型与隐私</div>
              </div>
              <button className="icon-btn" onClick={() => void handleCloseOverlay()} title="关闭设置" aria-label="关闭设置">
                <svg width="16" height="16" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true">
                  <path d="M4.646 4.646a.5.5 0 0 1 .708 0L8 7.293l2.646-2.647a.5.5 0 0 1 .708.708L8.707 8l2.647 2.646a.5.5 0 0 1-.708.708L8 8.707l-2.646 2.647a.5.5 0 0 1-.708-.708L7.293 8 4.646 5.354a.5.5 0 0 1 0-.708z" />
                </svg>
              </button>
            </div>
            <div className="settings-sheet-body">
              <Suspense fallback={<div className="panel-loading">正在加载设置...</div>}>
                <SettingsPanel />
              </Suspense>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function App() {
  const [windowMode, setWindowMode] = useState<WindowMode>(() => getWindowModeFromHash());

  useEffect(() => {
    const syncWindowMode = () => setWindowMode(getWindowModeFromHash());
    window.addEventListener('hashchange', syncWindowMode);
    return () => window.removeEventListener('hashchange', syncWindowMode);
  }, []);

  if (windowMode.kind === 'pet') {
    return <PetWindow />;
  }

  if (windowMode.kind === 'widget') {
    return <DesktopWidgetWindow type={windowMode.type} />;
  }

  return <MainApp />;
}

export default App;
