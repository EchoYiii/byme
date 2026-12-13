import { useMemo, useState, type ReactNode } from 'react';
import { NOTE_COLORS } from '../constants/app';
import { useLingXiStore } from '../store/lingxiStore';
import type { DesktopWidgetType, Reminder, ReminderType, TodoPriority } from '../types';
import { createId } from '../utils/ids';
import { formatLocalDateTime, formatTimeUntil } from '../utils/date';
import { renderMarkdown } from '../utils/markdown';

const WIDGET_TITLES: Record<DesktopWidgetType, { title: string; subtitle: string }> = {
  todos: { title: 'ToDo', subtitle: '桌面待办' },
  notes: { title: '便签', subtitle: '灵感贴纸' },
  reminders: { title: '提醒', subtitle: '桌面闹钟' },
};

const PRIORITY_LABELS: Record<TodoPriority, string> = {
  high: '重要',
  medium: '普通',
  low: '低优先',
};

function Shell({
  type,
  children,
  footer,
}: {
  type: DesktopWidgetType;
  children: ReactNode;
  footer?: ReactNode;
}) {
  const title = WIDGET_TITLES[type];

  return (
    <div className={`desktop-widget desktop-widget-${type}`}>
      <div className="desktop-widget-grain" aria-hidden="true" />
      <div className="desktop-widget-header">
        <div className="desktop-widget-drag-zone">
          <span className="desktop-widget-pin" aria-hidden="true">◆</span>
          <div>
            <div className="desktop-widget-title">{title.title}</div>
            <div className="desktop-widget-subtitle">{title.subtitle}</div>
          </div>
        </div>
        <div className="desktop-widget-actions">
          <button
            className="desktop-widget-action"
            onClick={() => void window.electronAPI?.showMainWindowTab(type)}
            title="打开完整面板"
            aria-label="打开完整面板"
          >
            ↗
          </button>
          <button
            className="desktop-widget-action"
            onClick={() => void window.electronAPI?.closeDesktopWidget(type)}
            title="关闭桌面组件"
            aria-label="关闭桌面组件"
          >
            ×
          </button>
        </div>
      </div>
      <div className="desktop-widget-body">{children}</div>
      {footer && <div className="desktop-widget-footer">{footer}</div>}
    </div>
  );
}

function TodoWidget() {
  const { todos, addTodo, toggleTodo } = useLingXiStore();
  const [title, setTitle] = useState('');

  const activeTodos = useMemo(() => todos.filter((todo) => !todo.completed).slice(0, 7), [todos]);
  const completedToday = useMemo(() => {
    const today = new Date().toDateString();
    return todos.filter((todo) => todo.completedAt && new Date(todo.completedAt).toDateString() === today).length;
  }, [todos]);

  const handleAdd = () => {
    const trimmed = title.trim();
    if (!trimmed) return;
    addTodo({
      id: createId('todo'),
      title: trimmed,
      priority: 'medium',
      completed: false,
      createdAt: Date.now(),
    });
    setTitle('');
  };

  return (
    <Shell
      type="todos"
      footer={
        <form
          className="desktop-widget-inline-form"
          onSubmit={(event) => {
            event.preventDefault();
            handleAdd();
          }}
        >
          <input value={title} onChange={(event) => setTitle(event.target.value)} placeholder="补一条下一步..." />
          <button type="submit" disabled={!title.trim()}>+</button>
        </form>
      }
    >
      <div className="desktop-widget-metrics">
        <span><strong>{activeTodos.length}</strong> 待办</span>
        <span><strong>{completedToday}</strong> 今日完成</span>
      </div>
      <div className="desktop-widget-list">
        {activeTodos.length === 0 ? (
          <div className="desktop-widget-empty">清单空了。可以放心休息一下。</div>
        ) : (
          activeTodos.map((todo) => (
            <button key={todo.id} className="desktop-todo-row" onClick={() => toggleTodo(todo.id)}>
              <span className="desktop-todo-check" aria-hidden="true" />
              <span className="desktop-todo-text">{todo.title}</span>
              <span className={`desktop-todo-priority priority-${todo.priority}`}>{PRIORITY_LABELS[todo.priority]}</span>
            </button>
          ))
        )}
      </div>
    </Shell>
  );
}

