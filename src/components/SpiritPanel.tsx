import {
  MOOD_LABELS,
  MOOD_STATES,
  TIME_SLOT_LABELS,
  WEATHER_LABELS,
  WORK_STATES,
  WORK_STATE_LABELS,
} from '../constants/app';
import { useLingXiStore } from '../store/lingxiStore';
import { recordOperationHistory } from '../utils/history';
import OptionButton from './common/OptionButton';
import SpiritCharacter from './SpiritCharacter';
import type { MoodState, WeatherInfo, WorkState } from '../types';

const WEATHER_OPTIONS: WeatherInfo['condition'][] = ['sunny', 'cloudy', 'rainy', 'snowy', 'night'];

function SpiritPanel() {
  const { workState, mood, weather, timeSlot, setWorkState, setMood, setWeather } = useLingXiStore();

  const handleSetWorkState = (nextWorkState: WorkState) => {
    setWorkState(nextWorkState);
    void recordOperationHistory({
      action: 'spirit_work_state_changed',
      scope: 'spirit',
      targetType: 'work-state',
      targetId: nextWorkState,
      details: { label: WORK_STATE_LABELS[nextWorkState] },
    });
  };

  const handleSetMood = (nextMood: MoodState) => {
    setMood(nextMood);
    void recordOperationHistory({
      action: 'spirit_mood_changed',
      scope: 'spirit',
      targetType: 'mood',
      targetId: nextMood,
      details: { label: MOOD_LABELS[nextMood] },
    });
  };

  const handleSetWeather = (condition: WeatherInfo['condition']) => {
    setWeather({ condition });
    void recordOperationHistory({
      action: 'spirit_weather_changed',
      scope: 'spirit',
      targetType: 'weather',
      targetId: condition,
      details: { label: WEATHER_LABELS[condition] },
    });
  };

  return (
    <div className="settings-spirit-section">
      <div className="card section-card spirit-hero">
        <div className="spirit-hero-visual">
          <SpiritCharacter size={132} />
        </div>
        <div className="spirit-status">
          <h3>翠羽</h3>
          <p>轻盈陪伴，专注守在你身边。</p>
        </div>
      </div>

      <div className="card section-card">
        <div className="card-title">当前状态</div>
        <div className="card-grid">
          <div className="card-item">
            <div className="card-item-label">工作状态</div>
            <div className="card-item-value">{WORK_STATE_LABELS[workState]}</div>
          </div>
          <div className="card-item">
            <div className="card-item-label">时段</div>
            <div className="card-item-value">{TIME_SLOT_LABELS[timeSlot]}</div>
          </div>
          <div className="card-item">
            <div className="card-item-label">天气</div>
            <div className="card-item-value">{WEATHER_LABELS[weather.condition]}</div>
          </div>
          <div className="card-item">
            <div className="card-item-label">情绪</div>
            <div className="card-item-value">{MOOD_LABELS[mood]}</div>
          </div>
        </div>
      </div>

      <div className="card section-card spirit-state-editor">
        <div className="card-title">设置精灵状态</div>
        <div className="control-group">
          <div className="card-item-label">工作状态</div>
          <div className="row-wrap compact-row">
            {WORK_STATES.map((state) => (
              <OptionButton key={state} active={workState === state} onClick={() => handleSetWorkState(state)}>
                {WORK_STATE_LABELS[state]}
              </OptionButton>
            ))}
          </div>
        </div>
        <div className="control-group">
          <div className="card-item-label">情绪</div>
          <div className="row-wrap compact-row">
            {MOOD_STATES.map((state) => (
              <OptionButton key={state} active={mood === state} onClick={() => handleSetMood(state)}>
                {MOOD_LABELS[state]}
              </OptionButton>
            ))}
          </div>
        </div>
        <div className="control-group last">
          <div className="card-item-label">环境</div>
          <div className="row-wrap compact-row">
            {WEATHER_OPTIONS.map((condition) => (
              <OptionButton key={condition} active={weather.condition === condition} onClick={() => handleSetWeather(condition)}>
                {WEATHER_LABELS[condition]}
              </OptionButton>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

export default SpiritPanel;
