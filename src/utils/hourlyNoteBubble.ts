import type { StickyNote } from '../types';

export type HourlyNoteBubble = {
  content: string;
  noteId: string;
  noteColor: string;
};

export const HOURLY_NOTE_POPUP_LAST_HOUR_KEY = 'byme-hourly-note-bubble:last-hour';
export const HOURLY_NOTE_POPUP_LAST_NOTE_KEY = 'byme-hourly-note-bubble:last-note';
// 气泡开关放在独立的 localStorage 键里：设置面板与桌面精灵是不同窗口，
// 用共享存储作为唯一状态源，避免各窗口 zustand 实例不同步。
export const HOURLY_NOTE_BUBBLE_ENABLED_KEY = 'byme-hourly-note-bubble:enabled';

/** 默认开启：只有显式存过 '0' 才算关闭。 */
export function isHourlyNoteBubbleEnabled() {
  return window.localStorage.getItem(HOURLY_NOTE_BUBBLE_ENABLED_KEY) !== '0';
}

export function setHourlyNoteBubbleEnabled(enabled: boolean) {
  window.localStorage.setItem(HOURLY_NOTE_BUBBLE_ENABLED_KEY, enabled ? '1' : '0');
}

export function cleanNoteText(content: string) {
  return content
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/!\[[^\]]*]\([^)]*\)/g, ' ')
    .replace(/\[[^\]]*]\(([^)]*)\)/g, ' ')
    .replace(/^[\s>#*-]+/gm, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export function buildNoteBubbleCandidates(notes: StickyNote[]): HourlyNoteBubble[] {
  return [...notes]
    .sort((a, b) => b.createdAt - a.createdAt)
    .map((note) => ({
      noteId: note.id,
      noteColor: note.color,
      content: cleanNoteText(note.content),
    }))
    .filter((note) => note.content.length > 0)
    .map((note) => ({
      ...note,
      content: note.content.length > 120 ? `${note.content.slice(0, 120)}...` : note.content,
    }));
}

export function pickRandomNoteBubble(candidates: HourlyNoteBubble[]) {
  if (candidates.length <= 1) return candidates[0]!;

  const lastNoteId = window.localStorage.getItem(HOURLY_NOTE_POPUP_LAST_NOTE_KEY);
  const pool = candidates.filter((candidate) => candidate.noteId !== lastNoteId);
  return pool[Math.floor(Math.random() * pool.length)]!;
}

export function getCurrentHourKey(date = new Date()) {
  return `${date.getFullYear()}-${date.getMonth() + 1}-${date.getDate()}-${date.getHours()}`;
}

export function getMsUntilNextHour() {
  const now = new Date();
  const nextHour = new Date(now);
  nextHour.setHours(now.getHours() + 1, 0, 0, 0);
  return nextHour.getTime() - now.getTime();
}