function NotesWidget() {
  const { stickyNotes, addStickyNote } = useLingXiStore();
  const [content, setContent] = useState('');
  const recentNotes = useMemo(
    () => [...stickyNotes].sort((a, b) => (b.updatedAt ?? b.createdAt) - (a.updatedAt ?? a.createdAt)).slice(0, 5),
    [stickyNotes]
  );

  const handleAdd = () => {
    const trimmed = content.trim();
    if (!trimmed) return;
    const now = Date.now();
    addStickyNote({
      id: createId('note'),
      content: trimmed,
      color: NOTE_COLORS[0].value,
      tags: [],
      position: { x: 100, y: 100 },
      isPinned: false,
      createdAt: now,
      updatedAt: now,
      relatedToSummary: false,
    });
    setContent('');
  };

  return (
    <Shell
      type="notes"
      footer={
        <form
          className="desktop-widget-inline-form"
          onSubmit={(event) => {
            event.preventDefault();
            handleAdd();
          }}
        >
          <input value={content} onChange={(event) => setContent(event.target.value)} placeholder="把灵感钉在桌面..." />
          <button type="submit" disabled={!content.trim()}>+</button>
        </form>
      }
    >
      <div className="desktop-notes-stack">
        {recentNotes.length === 0 ? (
          <div className="desktop-widget-empty">还没有便签。先贴一张想法吧。</div>
        ) : (
          recentNotes.map((note) => (
            <article key={note.id} className="desktop-note-card" style={{ background: note.color }}>
              <div className="desktop-note-content" dangerouslySetInnerHTML={renderMarkdown(note.content)} />
              {note.tags.length > 0 && <div className="desktop-note-tags">{note.tags.slice(0, 3).map((tag) => `#${tag}`).join(' ')}</div>}
            </article>
          ))
        )}
      </div>
    </Shell>
  );
}

function ReminderIcon({ type }: { type: ReminderType }) {
  if (type === 'countdown') return <>🍊</>;
  if (type === 'meeting') return <>📅</>;
  return <>⏰</>;
}

function RemindersWidget() {
  const { reminders, addReminder, updateReminder } = useLingXiStore();
  const [title, setTitle] = useState('');

  const visibleReminders = useMemo(
    () =>
      [...reminders]
        .filter((reminder) => reminder.status !== 'dismissed')
        .sort((a, b) => a.time - b.time)
        .slice(0, 6),
    [reminders]
  );
  const nextReminder = visibleReminders[0];

  const handleAdd = () => {
    const trimmed = title.trim();
    if (!trimmed) return;
    addReminder({
      id: createId('reminder'),
      title: trimmed,
      time: Date.now() + 60 * 60 * 1000,
      type: 'custom',
      status: 'active',
    });
    setTitle('');
  };

  const handleSnooze = (reminder: Reminder) => {
    updateReminder(reminder.id, {
      time: Math.max(reminder.time, Date.now()) + 10 * 60 * 1000,
      status: 'active',
    });
  };

  const handleDone = (reminder: Reminder) => {
    updateReminder(reminder.id, { status: 'dismissed' });
  };

  return (
    <Shell
      type="reminders"
      footer={
        <form
          className="desktop-widget-inline-form"
          onSubmit={(event) => {
            event.preventDefault();
            handleAdd();
          }}
        >
          <input value={title} onChange={(event) => setTitle(event.target.value)} placeholder="一小时后提醒我..." />
          <button type="submit" disabled={!title.trim()}>+</button>
        </form>
      }
    >
      <div className="desktop-widget-metrics desktop-reminder-metrics">
        <span><strong>{visibleReminders.length}</strong> 待提醒</span>
        <span><strong>{nextReminder ? formatTimeUntil(nextReminder.time) : '无'}</strong> 下一条</span>
      </div>
      <div className="desktop-reminder-list">
        {visibleReminders.length === 0 ? (
          <div className="desktop-widget-empty">没有等待中的提醒。需要时可以在这里快速加一条。</div>
        ) : (
          visibleReminders.map((reminder) => (
            <article key={reminder.id} className={`desktop-reminder-item status-${reminder.status}`}>
              <div className="desktop-reminder-item-main">
                <span className="desktop-reminder-icon"><ReminderIcon type={reminder.type} /></span>
                <div>
                  <strong>{reminder.title}</strong>
                  <small>{formatLocalDateTime(reminder.time)} · {formatTimeUntil(reminder.time)}</small>
                </div>
              </div>
              <div className="desktop-reminder-actions">
                <button onClick={() => handleSnooze(reminder)}>+10</button>
                <button onClick={() => handleDone(reminder)}>完成</button>
              </div>
            </article>
          ))
        )}
      </div>
    </Shell>
  );
}

function DesktopWidgetWindow({ type }: { type: DesktopWidgetType }) {
  if (type === 'notes') return <NotesWidget />;
  if (type === 'reminders') return <RemindersWidget />;
  return <TodoWidget />;
}

export default DesktopWidgetWindow;
