import { useState } from 'react';
import { COUNTDOWN_PRESETS, REMINDER_TYPES } from '../constants/app';
import { useLingXiStore } from '../store/lingxiStore';
import { formatLocalDateTime, formatTimeUntil, nextClockTimeTimestamp } from '../utils/date';
import { recordEditHistory, recordOperationHistory } from '../utils/history';
import { createId } from '../utils/ids';
import DesktopWidgetLauncher from './common/DesktopWidgetLauncher';
import OptionButton from './common/OptionButton';
import type { Reminder, ReminderType } from '../types';

const DEFAULT_COUNTDOWN_MINUTES = 90;
const DEFAULT_REMINDER_DELAY_MS = 60 * 60 * 1000;
const SNOOZE_MS = 10 * 60 * 1000;

function resolveReminderTime(type: ReminderType, timeValue: string, countdownMinutes: number): number {
  if (type === 'countdown') {
    return Date.now() + countdownMinutes * 60 * 1000;
  }

  if (timeValue) {
    return nextClockTimeTimestamp(timeValue);
  }

  return Date.now() + DEFAULT_REMINDER_DELAY_MS;
}

function ReminderIcon({ type }: { type: ReminderType }) {
  if (type === 'countdown') return <>🍅 </>;
  if (type === 'meeting') return <>📅 </>;
  return null;
}

