export const IPC_CHANNELS = {
  // Campaigns
  CAMPAIGNS_LIST: 'campaigns:list',
  CAMPAIGNS_GET: 'campaigns:get',
  CAMPAIGNS_CREATE: 'campaigns:create',
  CAMPAIGNS_UPDATE: 'campaigns:update',
  CAMPAIGNS_DELETE: 'campaigns:delete',
  CAMPAIGNS_DUPLICATE: 'campaigns:duplicate',
  CAMPAIGNS_UPDATE_STATUS: 'campaigns:updateStatus',

  // Posts
  POSTS_LIST: 'posts:list',
  POSTS_GET: 'posts:get',
  POSTS_CREATE: 'posts:create',
  POSTS_UPDATE: 'posts:update',
  POSTS_DELETE: 'posts:delete',
  POSTS_DUPLICATE: 'posts:duplicate',

  // Subreddits
  SUBREDDITS_LIST: 'subreddits:list',
  SUBREDDITS_GET: 'subreddits:get',
  SUBREDDITS_SEARCH: 'subreddits:search',
  SUBREDDITS_DELETE: 'subreddits:delete',
  SUBREDDITS_CAMPAIGN_LIST: 'subreddits:campaignList',
  SUBREDDITS_CAMPAIGN_UPDATE: 'subreddits:campaignUpdate',

  // Accounts
  ACCOUNTS_LIST: 'accounts:list',
  ACCOUNTS_GET: 'accounts:get',
  ACCOUNTS_CREATE: 'accounts:create',
  ACCOUNTS_UPDATE: 'accounts:update',
  ACCOUNTS_DELETE: 'accounts:delete',
  ACCOUNTS_OPEN_BROWSER: 'accounts:openBrowser',
  ACCOUNTS_CHECK_SESSION: 'accounts:checkSession',

  // Publications
  PUBLICATIONS_LIST: 'publications:list',
  PUBLICATIONS_GET: 'publications:get',
  PUBLICATIONS_QUEUE: 'publications:queue',
  PUBLICATIONS_CANCEL: 'publications:cancel',
  PUBLICATIONS_RETRY: 'publications:retry',

  // Schedules
  SCHEDULES_LIST: 'schedules:list',
  SCHEDULES_CREATE: 'schedules:create',
  SCHEDULES_UPDATE: 'schedules:update',
  SCHEDULES_DELETE: 'schedules:delete',
  SCHEDULES_CANCEL: 'schedules:cancel',

  // Reports
  REPORTS_LIST: 'reports:list',
  REPORTS_GET: 'reports:get',
  REPORTS_EXPORT: 'reports:export',
  REPORTS_CAMPAIGN: 'reports:campaign',

  // Execution Logs
  LOGS_LIST: 'logs:list',
  LOGS_CAMPAIGN: 'logs:campaign',
  LOGS_PUBLICATION: 'logs:publication',

  // Settings
  SETTINGS_GET: 'settings:get',
  SETTINGS_UPDATE: 'settings:update',
  SETTINGS_RESET: 'settings:reset',

  // Dashboard
  DASHBOARD_STATS: 'dashboard:stats',
  DASHBOARD_RECENT: 'dashboard:recent',
  DASHBOARD_CHART_DATA: 'dashboard:chartData',

  // Worker
  WORKER_STATUS: 'worker:status',
  WORKER_START: 'worker:start',
  WORKER_STOP: 'worker:stop',
  WORKER_RESTART: 'worker:restart',

  // Advanced settings (hidden page)
  ADVANCED_AUTH: 'advanced:auth',
  ADVANCED_SELECTOR_STATUS: 'advanced:selectorStatus',
  ADVANCED_SELECTOR_UPDATE: 'advanced:selectorUpdate',
  ADVANCED_SELECTOR_DIAGNOSE: 'advanced:selectorDiagnose',
  ADVANCED_SELECTOR_RESET: 'advanced:selectorReset',

  // Events (main -> renderer)
  EVENT_PUBLICATION_PROGRESS: 'event:publicationProgress',
  EVENT_WORKER_STATE: 'event:workerState',
  EVENT_LOG: 'event:log',

  // Publish direct
  PUBLISH_DIRECT: 'publish:direct',

  // Browsers
  BROWSERS_LIST: 'browsers:list',
  BROWSERS_CLOSE: 'browsers:close',
  BROWSERS_CLOSE_ALL: 'browsers:closeAll',

  // App
  APP_GET_PATH: 'app:getPath',
  APP_PLATFORM: 'app:platform',
} as const;

export const DEFAULT_SETTINGS: Record<string, string> = {
  'search.subredditCount': '3',
  'search.minSubscribers': '1000',
  'search.pageCount': '2',
  'search.candidateFactor': '3',
  'search.delayMs': '7000',
  'pub.mode': 'manual',
  'pub.delayMs': '60000',
  'pub.maxCount': '10',
  'chrome.path': '',
  'chrome.debugPort': '9222',
  'chrome.headless': 'false',
  'app.timezone': Intl.DateTimeFormat().resolvedOptions().timeZone,
  'worker.autoStart': 'true',
};

export const CAMPAIGN_STATUS_LABELS: Record<string, string> = {
  draft: 'Brouillon',
  preparing: 'En préparation',
  searching: 'Recherche en cours',
  awaiting_validation: 'En attente de validation',
  scheduled: 'Programmée',
  running: 'En cours',
  completed: 'Terminée',
  completed_with_errors: 'Terminée avec erreurs',
  cancelled: 'Annulée',
};

export const PUBLICATION_STATUS_LABELS: Record<string, string> = {
  pending: 'En attente',
  running: 'En cours',
  published: 'Publié',
  failed: 'Échec',
  manual_action_required: 'Action manuelle requise',
  skipped: 'Ignoré',
  cancelled: 'Annulé',
  verification_required: 'Vérification requise',
};
