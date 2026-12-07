import { describe, it, expect } from 'vitest';
import { IPC_CHANNELS, DEFAULT_SETTINGS, CAMPAIGN_STATUS_LABELS, PUBLICATION_STATUS_LABELS } from '../../src/shared/constants/index';

describe('IPC_CHANNELS', () => {
  it('has unique channel names', () => {
    const values = Object.values(IPC_CHANNELS);
    const unique = new Set(values);
    expect(unique.size).toBe(values.length);
  });

  it('has all required categories', () => {
    const channels = Object.keys(IPC_CHANNELS);
    expect(channels.some((c) => c.startsWith('CAMPAIGNS_'))).toBe(true);
    expect(channels.some((c) => c.startsWith('POSTS_'))).toBe(true);
    expect(channels.some((c) => c.startsWith('ACCOUNTS_'))).toBe(true);
    expect(channels.some((c) => c.startsWith('SUBREDDITS_'))).toBe(true);
    expect(channels.some((c) => c.startsWith('PUBLICATIONS_'))).toBe(true);
    expect(channels.some((c) => c.startsWith('SCHEDULES_'))).toBe(true);
    expect(channels.some((c) => c.startsWith('REPORTS_'))).toBe(true);
    expect(channels.some((c) => c.startsWith('SETTINGS_'))).toBe(true);
    expect(channels.some((c) => c.startsWith('WORKER_'))).toBe(true);
    expect(channels.some((c) => c.startsWith('ADVANCED_'))).toBe(true);
  });
});

describe('DEFAULT_SETTINGS', () => {
  it('has all required keys', () => {
    expect(DEFAULT_SETTINGS['search.subredditCount']).toBeDefined();
    expect(DEFAULT_SETTINGS['search.minSubscribers']).toBeDefined();
    expect(DEFAULT_SETTINGS['pub.mode']).toBeDefined();
    expect(DEFAULT_SETTINGS['chrome.debugPort']).toBeDefined();
    expect(DEFAULT_SETTINGS['worker.autoStart']).toBeDefined();
  });
});

describe('Status labels', () => {
  it('has labels for all campaign statuses', () => {
    const statuses = ['draft', 'preparing', 'searching', 'awaiting_validation', 'scheduled', 'running', 'completed', 'completed_with_errors', 'cancelled'];
    for (const s of statuses) {
      expect(CAMPAIGN_STATUS_LABELS[s]).toBeDefined();
    }
  });

  it('has labels for all publication statuses', () => {
    const statuses = ['pending', 'running', 'published', 'failed', 'manual_action_required', 'skipped', 'cancelled', 'verification_required'];
    for (const s of statuses) {
      expect(PUBLICATION_STATUS_LABELS[s]).toBeDefined();
    }
  });
});