function RemindersPanel() {
  const { reminders, addReminder, updateReminder, removeReminder } = useLingXiStore();
  const [newTitle, setNewTitle] = useState('');
  const [newTime, setNewTime] = useState('');
  const [reminderType, setReminderType] = useState<ReminderType>('custom');
  const [countdownMinutes, setCountdownMinutes] = useState(DEFAULT_COUNTDOWN_MINUTES);

  const handleAddReminder = () => {
    const title = newTitle.trim();
    if (!title) return;

    const reminder: Reminder = {
      id: createId('reminder'),
      title,
      time: resolveReminderTime(reminderType, newTime, countdownMinutes),
      type: reminderType,
      status: 'active',
    };

    addReminder(reminder);
    void recordEditHistory({
      entityType: 'reminder',
      entityId: reminder.id,
      action: 'create',
      after: reminder,
      metadata: { type: reminder.type },
    });
    void recordOperationHistory({
      action: 'reminder_created',
      scope: 'reminders',
      targetType: 'reminder',
      targetId: reminder.id,
      details: { title: reminder.title, type: reminder.type, time: reminder.time },
    });

    setNewTitle('');
    setNewTime('');

    if (!window.electronAPI?.showReminderNotification && typeof Notification !== 'undefined' && Notification.permission === 'default') {
      void Notification.requestPermission();
    }
  };

  const handleSnoozeReminder = (reminder: Reminder) => {
    const updatedReminder: Reminder = { ...reminder, time: reminder.time + SNOOZE_MS, status: 'active' };
    updateReminder(reminder.id, { time: reminder.time + SNOOZE_MS, status: 'active' });
    void recordEditHistory({
      entityType: 'reminder',
      entityId: reminder.id,
      action: 'update',
      before: reminder,
      after: updatedReminder,
      metadata: { changedFields: ['time', 'status'] },
    });
    void recordOperationHistory({
      action: 'reminder_snoozed',
      scope: 'reminders',
      targetType: 'reminder',
      targetId: reminder.id,
      details: { previousTime: reminder.time, nextTime: updatedReminder.time },
    });
  };

  const handleDismissReminder = (reminder: Reminder) => {
    const updatedReminder: Reminder = { ...reminder, status: 'dismissed' };
    updateReminder(reminder.id, { status: 'dismissed' });
    void recordEditHistory({
      entityType: 'reminder',
      entityId: reminder.id,
      action: 'update',
      before: reminder,
      after: updatedReminder,
      metadata: { changedFields: ['status'] },
    });
    void recordOperationHistory({
      action: 'reminder_dismissed',
      scope: 'reminders',
      targetType: 'reminder',
      targetId: reminder.id,
      details: { title: reminder.title },
    });
  };

  const handleRemoveReminder = (reminder: Reminder) => {
    removeReminder(reminder.id);
    void recordEditHistory({
      entityType: 'reminder',
      entityId: reminder.id,
      action: 'delete',
      before: reminder,
      metadata: { title: reminder.title, type: reminder.type },
    });
    void recordOperationHistory({
      action: 'reminder_deleted',
      scope: 'reminders',
      targetType: 'reminder',
      targetId: reminder.id,
      details: { title: reminder.title, type: reminder.type },
    });
  };

  return (
    <div className="panel-body">
      <DesktopWidgetLauncher type="reminders" />

      <div className="card section-card reminder-compose">
        <div className="card-title">设置提醒</div>

        <div className="reminder-form-block">
          <div className="card-item-label">提醒类型</div>
          <div className="reminder-type-grid">
            {REMINDER_TYPES.map((type) => (
              <OptionButton
                key={type.id}
                active={reminderType === type.id}
                className="reminder-type-option"
                onClick={() => setReminderType(type.id)}
              >
                {type.label}
              </OptionButton>
            ))}
          </div>
        </div>

        <div className="reminder-form-block">
          <label className="card-item-label" htmlFor="reminder-title-input">
            提醒内容
          </label>
          <input
            id="reminder-title-input"
            type="text"
            className="input"
            placeholder="例如：喝水、开会、给客户回消息"
            value={newTitle}
            onChange={(event) => setNewTitle(event.target.value)}
          />
        </div>

        {reminderType === 'countdown' ? (
          <div className="reminder-form-block">
            <div className="card-item-label">专注时长</div>
            <div className="reminder-preset-grid">
              {COUNTDOWN_PRESETS.map((minutes) => (
                <OptionButton
                  key={minutes}
                  active={countdownMinutes === minutes}
                  className="reminder-preset-option"
                  onClick={() => setCountdownMinutes(minutes)}
                >
                  {minutes} 分钟
                </OptionButton>
              ))}
            </div>
            {countdownMinutes === DEFAULT_COUNTDOWN_MINUTES && (
              <p className="warning-tip">已经连续专注 90 分钟的话，建议顺手安排一个短休息。</p>
            )}
          </div>
        ) : (
          <div className="reminder-form-block">
            <label className="card-item-label" htmlFor="reminder-time-input">
              提醒时间
            </label>
            <input
              id="reminder-time-input"
              type="time"
              className="input reminder-time-input"
              value={newTime}
              onChange={(event) => setNewTime(event.target.value)}
            />
            <p className="muted-text tiny-text">不填时间时，将默认 1 小时后提醒。</p>
          </div>
        )}

        <div className="reminder-submit-stack">
          <button className="btn btn-primary full-width" onClick={handleAddReminder}>
            添加提醒
          </button>
        </div>
      </div>

      <div className="stack-list">
        {reminders.length === 0 ? (
          <div className="empty-state">
            <div className="empty-state-icon">⏰</div>
            <p>还没有提醒</p>
            <p className="empty-state-tip">先加一个提醒，别让重要的事情从手边溜走。</p>
          </div>
        ) : (
          reminders.map((reminder) => (
            <div key={reminder.id} className="card reminder-card">
              <div className="reminder-header">
                <div>
                  <div className="reminder-title">
                    <ReminderIcon type={reminder.type} />
                    {reminder.title}
                  </div>
                  <div className="muted-text">{formatLocalDateTime(reminder.time)}</div>
                </div>
                <span className={`badge ${reminder.status === 'triggered' ? 'badge-warning' : 'badge-success'}`}>
                  {reminder.status === 'triggered' ? '已触发' : formatTimeUntil(reminder.time)}
                </span>
              </div>

              <div className="reminder-actions">
                {reminder.status !== 'dismissed' && (
                  <>
                    <button className="btn btn-secondary compact-btn" onClick={() => handleSnoozeReminder(reminder)}>
                      稍后 10 分钟
                    </button>
                    <button className="btn btn-secondary compact-btn" onClick={() => handleDismissReminder(reminder)}>
                      完成
                    </button>
                  </>
                )}

                <button className="icon-btn push-right" onClick={() => handleRemoveReminder(reminder)} title="删除提醒" aria-label="删除提醒">
                  ×
                </button>
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
}

export default RemindersPanel;
