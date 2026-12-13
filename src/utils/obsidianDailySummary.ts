import { WORK_CATEGORY_LABELS } from '../constants/app';
import type { ActivityDistributionItem, DailySummary } from '../types';

const OBSIDIAN_DAILY_LOG_FOLDER = 'D:\\Obsidian\\Obsidian\\日志';
const SUMMARY_FILENAME_SUFFIX = ' ByMe 工作日志.md';

interface SummarySignal {
  kind: string;
  title: string;
  source: string;
  durationMs: number;
}

export interface ObsidianSummarySyncResult {
  ok: boolean;
  path?: string;
  reason?: string;
}

function compactText(value: string, maxLength = 120) {
  const text = value.replace(/\s+/g, ' ').trim();
  return text.length > maxLength ? `${text.slice(0, maxLength - 1)}…` : text;
}

function formatDurationFromMs(ms: number) {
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

function formatLocalDateTime(timestamp: number) {
  const date = new Date(timestamp);
  const pad = (value: number) => `${value}`.padStart(2, '0');
  const offsetMinutes = -date.getTimezoneOffset();
  const offsetSign = offsetMinutes >= 0 ? '+' : '-';
  const offsetAbs = Math.abs(offsetMinutes);

  return [
    `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`,
    `T${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`,
    `${offsetSign}${pad(Math.floor(offsetAbs / 60))}:${pad(offsetAbs % 60)}`,
  ].join('');
}

function yamlString(value: string) {
  return `"${value.replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`;
}

function cleanWindowTitle(title: string) {
  return compactText(
    title
      .replace(/\s+-\s+Google Chrome$/i, '')
      .replace(/\s+-\s+Microsoft Edge$/i, '')
      .replace(/\s+-\s+Visual Studio Code$/i, '')
      .replace(/\s+-\s+Obsidian.*$/i, '')
      .replace(/\s+\|\s+.*$/i, '')
      .replace(/^Obsidian[：:]\s*/i, '')
      .trim(),
    110
  );
}

function isLowValueTitle(title: string) {
  const value = title.toLowerCase();
  return [
    'program manager',
    'electron',
    'byme',
    '工作日志',
    '更新今日总结',
    '今日总结',
    '总结生成',
    '总结记录',
    'ai总结',
    'summarypanel',
    'daily_summary',
    'show-summary',
    'settings',
    'devtools',
  ].some((keyword) => value.includes(keyword.toLowerCase()));
}

function getMeaningfulRecords(summary: DailySummary) {
  return summary.dailyRecords.filter((record) => {
    const content = `${record.title} ${record.content ?? ''}`;
    return content.trim() && !isLowValueTitle(content);
  });
}

function getMeaningfulApps(summary: DailySummary) {
  return summary.appUsage
    .map((app) => ({
      ...app,
      mainOperations: app.mainOperations.filter((operation) => !isLowValueTitle(operation.title)),
    }))
    .filter((app) => app.mainOperations.length > 0 && !isLowValueTitle(`${app.appName} ${app.processName}`));
}

function classifySignal(title: string, appName: string) {
  const value = `${title} ${appName}`.toLowerCase();

  if (value.includes('搜索') || value.includes('google search')) return 'search';
  if (value.includes('bilibili') || value.includes('youtube') || value.includes('视频')) return 'video';
  if (value.includes('notion')) return 'notion';
  if (value.includes('obsidian')) return 'obsidian';
  if (/\.(pdf|md|docx?|xlsx?|pptx?)\b/i.test(value)) return 'document';
  if (value.includes('chrome') || value.includes('edge') || value.includes('http')) return 'web';
  return 'operation';
}

function extractSignals(summary: DailySummary) {
  const signals: SummarySignal[] = [];

  for (const app of summary.appUsage) {
    for (const operation of app.mainOperations) {
      const title = cleanWindowTitle(operation.title);

      if (!title || isLowValueTitle(title)) {
        continue;
      }

      signals.push({
        kind: classifySignal(operation.title, app.appName),
        title,
        source: app.appName,
        durationMs: operation.durationMs,
      });
    }
  }

  for (const record of summary.dailyRecords) {
    const title = cleanWindowTitle(record.title || record.content || '');

    if (!title || isLowValueTitle(title)) {
      continue;
    }

    signals.push({
      kind: 'record',
      title,
      source: record.type,
      durationMs: 0,
    });
  }

  const merged = new Map<string, SummarySignal>();

  for (const signal of signals) {
    const key = `${signal.kind}-${signal.title}`;
    const current = merged.get(key);

    if (current) {
      current.durationMs += signal.durationMs;
      if (!current.source.includes(signal.source)) {
        current.source = `${current.source}、${signal.source}`;
      }
    } else {
      merged.set(key, { ...signal });
    }
  }

  return [...merged.values()]
    .sort((a, b) => b.durationMs - a.durationMs || a.title.localeCompare(b.title, 'zh-CN'))
    .slice(0, 10);
}

function getCategoryLabel(item: ActivityDistributionItem) {
  return WORK_CATEGORY_LABELS[item.category] ?? item.category;
}

function getPrimaryTheme(summary: DailySummary, signals: SummarySignal[]) {
  const topSignal = signals[0];
  const topCategory = summary.activityDistribution?.find((item) => item.category !== 'other') ?? summary.activityDistribution?.[0];

  if (topSignal) {
    return topSignal.title;
  }

  if (topCategory) {
    return getCategoryLabel(topCategory);
  }

  return '今日记录';
}

function buildTopicSection(summary: DailySummary, signals: SummarySignal[]) {
  const lines: string[] = [];
  const primaryTheme = getPrimaryTheme(summary, signals);
  const topCategories = (summary.activityDistribution ?? []).filter((item) => item.durationMs > 0).slice(0, 3);
  const meaningfulRecords = getMeaningfulRecords(summary);

  lines.push(`- **${primaryTheme}**：这是今天最明确的内容线索，适合回看它背后的问题、结论和下一步，而不只是记录打开过哪些软件。`);

  for (const item of topCategories) {
    const apps = item.appNames.length > 0 ? item.appNames.join('、') : '未识别应用';
    const highlight = item.highlights[0] ? `，代表线索是「${cleanWindowTitle(item.highlights[0])}」` : '';
    lines.push(`- **${getCategoryLabel(item)}**：占 ${item.percentage}%（${formatDurationFromMs(item.durationMs)}），主要来自 ${apps}${highlight}。`);
  }

  if (meaningfulRecords.length > 0) {
    const records = meaningfulRecords.slice(0, 3).map((record) => `「${compactText(record.title, 36)}」`).join('、');
    lines.push(`- **当日记录**：便签/待办/提醒中出现了 ${records}，这些比窗口流水更接近真实意图。`);
  }

  return lines.slice(0, 6);
}

function buildInsightSection(signals: SummarySignal[]) {
  if (signals.length === 0) {
    return [
      '- 今天有效内容信号较少，暂时不适合强行推断具体产出。',
      '- 如果当天有重要判断、学习或沟通结论，建议手动补充到这篇日志，避免只留下软件使用痕迹。',
    ];
  }

  return signals.slice(0, 5).map((signal) => {
    const duration = signal.durationMs > 0 ? `，停留/出现约 ${formatDurationFromMs(signal.durationMs)}` : '';
    return `- 「${signal.title}」${duration}。它更像一个主题入口，建议补充：为什么关注、得到什么结论、是否转成待办或资料卡。`;
  });
}

function buildOperationSection(summary: DailySummary) {
  const lines = getMeaningfulApps(summary).slice(0, 5).map((app) => {
    const operations = app.mainOperations
      .slice(0, 3)
      .map((operation) => `「${cleanWindowTitle(operation.title)}」`)
      .join('、');
    const detail = operations ? `，主要围绕 ${operations}` : '';
    return `- 使用 ${app.appName} 约 ${formatDurationFromMs(app.durationMs)}${detail}。`;
  });

  const recordLines = getMeaningfulRecords(summary).slice(0, 4).map((record) => {
    const label = record.type === 'todo' ? '待办' : record.type === 'note' ? '便签' : '提醒';
    const status = record.status ? `（${record.status}）` : '';
    return `- ${label}${status}：${compactText(record.title, 80)}。`;
  });

  return [...lines, ...recordLines].slice(0, 8);
}

function buildKnowledgeSection(summary: DailySummary, signals: SummarySignal[]) {
  const lines: string[] = [];
  const primaryTheme = getPrimaryTheme(summary, signals);

  lines.push(`- 「${primaryTheme}」可以沉淀成一条独立笔记：记录背景、关键发现、已做判断和下一步动作。`);

  if (summary.accomplishments.length > 0) {
    for (const item of summary.accomplishments.slice(0, 3)) {
      lines.push(`- 今日成果线索：${compactText(item, 120)}。后续复盘时应补充“这个成果解决了什么问题”。`);
    }
  }

  const topCategory = summary.activityDistribution?.find((item) => item.category !== 'other');
  if (topCategory) {
    lines.push(`- ${getCategoryLabel(topCategory)}占比最高，后续可以用“目标 - 过程 - 结论 - 下次动作”的结构持续记录，减少工具流水账。`);
  }

  if (lines.length < 4) {
    lines.push('- 当天信息密度不高时，日志重点应放在补齐上下文：看了什么、为什么看、是否产生了判断。');
  }

  return lines.slice(0, 5);
}

function buildNextStepSection(summary: DailySummary) {
  const priorities = summary.tomorrowPriority.length > 0
    ? summary.tomorrowPriority
    : ['补充今天最重要主题的真实结论', '把一个可执行下一步写入 ToDo', '为明天设置一个最小可交付目标'];

  return priorities.slice(0, 5).map((item, index) => `${index + 1}. ${item}`);
}

function buildRawSignalDetails(summary: DailySummary, signals: SummarySignal[]) {
  const distribution = summary.activityDistribution ?? [];
  const lines: string[] = [
    `日期：${summary.date}`,
    `总工作时长：${summary.totalWorkTime} 分钟`,
    `高效时段：${summary.efficientTimeSlot}`,
    `会议时长：${summary.meetingTime} 分钟`,
    '',
    '高价值内容信号（已过滤总结/工具元动作，优先据此总结）：',
  ];

  if (signals.length > 0) {
    signals.slice(0, 10).forEach((signal, index) => {
      lines.push(
        `${index + 1}. [${signal.kind}] ${signal.title}；停留/出现：${formatDurationFromMs(signal.durationMs)}；来源：${signal.source}`
      );
    });
  } else {
    lines.push('- 暂无足够明确的内容信号。');
  }

  lines.push('', '内容相关活动分布（仅作背景，不要按应用流水账总结）：');
  if (distribution.length > 0) {
    for (const item of distribution) {
      const apps = item.appNames.length > 0 ? item.appNames.join('、') : '无';
      const highlights = item.highlights.length > 0 ? item.highlights.map(cleanWindowTitle).join('；') : '无';
      lines.push(`- ${item.category}：${formatDurationFromMs(item.durationMs)}，${item.percentage}%，应用：${apps}，内容线索：${highlights}`);
    }
  } else {
    lines.push('- 暂无活动分布。');
  }

  lines.push('', '代表性内容窗口（已过滤元动作）：');
  for (const app of getMeaningfulApps(summary).slice(0, 8)) {
    const windows = app.mainOperations
      .slice(0, 4)
      .map((operation) => cleanWindowTitle(operation.title));
    if (windows.length > 0) {
      lines.push(`- ${app.appName}：${windows.join('；')}`);
    }
  }

  const meaningfulRecords = getMeaningfulRecords(summary);
  if (meaningfulRecords.length > 0) {
    lines.push('', '便签/待办/提醒内容：');
    for (const record of meaningfulRecords.slice(0, 10)) {
      const status = record.status ? ` ${record.status}` : '';
      lines.push(`- [${record.type}] ${record.title}${status}`);
    }
  }

  lines.push('', '可参考的下一步线索：');
  for (const item of summary.tomorrowPriority.slice(0, 5)) {
    lines.push(`- ${item}`);
  }

  return lines.join('\n');
}

function hashString(value: string) {
  let hash = 2166136261;

  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }

  return (hash >>> 0).toString(16).padStart(8, '0');
}

