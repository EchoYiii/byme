import { useEffect, useState } from 'react';
import { APP_VERSION } from '../constants/app';
import { useLingXiStore } from '../store/lingxiStore';
import { recordOperationHistory } from '../utils/history';
import { isHourlyNoteBubbleEnabled, setHourlyNoteBubbleEnabled } from '../utils/hourlyNoteBubble';
import OptionButton from './common/OptionButton';
import SpiritPanel from './SpiritPanel';
import type { AppStyle, ModelCallSettings, ModelProviderConfig, PrivacySettings } from '../types';

interface PrivacyToggleConfig {
  key: keyof Pick<PrivacySettings, 'screenTrackingEnabled' | 'cloudSyncEnabled' | 'showWhatSpiritSees'>;
  title: string;
  description: string;
}

const PRIVACY_TOGGLES: PrivacyToggleConfig[] = [
  {
    key: 'screenTrackingEnabled',
    title: '软件使用访问',
    description: '允许总结访问电脑上其他软件的前台使用时长和窗口标题，用于生成工作总结',
  },
  {
    key: 'cloudSyncEnabled',
    title: '云同步',
    description: '当前只保留开关状态，默认关闭',
  },
  {
    key: 'showWhatSpiritSees',
    title: '查看精灵视角',
    description: '查看 ByMe 当前如何理解你的活动分类',
  },
];

const APP_STYLE_OPTIONS: Array<{ key: AppStyle; title: string; description: string }> = [
  {
    key: 'classic',
    title: '经典',
    description: '温润清爽的陪伴感，适合日常记录与轻量工作。',
  },
  {
    key: 'sciFi',
    title: '科幻',
    description: '深空舱体、霓虹扫描线与发光边框，更适合沉浸专注。',
  },
  {
    key: 'forest',
    title: '森屿',
    description: '松针绿、晨雾和柔和纸感，适合安静整理灵感。',
  },
  {
    key: 'sunset',
    title: '日落',
    description: '焦糖、霞光和复古玻璃质感，适合温暖放松的工作节奏。',
  },
  {
    key: 'ink',
    title: '墨韵',
    description: '宣纸留白、墨色边线和朱砂点缀，适合克制专注的记录。',
  },
];

