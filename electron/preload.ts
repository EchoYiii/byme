import { contextBridge, ipcRenderer } from 'electron';

contextBridge.exposeInMainWorld('electronAPI', {
  hideWindow: () => ipcRenderer.invoke('hide-window'),
  showMainWindow: () => ipcRenderer.invoke('show-main-window'),
  showMainWindowTab: (tab: string) => ipcRenderer.invoke('show-main-window-tab', tab),
  getMainWindowBounds: () => ipcRenderer.invoke('get-main-window-bounds'),
  resizeMainWindow: (bounds: unknown) => ipcRenderer.invoke('resize-main-window', bounds),
  showDesktopWidget: (type: string) => ipcRenderer.invoke('show-desktop-widget', type),
  closeDesktopWidget: (type: string) => ipcRenderer.invoke('close-desktop-widget', type),
  getAppPath: () => ipcRenderer.invoke('get-app-path'),
  getPetPosition: () => ipcRenderer.invoke('get-pet-position'),
  movePet: (x: number, y: number) => ipcRenderer.invoke('move-pet', x, y),
  setPetBubbleVisible: (visible: boolean) => ipcRenderer.invoke('set-pet-bubble-visible', visible),
  setModelApiKey: (key: string) => ipcRenderer.invoke('set-model-api-key', key),
  hasModelApiKey: () => ipcRenderer.invoke('has-model-api-key'),
  getDailyAppUsage: (date?: string) => ipcRenderer.invoke('get-daily-app-usage', date),
  setAppUsageTrackingEnabled: (enabled: boolean) => ipcRenderer.invoke('set-app-usage-tracking-enabled', enabled),
  generateModelContent: (input: unknown) => ipcRenderer.invoke('generate-model-content', input),
  writeObsidianFile: (input: unknown) => ipcRenderer.invoke('write-obsidian-file', input),
  showReminderNotification: (input: unknown) => ipcRenderer.invoke('show-reminder-notification', input),
  recordEditHistory: (input: unknown) => ipcRenderer.invoke('record-edit-history', input),
  recordOperationHistory: (input: unknown) => ipcRenderer.invoke('record-operation-history', input),
  listEditHistory: (query: unknown) => ipcRenderer.invoke('list-edit-history', query),
  listOperationHistory: (query: unknown) => ipcRenderer.invoke('list-operation-history', query),
  onPetClicked: (callback: () => void) => {
    ipcRenderer.on('pet-clicked', callback);
    return () => ipcRenderer.removeListener('pet-clicked', callback);
  },
  onShowSummary: (callback: () => void) => {
    ipcRenderer.on('show-summary', callback);
    return () => ipcRenderer.removeListener('show-summary', callback);
  },
  onShowSettings: (callback: () => void) => {
    ipcRenderer.on('show-settings', callback);
    return () => ipcRenderer.removeListener('show-settings', callback);
  },
  onShowAbout: (callback: () => void) => {
    ipcRenderer.on('show-about', callback);
    return () => ipcRenderer.removeListener('show-about', callback);
  },
  onShowReminders: (callback: () => void) => {
    ipcRenderer.on('show-reminders', callback);
    return () => ipcRenderer.removeListener('show-reminders', callback);
  },
  onShowTab: (callback: (tab: string) => void) => {
    const listener = (_event: Electron.IpcRendererEvent, tab: string) => callback(tab);
    ipcRenderer.on('show-tab', listener);
    return () => ipcRenderer.removeListener('show-tab', listener);
  },
  sendPetClicked: () => ipcRenderer.send('pet-clicked'),
  sendPetDragStart: () => ipcRenderer.send('pet-drag-start'),
  sendPetDragEnd: (x: number, y: number) => ipcRenderer.send('pet-drag-end', x, y),
});