function section(title: string, lines: string[]) {
  const content = lines.length > 0 ? lines.join('\n') : '- 暂无可用内容。';
  return `## ${title}\n\n${content}`;
}

export function buildObsidianDailySummaryMarkdown(summary: DailySummary) {
  const signals = extractSignals(summary);
  const generatedAt = formatLocalDateTime(summary.generatedAt);
  const importedAt = formatLocalDateTime(Date.now());
  const rawDetails = buildRawSignalDetails(summary, signals);
  const fingerprint = hashString(JSON.stringify({
    date: summary.date,
    totalWorkTime: summary.totalWorkTime,
    appUsage: summary.appUsage,
    dailyRecords: summary.dailyRecords,
    activityDistribution: summary.activityDistribution,
  }));

  return [
    '---',
    `title: ${yamlString(`${summary.date} ByMe 工作日志`)}`,
    `date: ${yamlString(summary.date)}`,
    'source: ByMe',
    `byme_summary_id: ${yamlString(summary.id)}`,
    `byme_generated_at: ${yamlString(generatedAt)}`,
    `imported_at: ${yamlString(importedAt)}`,
    `summarizer: ${yamlString(summary.modelOutputProvider ?? 'local-byme')}`,
    'backfill: false',
    'tags:',
    '  - 日志',
    '  - ByMe',
    '  - AI总结',
    '---',
    section('今天关注的主题', buildTopicSection(summary, signals)),
    section('浏览内容洞察', buildInsightSection(signals)),
    section('实际操作', buildOperationSection(summary)),
    section('可沉淀知识', buildKnowledgeSection(summary, signals)),
    section('下一步', buildNextStepSection(summary)),
    '<details>',
    '<summary>展开已过滤后的原始内容信号</summary>',
    '',
    '```text',
    rawDetails,
    '```',
    '',
    '</details>',
    '',
    '---',
    `源摘要指纹：\`${fingerprint}\``,
    '',
  ].join('\n\n');
}

export async function syncDailySummaryToObsidian(summary: DailySummary): Promise<ObsidianSummarySyncResult> {
  if (typeof window.electronAPI?.writeObsidianFile !== 'function') {
    return {
      ok: false,
      reason: '当前窗口还没有加载 Obsidian 写入能力，请重启 ByMe 后再试。',
    };
  }

  const result = await window.electronAPI.writeObsidianFile({
    folderPath: OBSIDIAN_DAILY_LOG_FOLDER,
    filename: `${summary.date}${SUMMARY_FILENAME_SUFFIX}`,
    content: buildObsidianDailySummaryMarkdown(summary),
  });

  if (!result.ok) {
    return {
      ok: false,
      reason: result.reason ?? '写入 Obsidian 日志失败。',
    };
  }

  return { ok: true, path: result.path };
}