function SettingsPanel() {
  const {
    privacySettings,
    appearanceSettings,
    modelSettings,
    updatePrivacySettings,
    updateAppearanceStyle,
    updateModelSettings,
  } = useLingXiStore();
  const providerConfig = modelSettings.providers[modelSettings.modelProvider];
  const [apiKeyDraft, setApiKeyDraft] = useState('');
  const [apiKeyConfigured, setApiKeyConfigured] = useState(false);
  const [hourlyNoteBubbleEnabled, setHourlyNoteBubbleEnabledState] = useState(() => isHourlyNoteBubbleEnabled());

  useEffect(() => {
    let cancelled = false;
    void window.electronAPI?.hasModelApiKey().then((configured) => {
      if (!cancelled) setApiKeyConfigured(configured);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const persistApiKey = () => {
    const key = apiKeyDraft.trim();
    if (!key) return;
    void window.electronAPI?.setModelApiKey(key).then((ok) => {
      if (ok) {
        setApiKeyConfigured(true);
        setApiKeyDraft('');
        void recordOperationHistory({
          action: 'model_api_key_updated',
          scope: 'settings',
          targetType: 'model-setting',
          targetId: 'apiKey',
        });
      }
    });
  };

  const handlePrivacyToggle = (key: PrivacyToggleConfig['key']) => {
    const nextValue = !privacySettings[key];
    updatePrivacySettings({ [key]: nextValue });
    void recordOperationHistory({
      action: 'privacy_setting_toggled',
      scope: 'settings',
      targetType: 'privacy-setting',
      targetId: key,
      details: { value: nextValue },
    });
  };

  const handleHourlyNoteBubbleToggle = () => {
    const nextValue = !hourlyNoteBubbleEnabled;
    setHourlyNoteBubbleEnabled(nextValue);
    setHourlyNoteBubbleEnabledState(nextValue);
    void recordOperationHistory({
      action: 'hourly_note_bubble_setting_toggled',
      scope: 'settings',
      targetType: 'pet-setting',
      targetId: 'hourlyNoteBubbleEnabled',
      details: { value: nextValue },
    });
  };

  const handleStyleChange = (appStyle: AppStyle) => {
    if (appearanceSettings.appStyle === appStyle) return;

    updateAppearanceStyle(appStyle);
    void recordOperationHistory({
      action: 'appearance_style_changed',
      scope: 'settings',
      targetType: 'appearance-style',
      targetId: appStyle,
      details: { value: appStyle },
    });
  };

  const handleModelToggle = (key: keyof Pick<ModelCallSettings, 'enabled' | 'disableResponseStorage'>) => {
    const nextValue = !modelSettings[key];
    updateModelSettings({ [key]: nextValue });
    void recordOperationHistory({
      action: 'model_setting_toggled',
      scope: 'settings',
      targetType: 'model-setting',
      targetId: key,
      details: { value: nextValue },
    });
  };

  const handleModelFieldChange = (key: keyof Pick<ModelCallSettings, 'model' | 'modelReasoningEffort'>, value: string) => {
    updateModelSettings({ [key]: value } as Partial<ModelCallSettings>);
  };

  const handleProviderFieldChange = (key: keyof Pick<ModelProviderConfig, 'baseUrl'>, value: string) => {
    const currentProvider = providerConfig ?? {
      name: modelSettings.modelProvider,
      wireApi: 'responses',
      baseUrl: '',
      requiresOpenAiAuth: true,
    };

    updateModelSettings({
      providers: {
        ...modelSettings.providers,
        [modelSettings.modelProvider]: {
          ...currentProvider,
          [key]: value,
        },
      },
    });
  };

  return (
    <div className="panel-body settings-panel-body">
      <div className="settings-section-heading">精灵 · 翠羽</div>
      <SpiritPanel />

      <div className="card section-card">
        <div className="card-title">桌面气泡</div>
        <div className="settings-list">
          <div className="settings-row last">
            <div>
              <div className="settings-row-title">便签气泡提醒</div>
              <div className="muted-text">开启后，翠羽会每隔一段时间随机展示一条便签；关闭后不再弹出气泡。</div>
            </div>
            <OptionButton
              className="settings-toggle-btn"
              active={hourlyNoteBubbleEnabled}
              onClick={handleHourlyNoteBubbleToggle}
            >
              {hourlyNoteBubbleEnabled ? '开启' : '关闭'}
            </OptionButton>
          </div>
        </div>
      </div>

      <div className="card section-card style-settings-card">
        <div className="card-title">风格设置</div>
        <div className="style-choice-grid" role="radiogroup" aria-label="界面风格">
          {APP_STYLE_OPTIONS.map((option) => {
            const active = appearanceSettings.appStyle === option.key;

            return (
              <button
                key={option.key}
                type="button"
                className={`style-choice ${active ? 'active' : ''} style-choice-${option.key}`}
                onClick={() => handleStyleChange(option.key)}
                role="radio"
                aria-checked={active}
              >
                <span className="style-preview" aria-hidden="true">
                  <span />
                  <span />
                  <span />
                </span>
                <span className="style-choice-copy">
                  <span className="style-choice-title">{option.title}</span>
                  <span className="style-choice-description">{option.description}</span>
                </span>
                <span className="style-choice-status">{active ? '当前' : '切换'}</span>
              </button>
            );
          })}
        </div>
      </div>

      <div className="card section-card model-settings-card">
        <div className="card-title">模型调用配置</div>
        <div className="settings-list">
          <div className="settings-row">
            <div>
              <div className="settings-row-title">启用模型输出</div>
              <div className="muted-text">开启后，ByMe 会调用已配置模型生成今日总结里的文字内容。</div>
            </div>
            <OptionButton className="settings-toggle-btn" active={modelSettings.enabled} onClick={() => handleModelToggle('enabled')}>
              {modelSettings.enabled ? '开启' : '关闭'}
            </OptionButton>
          </div>

          <div className="settings-row last">
            <div>
              <div className="settings-row-title">禁用响应存储</div>
              <div className="muted-text">请求模型时附带不保存响应的配置。</div>
            </div>
            <OptionButton
              className="settings-toggle-btn"
              active={modelSettings.disableResponseStorage}
              onClick={() => handleModelToggle('disableResponseStorage')}
            >
              {modelSettings.disableResponseStorage ? '开启' : '关闭'}
            </OptionButton>
          </div>
        </div>

        <div className="model-config-grid">
          <label className="model-config-field">
            <span>模型</span>
            <input
              className="input"
              value={modelSettings.model}
              onChange={(event) => handleModelFieldChange('model', event.target.value)}
            />
          </label>

          <label className="model-config-field">
            <span>推理强度</span>
            <select
              className="input"
              value={modelSettings.modelReasoningEffort}
              onChange={(event) => handleModelFieldChange('modelReasoningEffort', event.target.value)}
            >
              <option value="minimal">minimal</option>
              <option value="low">low</option>
              <option value="medium">medium</option>
              <option value="high">high</option>
            </select>
          </label>

          <label className="model-config-field">
            <span>模型服务商</span>
            <input className="input" value={modelSettings.modelProvider} readOnly />
          </label>

          <label className="model-config-field">
            <span>接口类型</span>
            <input className="input" value={providerConfig?.wireApi ?? 'responses'} readOnly />
          </label>

          <label className="model-config-field model-config-field-wide">
            <span>Base URL</span>
            <input
              className="input"
              value={providerConfig?.baseUrl ?? ''}
              onChange={(event) => handleProviderFieldChange('baseUrl', event.target.value)}
            />
          </label>

          <label className="model-config-field">
            <span>认证方式</span>
            <input className="input" value={modelSettings.preferredAuthMethod} readOnly />
          </label>

          <label className="model-config-field model-config-field-wide">
            <span>API Key{apiKeyConfigured ? '（已配置）' : '（未配置）'}</span>
            <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
              <input
                className="input"
                type="password"
                placeholder={apiKeyConfigured ? '留空则不修改' : '请输入 API Key'}
                value={apiKeyDraft}
                onChange={(event) => setApiKeyDraft(event.target.value)}
              />
              <button type="button" className="btn btn-primary" onClick={persistApiKey} disabled={!apiKeyDraft.trim()}>
                保存
              </button>
            </div>
          </label>
        </div>
      </div>

      <div className="card section-card">
        <div className="card-title">隐私设置</div>

        <div className="settings-list">
          {PRIVACY_TOGGLES.map((toggle, index) => (
            <div key={toggle.key} className={`settings-row ${index === PRIVACY_TOGGLES.length - 1 ? 'last' : ''}`}>
              <div>
                <div className="settings-row-title">{toggle.title}</div>
                <div className="muted-text">{toggle.description}</div>
              </div>
              <OptionButton className="settings-toggle-btn" active={privacySettings[toggle.key]} onClick={() => handlePrivacyToggle(toggle.key)}>
                {privacySettings[toggle.key] ? '开启' : '关闭'}
              </OptionButton>
            </div>
          ))}
        </div>

        <div className="privacy-indicator">
          <div className="privacy-indicator-icon"></div>
          <span className="privacy-indicator-text">原始数据仅在本地处理，不会自动上传</span>
        </div>
      </div>

      <div className="card">
        <div className="card-title">关于</div>
        <div className="about-text">
          <p>ByMe v{APP_VERSION}</p>
          <p>翠羽会一直作为你的唯一桌面伙伴陪伴工作。</p>
          <p>精灵状态已整合进设置，可在这里随时查看与调整。</p>
        </div>
      </div>
    </div>
  );
}

export default SettingsPanel;
