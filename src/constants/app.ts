import type { MoodState, WorkCategory, WorkState } from '../types';

export const APP_NAME = 'ByMe';
export const APP_VERSION = '1.0.1';

export const TAB_DEFINITIONS = [
  { id: 'todos', label: 'ToDo' },
  { id: 'notes', label: '便签' },
  { id: 'reminders', label: '提醒' },
  { id: 'summary', label: '日历' },
] as const;

export type TabType = (typeof TAB_DEFINITIONS)[number]['id'];

export const WORK_STATES: WorkState[] = ['working', 'resting', 'meeting', 'overtime', 'idle'];
export const MOOD_STATES: MoodState[] = ['focused', 'anxious', 'tired', 'relaxed'];

export const WORK_STATE_LABELS: Record<WorkState, string> = {
  working: '工作中',
  resting: '休息中',
  meeting: '会议中',
  overtime: '加班中',
  idle: '待机中',
};

export const MOOD_LABELS: Record<MoodState, string> = {
  focused: '专注认真',
  anxious: '有些焦虑',
  tired: '需要休息',
  relaxed: '轻松自在',
};

export const TIME_SLOT_LABELS = {
  morning: '上午',
  afternoon: '下午',
  evening: '傍晚',
  night: '深夜',
} as const;

export const WEATHER_LABELS = {
  sunny: '晴',
  cloudy: '多云',
  rainy: '雨天',
  snowy: '雪天',
  night: '夜间',
} as const;

export const NOTE_COLORS = [
  { name: '麦穗黄', value: '#FFF1C7' },
  { name: '青瓷绿', value: '#DDF3EA' },
  { name: '海盐蓝', value: '#DCEEFF' },
  { name: '柿子粉', value: '#FFE1D8' },
  { name: '燕麦褐', value: '#F1E7D2' },
  { name: '薄荷雾', value: '#D7F7F0' },
  { name: '杏仁橙', value: '#FFE7BF' },
  { name: '雾霭紫', value: '#E9E1FF' },
  { name: '豆沙粉', value: '#F8D8DC' },
  { name: '松针绿', value: '#E4F1D7' },
  { name: '晨雾灰', value: '#E8ECE8' },
  { name: '月光蓝', value: '#D9E3F7' },
] as const;

export const REMINDER_TYPES = [
  { id: 'custom', label: '自定义提醒' },
  { id: 'countdown', label: '专注倒计时' },
  { id: 'meeting', label: '会议提醒' },
] as const;

export const COUNTDOWN_PRESETS = [25, 45, 60, 90] as const;

export const WORK_CATEGORY_LABELS: Record<WorkCategory, string> = {
  development: '开发',
  design: '设计',
  meeting: '会议',
  communication: '沟通',
  browsing: '浏览',
  document: '文档',
  other: '其他',
};
