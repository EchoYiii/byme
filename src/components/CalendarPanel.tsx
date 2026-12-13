import { useEffect, useMemo, useState } from 'react';
import { Lunar } from 'lunar-javascript';

const WEEKDAYS = ['日', '一', '二', '三', '四', '五', '六'];
const CALENDAR_REFRESH_MS = 60 * 1000;

interface CalendarPanelProps {
  date?: Date | string;
  className?: string;
}

function splitAlmanacList(value?: string[] | string | null): string[] {
  if (Array.isArray(value)) {
    return value.map((item) => item.trim()).filter(Boolean);
  }

  return value?.split(',').map((item) => item.trim()).filter(Boolean) ?? [];
}

function parseCalendarDate(date?: Date | string) {
  if (date instanceof Date) {
    return date;
  }

  if (date) {
    return new Date(`${date}T00:00:00`);
  }

  return new Date();
}

function CalendarPanel({ date, className = '' }: CalendarPanelProps) {
  const [liveDate, setLiveDate] = useState(new Date());
  const displayDate = useMemo(() => (date ? parseCalendarDate(date) : liveDate), [date, liveDate]);
  const lunarDate = useMemo(() => Lunar.fromDate(displayDate), [displayDate]);

  useEffect(() => {
    if (date) {
      return undefined;
    }

    const timer = window.setInterval(() => setLiveDate(new Date()), CALENDAR_REFRESH_MS);
    return () => window.clearInterval(timer);
  }, [date]);

  const solarTerm = lunarDate.getJieQi();
  const festivals = Array.from(
    new Set([...lunarDate.getFestivals(), solarTerm && solarTerm !== '0' ? solarTerm : null].filter((value): value is string => Boolean(value)))
  );
  const yiList = splitAlmanacList(lunarDate.getDayYi());
  const jiList = splitAlmanacList(lunarDate.getDayJi());
  const ganzhi = {
    year: lunarDate.getYearInGanZhi(),
    month: lunarDate.getMonthInGanZhi(),
    day: lunarDate.getDayInGanZhi(),
  };

  return (
    <div className={['calendar-panel', className].filter(Boolean).join(' ')}>
      <div className="calendar-header">
        <div className="solar-date">
          <span className="month">{displayDate.getMonth() + 1}月</span>
          <span className="day">{displayDate.getDate()}</span>
        </div>
        <div className="calendar-header-meta">
          <span className="calendar-section-label">当日黄历</span>
          <div className="weekday">星期{WEEKDAYS[displayDate.getDay()]}</div>
        </div>
      </div>

      {festivals.length > 0 && (
        <div className="festivals">
          {festivals.map((festival, index) => (
            <span key={`${festival}-${index}`} className="festival-tag">
              {festival}
            </span>
          ))}
        </div>
      )}

      <div className="lunar-info">
        <div className="lunar-date-row">
          <span className="lunar-year">{ganzhi.year}年</span>
          <span className="lunar-month">{lunarDate.getMonthInChinese()}月</span>
          <span className="lunar-day">{lunarDate.getDayInChinese()}</span>
        </div>
        <div className="ganzhi-row">
          干支: {ganzhi.year}年 {ganzhi.month}月 {ganzhi.day}日
        </div>
      </div>

      <div className="yi-ji-section">
        <div className="section-title">
          <span className="yi-label">宜</span>
          <span className="section-divider">|</span>
          <span className="ji-label">忌</span>
        </div>

        <div className="yi-ji-content">
          <div className="yi-list">
            {yiList.length > 0 ? (
              yiList.map((item, index) => (
                <span key={`${item}-${index}`} className="yi-item">
                  {item}
                </span>
              ))
            ) : (
              <span className="no-data">无</span>
            )}
          </div>

          <div className="ji-list">
            {jiList.length > 0 ? (
              jiList.map((item, index) => (
                <span key={`${item}-${index}`} className="ji-item">
                  {item}
                </span>
              ))
            ) : (
              <span className="no-data">无</span>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

export default CalendarPanel;
