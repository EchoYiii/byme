import { useMemo, useState } from 'react';
import CalendarPanel from './CalendarPanel';
import { WORK_CATEGORY_LABELS } from '../constants/app';
import { useLingXiStore } from '../store/lingxiStore';
import type { ActivityDistributionItem, AppUsageSummary, DailyRecordItem, DailySummary } from '../types';
import { syncDailySummaryToObsidian } from '../utils/obsidianDailySummary';

const WEEKDAYS = ['一', '二', '三', '四', '五', '六', '日'];
const DAILY_RECORD_LABELS: Record<DailyRecordItem['type'], string> = {
  note: '便签',
  todo: 'ToDo',
  reminder: '提醒',
};

function toDateKey(date: Date) {
  const year = date.getFullYear();
  const month = `${date.getMonth() + 1}`.padStart(2, '0');
  const day = `${date.getDate()}`.padStart(2, '0');
  return `${year}-${month}-${day}`;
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

function formatActivitySummary(item: ActivityDistributionItem) {
  const apps = item.appNames.length > 0 ? item.appNames.join('、') : '未识别应用';
  const highlight = item.highlights[0] ? ` · ${item.highlights[0]}` : '';
  return `${apps}${highlight}`;
}

function formatSummaryDate(summary: DailySummary) {
  return `${summary.date} ${new Date(summary.generatedAt).toLocaleTimeString('zh-CN', {
    hour: '2-digit',
    minute: '2-digit',
  })}`;
}

function formatRecordTime(timestamp: number) {
  return new Date(timestamp).toLocaleTimeString('zh-CN', {
    hour: '2-digit',
    minute: '2-digit',
  });
}

function getMonthDays(monthDate: Date) {
  const firstDay = new Date(monthDate.getFullYear(), monthDate.getMonth(), 1);
  const startOffset = (firstDay.getDay() + 6) % 7;
  const start = new Date(firstDay);
  start.setDate(firstDay.getDate() - startOffset);

  return Array.from({ length: 42 }, (_, index) => {
    const date = new Date(start);
    date.setDate(start.getDate() + index);
    return date;
  });
}

function OperationDigest({ summary }: { summary: DailySummary }) {
  const [expandedApps, setExpandedApps] = useState<Record<string, boolean>>({});
  const apps = summary.appUsage;

  if (apps.length === 0 && summary.mainOperations.length === 0) {
    return <span className="muted-text">暂无可总结的主要操作。</span>;
  }

  if (apps.length === 0) {
    return (
      <div className="stack-list compact-list">
        {summary.mainOperations.map((item, index) => (
          <div key={`${item}-${index}`} className="summary-list-item">
            <span className="success-mark">✓</span>
            <span>{item}</span>
          </div>
        ))}
      </div>
    );
  }

  return (
    <div className="operation-digest-list">
      {apps.map((app) => {
        const key = `${app.processName}-${app.appName}`;
        const isExpanded = Boolean(expandedApps[key]);
        const sortedOperations = [...app.mainOperations].sort((a, b) => b.durationMs - a.durationMs);
        const briefOperations = sortedOperations.slice(0, 2).map((operation) => operation.title);

        return (
          <div key={key} className="operation-digest-item">
            <button
              className="operation-digest-head"
              onClick={() => setExpandedApps((current) => ({ ...current, [key]: !isExpanded }))}
              aria-expanded={isExpanded}
            >
              <span>
                <strong>{app.appName}</strong>
                <small>{briefOperations.length > 0 ? briefOperations.join('、') : '暂无窗口标题'}</small>
              </span>
              <em>{isExpanded ? '收起' : '展开全部'}</em>
            </button>
            {isExpanded && (
              <div className="operation-detail-list">
                {sortedOperations.length > 0 ? (
                  sortedOperations.map((operation) => (
                    <div key={`${operation.title}-${operation.lastSeenAt}`} className="operation-detail-row">
                      <span>{operation.title}</span>
                      <small>
                        {formatDuration(operation.durationMs)} / {operation.count} 次
                      </small>
                    </div>
                  ))
                ) : (
                  <div className="muted-text">暂无全量窗口记录。</div>
                )}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}

function SummaryCalendar({
  monthDate,
  selectedDateKey,
  recordsByDate,
  onChangeMonth,
  onSelectDate,
}: {
  monthDate: Date;
  selectedDateKey: string;
  recordsByDate: Map<string, DailySummary>;
  onChangeMonth: (month: Date) => void;
  onSelectDate: (dateKey: string) => void;
}) {
  const monthDays = useMemo(() => getMonthDays(monthDate), [monthDate]);
  const monthLabel = monthDate.toLocaleDateString('zh-CN', { year: 'numeric', month: 'long' });
  const todayKey = toDateKey(new Date());

  const shiftMonth = (delta: number) => {
    onChangeMonth(new Date(monthDate.getFullYear(), monthDate.getMonth() + delta, 1));
  };

  return (
    <div className="card summary-calendar-card">
      <div className="summary-calendar-header">
        <button className="icon-btn" onClick={() => shiftMonth(-1)} title="上个月" aria-label="上个月">
          ‹
        </button>
        <div>
          <div className="card-title">日历</div>
          <div className="summary-month-label">{monthLabel}</div>
        </div>
        <button className="icon-btn" onClick={() => shiftMonth(1)} title="下个月" aria-label="下个月">
          ›
        </button>
      </div>

      <div className="summary-calendar-weekdays">
        {WEEKDAYS.map((day) => (
          <span key={day}>{day}</span>
        ))}
      </div>
      <div className="summary-calendar-grid">
        {monthDays.map((date) => {
          const dateKey = toDateKey(date);
          const summary = recordsByDate.get(dateKey);
          const inMonth = date.getMonth() === monthDate.getMonth();

          return (
            <button
              key={dateKey}
              className={[
                'summary-date-cell',
                inMonth ? '' : 'muted',
                dateKey === selectedDateKey ? 'active' : '',
                dateKey === todayKey ? 'today' : '',
                summary ? 'has-summary' : '',
              ]
                .filter(Boolean)
                .join(' ')}
              onClick={() => onSelectDate(dateKey)}
            >
              <span>{date.getDate()}</span>
              {summary && <small>{summary.totalWorkTime}m</small>}
            </button>
          );
        })}
      </div>
    </div>
  );
}

function appUsageKey(app: AppUsageSummary) {
  return `${app.processName}-${app.appName}`;
}

function dailyRecordKey(record: DailyRecordItem) {
  return `${record.type}-${record.id}-${record.timestamp}`;
}

function DailyRecordsList({ records }: { records: DailyRecordItem[] }) {
  if (records.length === 0) {
    return <span className="muted-text">今天还没有便签、ToDo 或提醒记录。</span>;
  }

  return (
    <div className="daily-record-list">
      {records.map((record) => (
        <div key={dailyRecordKey(record)} className="daily-record-item">
          <div className="daily-record-head">
            <span className="badge badge-info">{DAILY_RECORD_LABELS[record.type]}</span>
            <strong>{record.title}</strong>
            <small>{formatRecordTime(record.timestamp)}</small>
          </div>
          {record.content && <p>{record.content}</p>}
          <div className="daily-record-meta">
            {record.status && <span>{record.status}</span>}
            {record.tags && record.tags.length > 0 && <span>#{record.tags.join(' #')}</span>}
          </div>
        </div>
      ))}
    </div>
  );
}

function SummaryPanel() {
  const { dailySummary, summaryRecords, generateDailySummary, deleteSummaryRecord } = useLingXiStore();
  const todayKey = toDateKey(new Date());
  const [selectedDateKey, setSelectedDateKey] = useState(todayKey);
  const [monthDate, setMonthDate] = useState(() => new Date());
  const [isGenerating, setIsGenerating] = useState(false);
  const [obsidianSyncMessage, setObsidianSyncMessage] = useState('');

  const sortedSummaryRecords = useMemo(
    () => [...summaryRecords].sort((a, b) => b.date.localeCompare(a.date) || b.generatedAt - a.generatedAt),
    [summaryRecords]
  );
  const recordsByDate = useMemo(() => new Map(sortedSummaryRecords.map((summary) => [summary.date, summary])), [sortedSummaryRecords]);
  const selectedSummary = recordsByDate.get(selectedDateKey) ?? null;
  const selectedNoteCount = selectedSummary?.dailyRecords.filter((record) => record.type === 'note').length ?? 0;
  const selectedTodoCount = selectedSummary?.dailyRecords.filter((record) => record.type === 'todo').length ?? 0;
  const selectedReminderCount = selectedSummary?.dailyRecords.filter((record) => record.type === 'reminder').length ?? 0;
  const selectedUsageTotalMs = selectedSummary?.appUsage.reduce((sum, app) => sum + app.durationMs, 0) ?? 0;
  const selectedActivityDistribution = selectedSummary?.activityDistribution ?? [];
  const encouragement =
    selectedSummary?.companionMessage ??
    (selectedSummary && selectedSummary.totalWorkTime > 240
      ? '今天投入很扎实，记得给自己留一点缓冲时间。'
      : '节奏不错，继续保持这种稳稳推进的感觉。');

  const handleGenerate = async () => {
    setIsGenerating(true);
    setObsidianSyncMessage('');
    try {
      const summary = await generateDailySummary();
      setSelectedDateKey(summary.date);
      setMonthDate(new Date(`${summary.date}T00:00:00`));
      const syncResult = await syncDailySummaryToObsidian(summary);
      if (syncResult.ok) {
        setObsidianSyncMessage('已同步到 Obsidian 日志。');
      } else {
        setObsidianSyncMessage(syncResult.reason ?? '同步到 Obsidian 日志失败。');
        console.warn('[summary] Failed to sync daily summary to Obsidian.', syncResult.reason);
      }
    } finally {
      setIsGenerating(false);
    }
  };

  const handleDelete = (summary: DailySummary) => {
    const confirmed = window.confirm(`确定删除 ${formatSummaryDate(summary)} 的总结记录吗？`);
    if (!confirmed) {
      return;
    }

    deleteSummaryRecord(summary.id);
  };

  return (
    <div className="panel-body">
      <div className="card summary-hero compact-summary-hero">
        <button className="btn btn-primary compact-summary-btn" onClick={() => void handleGenerate()} disabled={isGenerating}>
          更新今日总结
        </button>
        <p className="muted-text tiny-text summary-last-generated">
          总结生成时间：{dailySummary ? new Date(dailySummary.generatedAt).toLocaleString('zh-CN') : '暂无'}
        </p>
        {obsidianSyncMessage && <p className="muted-text tiny-text summary-last-generated">{obsidianSyncMessage}</p>}
      </div>

      <SummaryCalendar
        monthDate={monthDate}
        selectedDateKey={selectedDateKey}
        recordsByDate={recordsByDate}
        onChangeMonth={setMonthDate}
        onSelectDate={setSelectedDateKey}
      />

      <CalendarPanel date={selectedDateKey} className="summary-almanac-card" />

      {selectedSummary ? (
        <div className="stack-list loose-list">
          <div className="card">
            <div className="summary-card-header">
              <div>
                <div className="card-title">工作概览</div>
                <div className="muted-text tiny-text">当前查看：{formatSummaryDate(selectedSummary)}</div>
                {selectedSummary.modelOutputProvider && (
                  <div className="muted-text tiny-text">文字内容由 {selectedSummary.modelOutputProvider} 模型辅助生成</div>
                )}
              </div>
              <button className="btn btn-danger compact-btn" onClick={() => handleDelete(selectedSummary)}>
                删除
              </button>
            </div>
            <div className="card-grid">
              <div className="card-item">
                <div className="card-item-label">总使用时长</div>
                <div className="card-item-value">{selectedSummary.totalWorkTime} 分钟</div>
              </div>
              <div className="card-item">
                <div className="card-item-label">会议时长</div>
                <div className="card-item-value">{selectedSummary.meetingTime} 分钟</div>
              </div>
              <div className="card-item">
                <div className="card-item-label">当日记录</div>
                <div className="card-item-value">{selectedSummary.dailyRecords.length} 条</div>
              </div>
              <div className="card-item">
                <div className="card-item-label">建议高效时段</div>
                <div className="card-item-value">{selectedSummary.efficientTimeSlot}</div>
              </div>
            </div>
          </div>

          <div className="card">
            <div className="summary-card-header">
              <div>
                <div className="card-title">软件使用时长</div>
                <div className="muted-text tiny-text">
                  共 {selectedSummary.appUsage.length} 个软件，总计 {formatDuration(selectedUsageTotalMs)}
                </div>
              </div>
            </div>
            {selectedSummary.appUsage.length > 0 ? (
              <div className="app-usage-list">
                {selectedSummary.appUsage.map((app) => (
                  <div key={appUsageKey(app)} className="app-usage-item">
                    <div className="app-usage-header">
                      <span className="app-usage-name">{app.appName}</span>
                      <span className="app-usage-time">
                        {formatDuration(app.durationMs)} / {app.mainOperations.length} 个窗口
                      </span>
                    </div>
                    <div className="app-usage-bar" aria-hidden="true">
                      <span
                        style={{
                          width: `${Math.max(8, Math.min(100, (app.durationMs / Math.max(1, selectedSummary.appUsage[0].durationMs)) * 100))}%`,
                        }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <span className="muted-text">还没有采集到软件使用时长。请确认“软件使用访问”已开启，并让 ByMe 在后台运行一段时间。</span>
            )}
          </div>

          <div className="card">
            <div className="card-title">主要操作摘要</div>
            <OperationDigest summary={selectedSummary} />
          </div>

          <div className="card">
            <div className="card-title">今日成果</div>
            <div className="stack-list compact-list">
              {selectedSummary.accomplishments.map((item, index) => (
                <div key={`${item}-${index}`} className="summary-list-item">
                  <span className="success-mark">✓</span>
                  <span>{item}</span>
                </div>
              ))}
            </div>
          </div>

          <div className="card">
            <div className="summary-card-header">
              <div>
                <div className="card-title">当日记录内容</div>
                <div className="muted-text tiny-text">
                  便签 {selectedNoteCount} · ToDo {selectedTodoCount} · 提醒 {selectedReminderCount}
                </div>
              </div>
            </div>
            <DailyRecordsList records={selectedSummary.dailyRecords} />
          </div>

          <div className="card">
            <div className="card-title">活动分布</div>
            {selectedActivityDistribution.length > 0 ? (
              <div className="activity-distribution-list">
                {selectedActivityDistribution.map((item) => (
                  <div key={item.category} className="activity-distribution-item">
                    <div className="app-usage-header">
                      <span className="app-usage-name">{WORK_CATEGORY_LABELS[item.category] ?? item.category}</span>
                      <span className="app-usage-time">
                        {formatDuration(item.durationMs)} · {item.percentage}%
                      </span>
                    </div>
                    <div className="app-usage-bar" aria-hidden="true">
                      <span style={{ width: `${Math.max(8, Math.min(100, item.percentage))}%` }} />
                    </div>
                    <div className="activity-distribution-meta">{formatActivitySummary(item)}</div>
                  </div>
                ))}
              </div>
            ) : selectedSummary.topProjects.length > 0 ? (
              <>
                <div className="row-wrap">
                  {selectedSummary.topProjects.map((category) => (
                    <span key={category} className="badge badge-info">
                      {WORK_CATEGORY_LABELS[category as keyof typeof WORK_CATEGORY_LABELS] ?? category}
                    </span>
                  ))}
                </div>
                <p className="muted-text tiny-text">这是旧版总结，重新生成后会显示时长占比、主要应用和窗口线索。</p>
              </>
            ) : (
              <span className="muted-text">今天还没有足够的活动分类数据。</span>
            )}
            <div className="metric-block">
              <div className="card-item-label">活动轨迹 / 窗口记录</div>
              <div className="metric-value">
                {selectedSummary.activityLogCount} / {selectedSummary.windowActivityCount}
              </div>
            </div>
          </div>

          <div className="card">
            <div className="card-title">明日优先级</div>
            <div className="stack-list compact-list">
              {selectedSummary.tomorrowPriority.map((task, index) => (
                <div key={`${task}-${index}`} className="summary-list-item">
                  <span className="rank-number">{index + 1}</span>
                  <span>{task}</span>
                </div>
              ))}
            </div>
          </div>

          <div className="card companion-card">
            <div className="summary-message">
              <div className="summary-message-icon">💬</div>
              <div>
                <div className="summary-message-title">精灵想对你说</div>
                <p>{encouragement}</p>
              </div>
            </div>
          </div>
        </div>
      ) : (
        <div className="empty-state compact-empty">
          <p>{selectedDateKey === todayKey ? '今天还没有总结。' : `${selectedDateKey} 没有总结记录。`}</p>
          <p className="empty-state-tip">点击有标记的日期查看历史总结，或生成今日总结。</p>
        </div>
      )}

      <div className="privacy-indicator">
        <div className="privacy-indicator-icon"></div>
        <span className="privacy-indicator-text">所有数据只在本地处理，原始活动记录和总结记录不会自动外传。</span>
      </div>
    </div>
  );
}

export default SummaryPanel;
