// Shared types used across main, renderer, and worker processes

export type CampaignStatus =
  | 'draft'
  | 'preparing'
  | 'searching'
  | 'awaiting_validation'
  | 'scheduled'
  | 'running'
  | 'completed'
  | 'completed_with_errors'
  | 'cancelled';

export type PublicationStatus =
  | 'pending'
  | 'running'
  | 'published'
  | 'failed'
  | 'manual_action_required'
  | 'skipped'
  | 'cancelled'
  | 'verification_required';

export type PostType = 'text' | 'link';

export type PublicationMode = 'manual' | 'automatic';

export type AccountStatus = 'connected' | 'disconnected' | 'expired' | 'unknown';

export type ScheduleStatus = 'pending' | 'running' | 'completed' | 'executed' | 'failed' | 'cancelled' | 'expired';

export type WorkerStatus = 'running' | 'stopped' | 'error' | 'starting';

export interface RedditAccount {
  id: string;
  username: string;
  profilePath: string;
  status: AccountStatus;
  lastConnected: string | null;
  lastUsed: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface Campaign {
  id: string;
  name: string;
  description: string;
  accountId: string | null;
  status: CampaignStatus;
  keywords: string;
  title: string;
  content: string;
  url: string;
  targetCount: number;
  mode: PublicationMode;
  scheduledAt: string | null;
  timezone: string;
  createdAt: string;
  updatedAt: string;
}

export interface Post {
  id: string;
  name: string;
  campaignId: string | null;
  accountId: string | null;
  title: string;
  content: string;
  url: string;
  type: PostType;
  isDraft: boolean;
  isTemplate: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface Subreddit {
  id: string;
  name: string;
  subscribers: number | null;
  postType: string;
  rules: string;
  accessibility: string;
  lastChecked: string | null;
  createdAt: string;
}

export interface CampaignSubreddit {
  id: string;
  campaignId: string;
  subredditId: string;
  selected: boolean;
  validated: boolean;
  exclusionReason: string;
  subreddit?: Subreddit;
}

export interface Publication {
  id: string;
  campaignId: string;
  postId: string;
  subredditId: string;
  accountId: string;
  status: PublicationStatus;
  publishedUrl: string;
  error: string;
  screenshotPath: string;
  scheduledAt: string | null;
  executedAt: string | null;
  createdAt: string;
  updatedAt: string;
  subreddit?: Subreddit;
  campaign?: Campaign;
  post?: Post;
  account?: RedditAccount;
}

export interface Schedule {
  id: string;
  campaignId: string;
  scheduledAt: string;
  timezone: string;
  status: ScheduleStatus;
  executedAt: string | null;
  createdAt: string;
  campaign?: Campaign;
}

export interface Report {
  id: string;
  campaignId: string;
  totalSearched: number;
  totalSelected: number;
  totalSucceeded: number;
  totalFailed: number;
  totalSkipped: number;
  duration: number;
  filePath: string;
  createdAt: string;
  campaign?: Campaign;
}

export interface ExecutionLog {
  id: string;
  campaignId: string | null;
  publicationId: string | null;
  level: 'info' | 'warn' | 'error' | 'debug';
  event: string;
  message: string;
  metadata: string;
  createdAt: string;
}

export interface AppSettings {
  searchSubredditCount: number;
  searchMinSubscribers: number;
  searchPageCount: number;
  searchCandidateFactor: number;
  searchDelayMs: number;
  pubMode: PublicationMode;
  pubDelayMs: number;
  pubMaxCount: number;
  chromePath: string;
  chromeDebugPort: number;
  storageDbPath: string;
  storageReportsDir: string;
  storageCapturesDir: string;
  appTimezone: string;
  workerAutoStart: boolean;
}

export interface DashboardStats {
  totalCampaigns: number;
  totalPublished: number;
  totalFailed: number;
  totalPending: number;
  totalSubreddits: number;
  totalAccounts: number;
}

export interface WorkerState {
  status: WorkerStatus;
  pid: number | null;
  uptime: number | null;
  pendingTasks: number;
  lastError: string | null;
}
