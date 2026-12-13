import { useCallback, useEffect } from 'react';
import { useLingXiStore } from '../store/lingxiStore';
import { recordEditHistory, recordOperationHistory } from '../utils/history';
import type { Reminder } from '../types';

function ReminderWatcher() {
  const { reminders, updateReminder, setMood } = useLingXiStore();

  const triggerReminder = useCallback(
    (reminder: Reminder) => {
      if (reminder.type === 'meeting') {
        setMood('anxious');
      } else if (reminder.type === 'countdown') {
        setMood('tired');
      }

      if (window.electronAPI?.showReminderNotification) {
        void window.electronAPI
          .showReminderNotification({
            id: reminder.id,
            title: 'ByMe \u63d0\u9192',
            body: reminder.title,
            type: reminder.type,
          })
          .catch((error: unknown) => {
            void recordOperationHistory({
              action: 'reminder_native_notification_failed',
              scope: 'reminders',
              targetType: 'notification',
              targetId: reminder.id,
              details: {
                reason: error instanceof Error ? error.message : String(error),
                title: reminder.title,
                type: reminder.type,
              },
            });
          });
        return;
      }

      if (typeof Notification !== 'undefined' && Notification.permission === 'granted') {
        new Notification('ByMe \u63d0\u9192', {
          body: reminder.title,
          tag: `byme-reminder-${reminder.id}`,
          requireInteraction: true,
        });
        void recordOperationHistory({
          action: 'reminder_web_notification_shown',
          scope: 'reminders',
          targetType: 'notification',
          targetId: reminder.id,
          details: { title: reminder.title, type: reminder.type },
        });
      } else {
        void recordOperationHistory({
          action: 'reminder_web_notification_failed',
          scope: 'reminders',
          targetType: 'notification',
          targetId: reminder.id,
          details: {
            reason: typeof Notification === 'undefined' ? 'Web Notification API is unavailable.' : Notification.permission,
            title: reminder.title,
            type: reminder.type,
          },
        });
      }
    },
    [setMood]
  );

  useEffect(() => {
    const checkReminders = () => {
      const now = Date.now();
      reminders.forEach((reminder) => {
        if (reminder.status !== 'active' || reminder.time > now) return;

        const triggeredReminder: Reminder = { ...reminder, status: 'triggered' };
        updateReminder(reminder.id, { status: 'triggered' });
        void recordEditHistory({
          entityType: 'reminder',
          entityId: reminder.id,
          action: 'update',
          before: reminder,
          after: triggeredReminder,
          metadata: { changedFields: ['status'] },
        });
        void recordOperationHistory({
          action: 'reminder_triggered',
          scope: 'reminders',
          targetType: 'reminder',
          targetId: reminder.id,
          details: { title: reminder.title, type: reminder.type },
        });
        triggerReminder(reminder);
      });
    };

    checkReminders();
    const timer = window.setInterval(checkReminders, 1000);
    return () => window.clearInterval(timer);
  }, [reminders, triggerReminder, updateReminder]);

  return null;
}

export default ReminderWatcher;
