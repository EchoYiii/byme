import type { DailySummary, ModelCallSettings, WorkCategory } from '../types';

interface ModelDailySummaryDraft {
  accomplishments?: unknown;
  tomorrowPriority?: unknown;
  efficientTimeSlot?: unknown;
  companionMessage?: unknown;
}

function cleanString(value: unknown, maxLength: number) {
  if (typeof value !== 'string') {
    return null;
  }

  const text = value.replace(/\s+/g, ' ').trim();
  if (!text) {
    return null;
  }

  return text.length > maxLength ? `${text.slice(0, maxLength)}...` : text;
}

function cleanStringList(value: unknown, maxItems: number, maxLength: number) {
  if (!Array.isArray(value)) {
    return [];
  }

  return value
    .map((item) => cleanString(item, maxLength))
    .filter((item): item is string => Boolean(item))
    .slice(0, maxItems);
}

function extractJsonObject(text: string) {
  const trimmed = text.trim();
  if (trimmed.startsWith('{') && trimmed.endsWith('}')) {
    return trimmed;
  }

  const match = trimmed.match(/\{[\s\S]*\}/);
  return match?.[0] ?? null;
}

function parseModelDailySummary(text: string): Partial<DailySummary> | null {
  const jsonText = extractJsonObject(text);
  if (!jsonText) {
    return null;
  }

  try {
    const draft = JSON.parse(jsonText) as ModelDailySummaryDraft;
    const accomplishments = cleanStringList(draft.accomplishments, 5, 120);
    const tomorrowPriority = cleanStringList(draft.tomorrowPriority, 3, 120);
    const efficientTimeSlot = cleanString(draft.efficientTimeSlot, 40);
    const companionMessage = cleanString(draft.companionMessage, 120);

    return {
      ...(accomplishments.length > 0 ? { accomplishments } : {}),
      ...(tomorrowPriority.length > 0 ? { tomorrowPriority } : {}),
      ...(efficientTimeSlot ? { efficientTimeSlot } : {}),
      ...(companionMessage ? { companionMessage } : {}),
    };
  } catch (error) {
    console.warn('[model] Failed to parse model daily summary.', error);
    return null;
  }
}

function summarizeCategory(category: WorkCategory) {
  const labels: Record<WorkCategory, string> = {
    development: '开发',
    design: '设计',
    meeting: '会议',
    communication: '沟通',
    browsing: '浏览检索',
    document: '文档',
    other: '其他',
  };

  return labels[category] ?? category;
}

function buildModelSummaryInput(summary: DailySummary) {
  return {
    date: summary.date,
    totalWorkTimeMinutes: summary.totalWorkTime,
    meetingTimeMinutes: summary.meetingTime,
    localEfficientTimeSlot: summary.efficientTimeSlot,
    localAccomplishments: summary.accomplishments,
    localTomorrowPriority: summary.tomorrowPriority,
    topApps: summary.appUsage.slice(0, 6).map((app) => ({
      appName: app.appName,
      minutes: Math.round(app.durationMs / 60000),
      mainOperations: app.mainOperations.slice(0, 4).map((operation) => operation.title),
    })),
    activityDistribution: (summary.activityDistribution ?? []).slice(0, 6).map((item) => ({
      category: summarizeCategory(item.category),
      minutes: Math.round(item.durationMs / 60000),
      percentage: item.percentage,
      appNames: item.appNames,
      highlights: item.highlights,
    })),
    dailyRecords: summary.dailyRecords.slice(0, 10).map((record) => ({
      type: record.type,
      title: record.title,
      content: record.content,
      status: record.status,
    })),
  };
}

export async function generateModelDailySummary(
  settings: ModelCallSettings,
  summary: DailySummary
): Promise<Partial<DailySummary> | null> {
  if (!settings.enabled || !window.electronAPI?.generateModelContent) {
    return null;
  }
  if (!(await window.electronAPI.hasModelApiKey())) {
    console.warn('[model] API key is not configured.');
    return null;
  }

  const response = await window.electronAPI.generateModelContent({
    settings,
    instructions:
      '你是 ByMe 的桌面精灵，负责把用户当天浏览、阅读、编辑和操作的具体内容整理成温和、具体、可执行的中文复盘。必须忽略“更新总结、查看总结、ByMe 工作日志、设置、工具加载”等元动作；不要按软件使用流水账总结，而要围绕页面标题、文件名、窗口标题、便签和待办提炼真实主题、判断与下一步。不要编造不存在的软件、任务、会议或结论。只输出 JSON，不要使用 Markdown。',
    input: JSON.stringify(
      {
        task:
          '基于输入数据，输出 JSON：accomplishments 为 3-5 条今日有价值沉淀，必须写清用户具体浏览/操作/编辑了什么内容以及可能代表的主题；tomorrowPriority 为 1-3 条明日优先级，必须从具体内容线索推导；efficientTimeSlot 为一个建议高效时段；companionMessage 为一句精灵想对用户说的话。不要把“打开了某软件、点击了总结、生成了日志”当成果。',
        schema: {
          accomplishments: ['string'],
          tomorrowPriority: ['string'],
          efficientTimeSlot: 'string',
          companionMessage: 'string',
        },
        data: buildModelSummaryInput(summary),
      },
      null,
      2
    ),
  });

  if (!response.ok || !response.text) {
    console.warn('[model] Model daily summary failed.', response.reason);
    return null;
  }

  const parsed = parseModelDailySummary(response.text);
  if (!parsed) {
    return null;
  }

  return {
    ...parsed,
    modelOutputProvider: settings.modelProvider,
  };
}
