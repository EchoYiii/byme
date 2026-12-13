import type { ReminderTime, TimeSlot } from '../types';

export function getTimeSlot(date = new Date()): TimeSlot {
  const hour = date.getHours();
  if (hour >= 5 && hour < 12) return 'morning';
  if (hour >= 12 && hour < 18) return 'afternoon';
  if (hour >= 18 && hour < 22) return 'evening';
  return 'night';
}

export function isSameLocalDay(timestamp: number, date = new Date()): boolean {
  return new Date(timestamp).toDateString() === date.toDateString();
}

export function toTimestamp(value: ReminderTime | Date | string | number): number {
  if (value instanceof Date) return value.getTime();
  if (typeof value === 'number') return value;
  return new Date(value).getTime();
}

export function nextClockTimeTimestamp(timeValue: string, now = new Date()): number {
  const [hours = 0, minutes = 0] = timeValue.split(':').map(Number);
  const target = new Date(now);
  target.setHours(hours, minutes, 0, 0);
  if (target.getTime() <= now.getTime()) {
    target.setDate(target.getDate() + 1);
  }
  return target.getTime();
}

export function formatLocalDateTime(timestamp: ReminderTime): string {
  return new Date(toTimestamp(timestamp)).toLocaleString('zh-CN', {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function formatTimeUntil(timestamp: ReminderTime, now = Date.now()): string {
  const diff = toTimestamp(timestamp) - now;
  if (diff <= 0) return '已触发';

  const minutes = Math.floor(diff / 60000);
  const hours = Math.floor(minutes / 60);
  if (hours > 0) {
    return `${hours}小时${minutes % 60}分钟后`;
  }
  return `${minutes}分钟后`;
}
