import { useMemo, useState, type CSSProperties } from 'react';
import { NOTE_COLORS } from '../constants/app';
import { useLingXiStore } from '../store/lingxiStore';
import { recordEditHistory, recordOperationHistory } from '../utils/history';
import { createId } from '../utils/ids';
import { renderMarkdown } from '../utils/markdown';
import DesktopWidgetLauncher from './common/DesktopWidgetLauncher';
import type { StickyNote } from '../types';

function parseTags(tagsText: string): string[] {
  return tagsText
    .split(',')
    .map((tag) => tag.trim())
    .filter(Boolean);
}

function formatNoteUpdatedTime(timestamp: number) {
  return new Date(timestamp).toLocaleString('zh-CN', {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

const NOTE_ACCENT_COLORS: Record<string, string> = {
  '#FFF1C7': '#B87617',
  '#DDF3EA': '#0B756A',
  '#DCEEFF': '#226B9A',
  '#FFE1D8': '#B85C3C',
  '#F1E7D2': '#7B6244',
  '#D7F7F0': '#08796E',
  '#FFE7BF': '#B96A14',
  '#E9E1FF': '#6F5BA8',
  '#F8D8DC': '#A8515C',
  '#E4F1D7': '#5F7D2F',
  '#E8ECE8': '#65716A',
  '#D9E3F7': '#516FA7',
  '#FFF9C4': '#B87617',
  '#F8BBD9': '#B85C3C',
  '#BBDEFB': '#226B9A',
  '#C8E6C9': '#0B756A',
  '#E1BEE7': '#7B6244',
};

function getNoteCardStyle(note: StickyNote): CSSProperties {
  return {
    '--note-surface': note.color,
    '--note-accent': NOTE_ACCENT_COLORS[note.color] ?? '#0c6b76',
  } as CSSProperties;
}

function NotesPanel() {
  const { stickyNotes, addStickyNote, updateStickyNote, removeStickyNote } = useLingXiStore();
  const [newNoteContent, setNewNoteContent] = useState('');
  const [selectedColor, setSelectedColor] = useState<string>(NOTE_COLORS[0].value);
  const [newNoteTags, setNewNoteTags] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editContent, setEditContent] = useState('');
  const [editTags, setEditTags] = useState('');
  const [searchText, setSearchText] = useState('');
  const [colorsExpanded, setColorsExpanded] = useState(false);

  const visibleNotes = useMemo(() => {
    const keyword = searchText.trim().toLowerCase();
    return [...stickyNotes]
      .sort((a, b) => b.createdAt - a.createdAt)
      .filter((note) => {
        if (!keyword) return true;
        return `${note.content} ${note.tags.join(' ')}`.toLowerCase().includes(keyword);
      });
  }, [searchText, stickyNotes]);

  const handleAddNote = () => {
    const content = newNoteContent.trim();
    if (!content) return;

    const now = Date.now();
    const note: StickyNote = {
      id: createId('note'),
      content,
      color: selectedColor,
      tags: parseTags(newNoteTags),
      position: { x: 100, y: 100 },
      isPinned: false,
      createdAt: now,
      updatedAt: now,
      relatedToSummary: false,
    };

    addStickyNote(note);
    void recordEditHistory({
      entityType: 'sticky-note',
      entityId: note.id,
      action: 'create',
      after: note,
      metadata: { tags: note.tags, color: note.color },
    });
    void recordOperationHistory({
      action: 'sticky_note_created',
      scope: 'notes',
      targetType: 'sticky-note',
      targetId: note.id,
      details: { tags: note.tags, contentLength: note.content.length },
    });

    setNewNoteContent('');
    setNewNoteTags('');
  };

  const handleEditNote = (note: StickyNote) => {
    setEditingId(note.id);
    setEditContent(note.content);
    setEditTags(note.tags.join(', '));
    void recordOperationHistory({
      action: 'sticky_note_edit_started',
      scope: 'notes',
      targetType: 'sticky-note',
      targetId: note.id,
    });
  };

  const handleSaveEdit = () => {
    if (!editingId) return;

    const currentNote = stickyNotes.find((note) => note.id === editingId);
    if (!currentNote) return;

    const tags = parseTags(editTags);
    const updates: Partial<StickyNote> = { content: editContent, tags, updatedAt: Date.now() };
    const updatedNote: StickyNote = { ...currentNote, ...updates };
    updateStickyNote(editingId, updates);
    void recordEditHistory({
      entityType: 'sticky-note',
      entityId: editingId,
      action: 'update',
      before: currentNote,
      after: updatedNote,
      metadata: { changedFields: ['content', 'tags', 'updatedAt'] },
    });
    void recordOperationHistory({
      action: 'sticky_note_updated',
      scope: 'notes',
      targetType: 'sticky-note',
      targetId: editingId,
      details: {
        previousLength: currentNote.content.length,
        nextLength: editContent.length,
        previousTags: currentNote.tags,
        nextTags: tags,
      },
    });
    setEditingId(null);
    setEditContent('');
    setEditTags('');
  };

  const handleRemoveNote = (note: StickyNote) => {
    removeStickyNote(note.id);
    void recordEditHistory({
      entityType: 'sticky-note',
      entityId: note.id,
      action: 'delete',
      before: note,
      metadata: { tags: note.tags },
    });
    void recordOperationHistory({
      action: 'sticky_note_deleted',
      scope: 'notes',
      targetType: 'sticky-note',
      targetId: note.id,
      details: { tags: note.tags, contentLength: note.content.length },
    });
  };

  return (
    <div className="panel-body">
      <DesktopWidgetLauncher type="notes" />

      <div className="card section-card">
        <div className="card-title">新建便签</div>
        <textarea
          className="textarea"
          placeholder="写下你的想法... 支持 Markdown 格式"
          value={newNoteContent}
          onChange={(event) => setNewNoteContent(event.target.value)}
        />
        <div className={`color-picker ${colorsExpanded ? 'expanded' : 'collapsed'}`}>
          {NOTE_COLORS.map((color) => (
            <button
              key={color.value}
              className={`color-swatch ${selectedColor === color.value ? 'active' : ''}`}
              onClick={() => setSelectedColor(color.value)}
              style={{ background: color.value }}
              title={color.name}
              aria-label={`选择${color.name}便签颜色`}
            />
          ))}
        </div>
        <button
          type="button"
          className="color-picker-toggle"
          onClick={() => setColorsExpanded((expanded) => !expanded)}
          aria-expanded={colorsExpanded}
        >
          <span>{colorsExpanded ? '收起配色' : '展开更多配色'}</span>
          <span className="color-picker-toggle-count">{NOTE_COLORS.length} 色</span>
        </button>
        <input
          type="text"
          className="input"
          placeholder="标签（用逗号分隔）"
          value={newNoteTags}
          onChange={(event) => setNewNoteTags(event.target.value)}
        />
        <button className="btn btn-primary full-width" onClick={handleAddNote}>
          添加便签
        </button>
      </div>

      <div className="notes-toolbar">
        <input
          type="search"
          className="input notes-search-input"
          placeholder="搜索便签内容或标签"
          value={searchText}
          onChange={(event) => setSearchText(event.target.value)}
          aria-label="搜索便签"
        />
        <span className="notes-count">
          {searchText.trim() ? `${visibleNotes.length} / ${stickyNotes.length}` : `${stickyNotes.length} 条`}
        </span>
      </div>

      <div className="stack-list">
        {stickyNotes.length === 0 ? (
          <div className="empty-state">
            <div className="empty-state-icon">📝</div>
            <p>还没有便签</p>
            <p className="empty-state-tip">创建第一个便签开始记录吧</p>
          </div>
        ) : visibleNotes.length === 0 ? (
          <div className="empty-state compact-empty">
            <div className="empty-state-icon">🔎</div>
            <p>没有找到匹配的便签</p>
            <p className="empty-state-tip">换个关键词试试内容或标签</p>
          </div>
        ) : (
          visibleNotes.map((note) => (
            <div key={note.id} className="card note-card" style={getNoteCardStyle(note)}>
              {editingId === note.id ? (
                <div>
                  <textarea
                    className="textarea"
                    value={editContent}
                    onChange={(event) => setEditContent(event.target.value)}
                  />
                  <input
                    type="text"
                    className="input"
                    placeholder="标签（用逗号分隔）"
                    value={editTags}
                    onChange={(event) => setEditTags(event.target.value)}
                    aria-label="编辑便签标签"
                  />
                  <div className="row-wrap compact-row">
                    <button className="btn btn-primary compact-btn" onClick={handleSaveEdit}>
                      保存
                    </button>
                    <button className="btn btn-secondary compact-btn" onClick={() => setEditingId(null)}>
                      取消
                    </button>
                  </div>
                </div>
              ) : (
                <div className="markdown-note" dangerouslySetInnerHTML={renderMarkdown(note.content)} />
              )}

              <div className="note-footer">
                <div className="note-footer-meta">
                  <span className="note-updated-time">更新于 {formatNoteUpdatedTime(note.updatedAt ?? note.createdAt)}</span>
                  {editingId !== note.id && note.tags.length > 0 && (
                    <div className="tag-list">
                      {note.tags.map((tag) => (
                        <span key={tag} className="note-tag">
                          {tag}
                        </span>
                      ))}
                    </div>
                  )}
                </div>
                <div className="row-wrap action-row">
                  <button className="icon-btn note-action-btn" onClick={() => handleEditNote(note)} title="编辑便签" aria-label="编辑便签">
                    ✏️
                  </button>
                  <button className="icon-btn note-action-btn" onClick={() => handleRemoveNote(note)} title="删除便签" aria-label="删除便签">
                    🗑️
                  </button>
                </div>
              </div>

              {note.relatedToSummary && <span className="badge badge-info note-summary-badge">已关联今日总结</span>}
            </div>
          ))
        )}
      </div>
    </div>
  );
}

export default NotesPanel;
