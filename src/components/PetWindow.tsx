import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import SpiritCharacter from './SpiritCharacter';
import { useLingXiStore } from '../store/lingxiStore';
import { recordOperationHistory } from '../utils/history';
import {
  HOURLY_NOTE_BUBBLE_ENABLED_KEY,
  HOURLY_NOTE_POPUP_LAST_HOUR_KEY,
  HOURLY_NOTE_POPUP_LAST_NOTE_KEY,
  buildNoteBubbleCandidates,
  getCurrentHourKey,
  getMsUntilNextHour,
  isHourlyNoteBubbleEnabled,
  pickRandomNoteBubble,
  type HourlyNoteBubble,
} from '../utils/hourlyNoteBubble';

function PetWindow() {
  const { stickyNotes } = useLingXiStore();
  const [isDragging, setIsDragging] = useState(false);
  const [popup, setPopup] = useState<HourlyNoteBubble | null>(null);
  const dragOffset = useRef({ x: 0, y: 0 });
  const hasMoved = useRef(false);
  const lastPosition = useRef({ x: 0, y: 0 });
  const candidates = useMemo(() => buildNoteBubbleCandidates(stickyNotes), [stickyNotes]);
  const candidatesRef = useRef(candidates);

  useEffect(() => {
    candidatesRef.current = candidates;
  }, [candidates]);

  useEffect(() => {
    if (candidates.length === 0) {
      setPopup(null);
    }
  }, [candidates.length]);

  useEffect(() => {
    void window.electronAPI?.setPetBubbleVisible(Boolean(popup));
  }, [popup]);

  // 设置面板在另一个窗口，开关变更通过 storage 事件实时同步；
  // 关闭时立刻收起已经显示的气泡，不必等它自己超时消失。
  useEffect(() => {
    const handleStorageChange = (event: StorageEvent) => {
      if (event.key && event.key !== HOURLY_NOTE_BUBBLE_ENABLED_KEY) return;
      if (!isHourlyNoteBubbleEnabled()) {
        setPopup(null);
      }
    };

    window.addEventListener('storage', handleStorageChange);
    return () => window.removeEventListener('storage', handleStorageChange);
  }, []);

  useEffect(() => {
    let startupTimeoutId = 0;
    let hourlyTimeoutId = 0;
    let hideTimeoutId = 0;

    const showHourlyNote = (force = false) => {
      // 每次触发都重新读取共享开关，保证设置里关掉后立即不再弹出。
      if (!isHourlyNoteBubbleEnabled()) {
        setPopup(null);
        return;
      }

      const currentCandidates = candidatesRef.current;
      if (currentCandidates.length === 0) return;

      const hourKey = getCurrentHourKey();
      if (!force && window.localStorage.getItem(HOURLY_NOTE_POPUP_LAST_HOUR_KEY) === hourKey) {
        return;
      }

      const selected = pickRandomNoteBubble(currentCandidates);
      window.localStorage.setItem(HOURLY_NOTE_POPUP_LAST_HOUR_KEY, hourKey);
      window.localStorage.setItem(HOURLY_NOTE_POPUP_LAST_NOTE_KEY, selected.noteId);
      setPopup(selected);
      void recordOperationHistory({
        action: 'hourly_note_bubble_shown',
        scope: 'pet',
        targetType: 'sticky-note',
        targetId: selected.noteId,
      });

      window.clearTimeout(hideTimeoutId);
      hideTimeoutId = window.setTimeout(() => setPopup(null), 16000);
    };

    const scheduleNextHour = () => {
      hourlyTimeoutId = window.setTimeout(() => {
        showHourlyNote();
        scheduleNextHour();
      }, getMsUntilNextHour());
    };

    startupTimeoutId = window.setTimeout(() => showHourlyNote(true), 2500);
    scheduleNextHour();

    return () => {
      window.clearTimeout(startupTimeoutId);
      window.clearTimeout(hourlyTimeoutId);
      window.clearTimeout(hideTimeoutId);
      void window.electronAPI?.setPetBubbleVisible(false);
    };
  }, []);

  const handleClick = () => {
    const shouldOpenPanel = !hasMoved.current;
    hasMoved.current = false;

    if (shouldOpenPanel && window.electronAPI) {
      window.electronAPI.sendPetClicked();
    }
  };

  const handleMouseDown = (event: React.MouseEvent) => {
    setIsDragging(true);
    hasMoved.current = false;
    window.electronAPI?.sendPetDragStart();
    dragOffset.current = { x: event.clientX, y: event.clientY };
    lastPosition.current = { x: event.screenX, y: event.screenY };
  };

  const handleMouseMove = (event: React.MouseEvent) => {
    if (!isDragging || !window.electronAPI) return;

    const newX = event.screenX - dragOffset.current.x;
    const newY = event.screenY - dragOffset.current.y;
    window.electronAPI.movePet(newX, newY);

    const dx = Math.abs(event.screenX - lastPosition.current.x);
    const dy = Math.abs(event.screenY - lastPosition.current.y);
    if (dx > 5 || dy > 5) {
      hasMoved.current = true;
    }

    lastPosition.current = { x: event.screenX, y: event.screenY };
  };

  const handleMouseUp = () => {
    if (isDragging && window.electronAPI) {
      window.electronAPI.sendPetDragEnd(
        lastPosition.current.x - dragOffset.current.x,
        lastPosition.current.y - dragOffset.current.y
      );
    }

    setIsDragging(false);
  };

  const bubbleStyle = popup
    ? ({
        '--hourly-note-bubble-surface': popup.noteColor,
      } as CSSProperties)
    : undefined;

  return (
    <div
      className={`pet-window-shell ${popup ? 'has-bubble' : ''} ${isDragging ? 'is-dragging' : ''}`}
      aria-label="ByMe-随时随地记录灵感"
      onClick={handleClick}
      onMouseDown={handleMouseDown}
      onMouseMove={handleMouseMove}
      onMouseUp={handleMouseUp}
      onMouseLeave={handleMouseUp}
    >
      {popup && (
        <div
          className="hourly-note-toast pet-note-bubble"
          style={bubbleStyle}
          role="status"
          aria-live="polite"
          onClick={(event) => event.stopPropagation()}
          onMouseDown={(event) => event.stopPropagation()}
        >
          <div className="hourly-note-toast-text">{popup.content}</div>
          <button
            className="hourly-note-toast-close"
            onClick={(event) => {
              event.stopPropagation();
              setPopup(null);
            }}
            onMouseDown={(event) => event.stopPropagation()}
            aria-label="关闭便签气泡"
          >
            ×
          </button>
        </div>
      )}
      <div className="pet-sprite-hit-area">
        <div className="pet-orbit" aria-hidden="true" />
        <SpiritCharacter size={92} bare />
      </div>
    </div>
  );
}

export default PetWindow;
