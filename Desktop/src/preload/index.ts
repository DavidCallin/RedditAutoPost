import { contextBridge, ipcRenderer } from 'electron';

const ALLOWED_CHANNELS = new Set([
  // Campaigns
  'campaigns:list', 'campaigns:get', 'campaigns:create', 'campaigns:update', 'campaigns:delete', 'campaigns:duplicate',
  // Posts
  'posts:list', 'posts:get', 'posts:create', 'posts:update', 'posts:delete',
  // Accounts
  'accounts:list', 'accounts:get', 'accounts:create', 'accounts:update', 'accounts:delete',
  'accounts:openBrowser', 'accounts:checkSession',
  // Publish
  'publish:direct',
  // Browsers
  'browsers:list', 'browsers:close', 'browsers:closeAll',
  // Subreddits
  'subreddits:list', 'subreddits:get', 'subreddits:create', 'subreddits:update', 'subreddits:delete', 'subreddits:search',
  // Publications
  'publications:list', 'publications:get', 'publications:cancel', 'publications:retry',
  // Schedules
  'schedules:list', 'schedules:create', 'schedules:update', 'schedules:delete', 'schedules:cancel',
  // Reports
  'reports:list', 'reports:get', 'reports:export', 'reports:campaign',
  // Logs
  'logs:list', 'logs:campaign', 'logs:publication',
  // Settings
  'settings:get', 'settings:update', 'settings:reset',
  // Dashboard
  'dashboard:stats', 'dashboard:recent', 'dashboard:chartData',
  // Worker
  'worker:status', 'worker:start', 'worker:stop', 'worker:restart',
  // Advanced
  'advanced:auth', 'advanced:selectorStatus', 'advanced:selectorUpdate',
  'advanced:selectorDiagnose', 'advanced:selectorReset',
  // Events (push from main)
  'event:publicationProgress', 'event:workerState', 'event:log',
  // App
  'app:getPath', 'app:platform',
]);

function validateChannel(channel: string): void {
  if (!ALLOWED_CHANNELS.has(channel)) {
    throw new Error(`IPC channel not allowed: ${channel}`);
  }
}

const api = {
  invoke: (channel: string, ...args: unknown[]): Promise<unknown> => {
    validateChannel(channel);
    return ipcRenderer.invoke(channel, ...args);
  },

  on: (channel: string, callback: (...args: unknown[]) => void): (() => void) => {
    validateChannel(channel);
    const handler = (_event: Electron.IpcRendererEvent, ...args: unknown[]) => callback(...args);
    ipcRenderer.on(channel, handler);
    return () => ipcRenderer.removeListener(channel, handler);
  },

  once: (channel: string, callback: (...args: unknown[]) => void): void => {
    validateChannel(channel);
    ipcRenderer.once(channel, (_event, ...args) => callback(...args));
  },
};

contextBridge.exposeInMainWorld('electronAPI', api);

export type ElectronAPI = typeof api;
