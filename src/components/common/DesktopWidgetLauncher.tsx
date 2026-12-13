import type { DesktopWidgetType } from '../../types';
import { recordOperationHistory } from '../../utils/history';

const LABELS: Record<DesktopWidgetType, string> = {
  todos: '固定 ToDo 到桌面',
  notes: '固定便签到桌面',
  reminders: '固定提醒到桌面',
};

function DesktopWidgetLauncher({ type }: { type: DesktopWidgetType }) {
  const label = LABELS[type];

  const handlePin = async () => {
    const result = await window.electronAPI?.showDesktopWidget(type);
    void recordOperationHistory({
      action: result?.ok ? 'desktop_widget_pin_clicked' : 'desktop_widget_pin_failed',
      scope: 'desktop-widget',
      targetType: 'desktop-widget',
      targetId: type,
      details: result?.ok ? undefined : { reason: result?.reason ?? 'electron_api_unavailable' },
    });
  };

  return (
    <div className="desktop-widget-launcher">
      <button className="desktop-widget-launcher-btn" onClick={() => void handlePin()} title={label} aria-label={label}>
        {label}
      </button>
    </div>
  );
}

export default DesktopWidgetLauncher;
