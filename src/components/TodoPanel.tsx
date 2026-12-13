import { useMemo, useState } from 'react';
import { useLingXiStore } from '../store/lingxiStore';
import { recordEditHistory, recordOperationHistory } from '../utils/history';
import { createId } from '../utils/ids';
import DesktopWidgetLauncher from './common/DesktopWidgetLauncher';
import OptionButton from './common/OptionButton';
import type { TodoItem, TodoPriority } from '../types';

const PRIORITY_OPTIONS: Array<{ id: TodoPriority; label: string }> = [
  { id: 'high', label: '重要' },
  { id: 'medium', label: '普通' },
  { id: 'low', label: '低优先' },
];

const PRIORITY_LABELS: Record<TodoPriority, string> = {
  high: '重要',
  medium: '普通',
  low: '低优先',
};

function TodoPanel() {
  const { todos, addTodo, updateTodo, removeTodo, toggleTodo } = useLingXiStore();
  const [newTitle, setNewTitle] = useState('');
  const [newNote, setNewNote] = useState('');
  const [priority, setPriority] = useState<TodoPriority>('medium');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingTitle, setEditingTitle] = useState('');
  const [editingNote, setEditingNote] = useState('');

  const activeTodos = useMemo(() => todos.filter((todo) => !todo.completed), [todos]);
  const completedTodos = useMemo(() => todos.filter((todo) => todo.completed), [todos]);

  const handleAddTodo = () => {
    const title = newTitle.trim();
    if (!title) return;

    const todo: TodoItem = {
      id: createId('todo'),
      title,
      note: newNote.trim() || undefined,
      priority,
      completed: false,
      createdAt: Date.now(),
    };

    addTodo(todo);
    void recordEditHistory({
      entityType: 'todo',
      entityId: todo.id,
      action: 'create',
      after: todo,
      metadata: { priority: todo.priority },
    });
    void recordOperationHistory({
      action: 'todo_created',
      scope: 'todos',
      targetType: 'todo',
      targetId: todo.id,
      details: { title: todo.title, priority: todo.priority },
    });

    setNewTitle('');
    setNewNote('');
    setPriority('medium');
  };

  const handleStartEdit = (todo: TodoItem) => {
    setEditingId(todo.id);
    setEditingTitle(todo.title);
    setEditingNote(todo.note ?? '');
  };

  const handleSaveEdit = (todo: TodoItem) => {
    const title = editingTitle.trim();
    if (!title) return;

    const updates: Partial<TodoItem> = {
      title,
      note: editingNote.trim() || undefined,
    };
    updateTodo(todo.id, updates);
    void recordEditHistory({
      entityType: 'todo',
      entityId: todo.id,
      action: 'update',
      before: todo,
      after: { ...todo, ...updates },
      metadata: { changedFields: ['title', 'note'] },
    });
    void recordOperationHistory({
      action: 'todo_updated',
      scope: 'todos',
      targetType: 'todo',
      targetId: todo.id,
    });

    setEditingId(null);
    setEditingTitle('');
    setEditingNote('');
  };

  const handleToggleTodo = (todo: TodoItem) => {
    toggleTodo(todo.id);
    void recordOperationHistory({
      action: todo.completed ? 'todo_reopened' : 'todo_completed',
      scope: 'todos',
      targetType: 'todo',
      targetId: todo.id,
      details: { title: todo.title },
    });
  };

  const handleRemoveTodo = (todo: TodoItem) => {
    removeTodo(todo.id);
    void recordEditHistory({
      entityType: 'todo',
      entityId: todo.id,
      action: 'delete',
      before: todo,
      metadata: { completed: todo.completed },
    });
    void recordOperationHistory({
      action: 'todo_deleted',
      scope: 'todos',
      targetType: 'todo',
      targetId: todo.id,
    });
  };

  const renderTodo = (todo: TodoItem) => (
    <div key={todo.id} className={`card todo-card ${todo.completed ? 'is-done' : ''}`}>
      <button
        className={`todo-check ${todo.completed ? 'checked' : ''}`}
        onClick={() => handleToggleTodo(todo)}
        title={todo.completed ? '重新打开' : '标记完成'}
        aria-label={todo.completed ? '重新打开 ToDo' : '标记 ToDo 完成'}
      >
        {todo.completed ? '✓' : ''}
      </button>

      <div className="todo-main">
        {editingId === todo.id ? (
          <div className="todo-edit-form">
            <input
              className="input"
              value={editingTitle}
              onChange={(event) => setEditingTitle(event.target.value)}
              placeholder="ToDo 内容"
            />
            <textarea
              className="textarea todo-note-input"
              value={editingNote}
              onChange={(event) => setEditingNote(event.target.value)}
              placeholder="补充说明"
            />
            <div className="row-wrap compact-row">
              <button className="btn btn-primary compact-btn" onClick={() => handleSaveEdit(todo)}>
                保存
              </button>
              <button className="btn btn-secondary compact-btn" onClick={() => setEditingId(null)}>
                取消
              </button>
            </div>
          </div>
        ) : (
          <>
            <div className="todo-title-row">
              <span className="todo-title">{todo.title}</span>
              <span className={`todo-priority priority-${todo.priority}`}>{PRIORITY_LABELS[todo.priority]}</span>
            </div>
            {todo.note && <p className="todo-note">{todo.note}</p>}
            <div className="todo-meta">
              创建于 {new Date(todo.createdAt).toLocaleString('zh-CN', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })}
            </div>
          </>
        )}
      </div>

      {editingId !== todo.id && (
        <div className="row-wrap action-row todo-actions">
          <button className="icon-btn" onClick={() => handleStartEdit(todo)} title="编辑 ToDo" aria-label="编辑 ToDo">
            ✎
          </button>
          <button className="icon-btn" onClick={() => handleRemoveTodo(todo)} title="删除 ToDo" aria-label="删除 ToDo">
            ×
          </button>
        </div>
      )}
    </div>
  );

  return (
    <div className="panel-body">
      <DesktopWidgetLauncher type="todos" />

      <div className="card todo-compose">
        <div>
          <div className="card-title">新建 ToDo</div>
          <p className="muted-text">把下一步落到清单里，完成后也会进入今日总结。</p>
        </div>
        <input
          type="text"
          className="input"
          placeholder="今天要推进什么？"
          value={newTitle}
          onChange={(event) => setNewTitle(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter') {
              handleAddTodo();
            }
          }}
        />
        <textarea
          className="textarea todo-note-input"
          placeholder="补充说明，可选"
          value={newNote}
          onChange={(event) => setNewNote(event.target.value)}
        />
        <div className="todo-compose-footer">
          <div className="row-wrap compact-row">
            {PRIORITY_OPTIONS.map((option) => (
              <OptionButton key={option.id} active={priority === option.id} onClick={() => setPriority(option.id)}>
                {option.label}
              </OptionButton>
            ))}
          </div>
          <button className="btn btn-primary compact-btn" onClick={handleAddTodo}>
            加入清单
          </button>
        </div>
      </div>

      <div className="todo-stats">
        <div className="todo-stat">
          <span>{activeTodos.length}</span>
          <small>待办</small>
        </div>
        <div className="todo-stat">
          <span>{completedTodos.length}</span>
          <small>完成</small>
        </div>
      </div>

      <div className="stack-list">
        {activeTodos.length === 0 && completedTodos.length === 0 ? (
          <div className="empty-state">
            <div className="empty-state-icon">☑️</div>
            <p>还没有 ToDo</p>
            <p className="empty-state-tip">先写下一个可以立刻行动的小任务。</p>
          </div>
        ) : (
          <>
            {activeTodos.map(renderTodo)}
            {completedTodos.length > 0 && (
              <div className="card completed-todo-section">
                <div className="card-title">已完成</div>
                <div className="stack-list compact-list">{completedTodos.map(renderTodo)}</div>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}

export default TodoPanel;
