import { ipcMain } from 'electron';
import { IPC_CHANNELS } from '../../shared/constants/index.js';
import { getDatabase } from '../services/database.js';
import {
  campaignCreateSchema,
  campaignUpdateSchema,
  campaignStatusSchema,
  postCreateSchema,
  postUpdateSchema,
  accountCreateSchema,
  accountUpdateSchema,
  scheduleCreateSchema,
  scheduleUpdateSchema,
  settingsUpdateSchema,
  settingsBulkUpdateSchema,
  paginationSchema,
  advancedAuthSchema,
} from '../../shared/validation/schemas.js';
import { DEFAULT_SETTINGS } from '../../shared/constants/index.js';
import { handleAdvancedAuth } from '../services/advanced-auth.js';
import { openBrowserForAccount, checkAccountSession, getActiveBrowsers, closeBrowserForAccount, closeAllBrowsers, publishDirect, type PublishDirectParams } from '../services/account-service.js';
import { app } from 'electron';
import path from 'path';
import crypto from 'crypto';

function handle(channel: string, handler: (...args: unknown[]) => Promise<unknown>): void {
  ipcMain.handle(channel, async (_event, ...args) => {
    try {
      return { success: true, data: await handler(...args) };
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Unknown error';
      console.error(`IPC ${channel} error:`, message);
      return { success: false, error: message };
    }
  });
}

export function registerIpcHandlers(): void {
  const db = getDatabase();

  // === CAMPAIGNS ===

  handle(IPC_CHANNELS.CAMPAIGNS_LIST, async (params?: unknown) => {
    const { page, pageSize, search, sortBy, sortOrder } = paginationSchema.parse(params ?? {});
    const where = {
      deletedAt: null,
      ...(search ? { name: { contains: search } } : {}),
    };
    const [items, total] = await Promise.all([
      db.campaign.findMany({
        where,
        include: { account: true },
        orderBy: { [sortBy || 'createdAt']: sortOrder },
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
      db.campaign.count({ where }),
    ]);
    return { items, total, page, pageSize };
  });

  handle(IPC_CHANNELS.CAMPAIGNS_GET, async (id: unknown) => {
    if (typeof id !== 'string') throw new Error('ID requis');
    return db.campaign.findUnique({
      where: { id },
      include: { account: true, subreddits: { include: { subreddit: true } }, publications: true },
    });
  });

  handle(IPC_CHANNELS.CAMPAIGNS_CREATE, async (data: unknown) => {
    const validated = campaignCreateSchema.parse(data);
    return db.campaign.create({ data: validated });
  });

  handle(IPC_CHANNELS.CAMPAIGNS_UPDATE, async (data: unknown) => {
    const { id, ...rest } = campaignUpdateSchema.parse(data);
    return db.campaign.update({ where: { id }, data: rest });
  });

  handle(IPC_CHANNELS.CAMPAIGNS_DELETE, async (id: unknown) => {
    if (typeof id !== 'string') throw new Error('ID requis');
    return db.campaign.update({ where: { id }, data: { deletedAt: new Date() } });
  });

  handle(IPC_CHANNELS.CAMPAIGNS_DUPLICATE, async (id: unknown) => {
    if (typeof id !== 'string') throw new Error('ID requis');
    const original = await db.campaign.findUnique({ where: { id } });
    if (!original) throw new Error('Campagne introuvable');
    const { id: _, createdAt, updatedAt, deletedAt, status, ...rest } = original;
    return db.campaign.create({
      data: { ...rest, name: `${rest.name} (copie)`, status: 'draft' },
    });
  });

  handle(IPC_CHANNELS.CAMPAIGNS_UPDATE_STATUS, async (data: unknown) => {
    const { id, status } = campaignStatusSchema.parse(data);
    return db.campaign.update({ where: { id }, data: { status } });
  });

  // === POSTS ===

  handle(IPC_CHANNELS.POSTS_LIST, async (params?: unknown) => {
    const { page, pageSize, search, sortOrder } = paginationSchema.parse(params ?? {});
    const where = search ? { name: { contains: search } } : {};
    const [items, total] = await Promise.all([
      db.post.findMany({
        where,
        include: { campaign: true, account: true },
        orderBy: { createdAt: sortOrder },
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
      db.post.count({ where }),
    ]);
    return { items, total, page, pageSize };
  });

  handle(IPC_CHANNELS.POSTS_GET, async (id: unknown) => {
    if (typeof id !== 'string') throw new Error('ID requis');
    return db.post.findUnique({ where: { id }, include: { campaign: true, account: true } });
  });

  handle(IPC_CHANNELS.POSTS_CREATE, async (data: unknown) => {
    const validated = postCreateSchema.parse(data);
    return db.post.create({ data: validated });
  });

  handle(IPC_CHANNELS.POSTS_UPDATE, async (data: unknown) => {
    const { id, ...rest } = postUpdateSchema.parse(data);
    return db.post.update({ where: { id }, data: rest });
  });

  handle(IPC_CHANNELS.POSTS_DELETE, async (id: unknown) => {
    if (typeof id !== 'string') throw new Error('ID requis');
    return db.post.delete({ where: { id } });
  });

  handle(IPC_CHANNELS.POSTS_DUPLICATE, async (id: unknown) => {
    if (typeof id !== 'string') throw new Error('ID requis');
    const original = await db.post.findUnique({ where: { id } });
    if (!original) throw new Error('Publication introuvable');
    const { id: _, createdAt, updatedAt, ...rest } = original;
    return db.post.create({ data: { ...rest, name: `${rest.name} (copie)` } });
  });

  // === ACCOUNTS ===

  handle(IPC_CHANNELS.ACCOUNTS_LIST, async () => {
    return db.redditAccount.findMany({ orderBy: { createdAt: 'desc' } });
  });

  handle(IPC_CHANNELS.ACCOUNTS_GET, async (id: unknown) => {
    if (typeof id !== 'string') throw new Error('ID requis');
    return db.redditAccount.findUnique({ where: { id } });
  });

  handle(IPC_CHANNELS.ACCOUNTS_CREATE, async (data: unknown) => {
    const validated = accountCreateSchema.parse(data);
    const profileDir = path.join(app.getPath('userData'), 'profiles', `profile-${crypto.randomUUID().slice(0, 8)}`);
    return db.redditAccount.create({
      data: { ...validated, profilePath: profileDir },
    });
  });

  handle(IPC_CHANNELS.ACCOUNTS_UPDATE, async (data: unknown) => {
    const { id, ...rest } = accountUpdateSchema.parse(data);
    return db.redditAccount.update({ where: { id }, data: rest });
  });

  handle(IPC_CHANNELS.ACCOUNTS_DELETE, async (id: unknown) => {
    if (typeof id !== 'string') throw new Error('ID requis');
    return db.redditAccount.delete({ where: { id } });
  });

  handle(IPC_CHANNELS.ACCOUNTS_OPEN_BROWSER, async (id: unknown) => {
    if (typeof id !== 'string') throw new Error('ID requis');
    await openBrowserForAccount(id);
    return true;
  });

  handle(IPC_CHANNELS.ACCOUNTS_CHECK_SESSION, async (id: unknown) => {
    if (typeof id !== 'string') throw new Error('ID requis');
    return checkAccountSession(id);
  });

  // === SUBREDDITS ===

  handle(IPC_CHANNELS.SUBREDDITS_LIST, async (params?: unknown) => {
    const { page, pageSize, search, sortOrder } = paginationSchema.parse(params ?? {});
    const where = search ? { name: { contains: search } } : {};
    const [items, total] = await Promise.all([
      db.subreddit.findMany({
        where,
        orderBy: { createdAt: sortOrder },
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
      db.subreddit.count({ where }),
    ]);
    return { items, total, page, pageSize };
  });

  handle(IPC_CHANNELS.SUBREDDITS_DELETE, async (id: unknown) => {
    if (typeof id !== 'string') throw new Error('ID requis');
    return db.subreddit.delete({ where: { id } });
  });

  handle(IPC_CHANNELS.SUBREDDITS_CAMPAIGN_LIST, async (campaignId: unknown) => {
    if (typeof campaignId !== 'string') throw new Error('ID campagne requis');
    return db.campaignSubreddit.findMany({
      where: { campaignId },
      include: { subreddit: true },
    });
  });

  handle(IPC_CHANNELS.SUBREDDITS_CAMPAIGN_UPDATE, async (data: unknown) => {
    const { id, ...rest } = (data as { id: string; selected?: boolean; validated?: boolean; exclusionReason?: string });
    return db.campaignSubreddit.update({ where: { id }, data: rest });
  });

  // === PUBLICATIONS ===

  handle(IPC_CHANNELS.PUBLICATIONS_LIST, async (params?: unknown) => {
    const { page, pageSize, sortOrder } = paginationSchema.parse(params ?? {});
    const [items, total] = await Promise.all([
      db.publication.findMany({
        include: { campaign: true, post: true, subreddit: true, account: true },
        orderBy: { createdAt: sortOrder },
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
      db.publication.count(),
    ]);
    return { items, total, page, pageSize };
  });

  handle(IPC_CHANNELS.PUBLICATIONS_QUEUE, async () => {
    return db.publication.findMany({
      where: { status: { in: ['pending', 'running', 'manual_action_required'] } },
      include: { campaign: true, post: true, subreddit: true, account: true },
      orderBy: { createdAt: 'asc' },
    });
  });

  handle(IPC_CHANNELS.PUBLICATIONS_CANCEL, async (id: unknown) => {
    if (typeof id !== 'string') throw new Error('ID requis');
    return db.publication.update({
      where: { id },
      data: { status: 'cancelled' },
    });
  });

  // === SCHEDULES ===

  handle(IPC_CHANNELS.SCHEDULES_LIST, async (params?: unknown) => {
    const { page, pageSize, sortOrder } = paginationSchema.parse(params ?? {});
    const [items, total] = await Promise.all([
      db.schedule.findMany({
        include: { campaign: true },
        orderBy: { scheduledAt: sortOrder === 'desc' ? 'desc' : 'asc' },
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
      db.schedule.count(),
    ]);
    return { items, total, page, pageSize };
  });

  handle(IPC_CHANNELS.SCHEDULES_CREATE, async (data: unknown) => {
    const validated = scheduleCreateSchema.parse(data);
    const scheduledDate = new Date(validated.scheduledAt);
    const schedule = await db.schedule.create({
      data: { ...validated, scheduledAt: scheduledDate },
    });
    await db.campaign.update({
      where: { id: validated.campaignId },
      data: { status: 'scheduled', mode: 'automatic', scheduledAt: scheduledDate },
    });
    return schedule;
  });

  handle(IPC_CHANNELS.SCHEDULES_UPDATE, async (data: unknown) => {
    const { id, ...rest } = scheduleUpdateSchema.parse(data);
    const updateData: Record<string, unknown> = { ...rest };
    if (rest.scheduledAt) updateData.scheduledAt = new Date(rest.scheduledAt);
    return db.schedule.update({ where: { id }, data: updateData });
  });

  handle(IPC_CHANNELS.SCHEDULES_DELETE, async (id: unknown) => {
    if (typeof id !== 'string') throw new Error('ID requis');
    return db.schedule.delete({ where: { id } });
  });

  handle(IPC_CHANNELS.SCHEDULES_CANCEL, async (id: unknown) => {
    if (typeof id !== 'string') throw new Error('ID requis');
    const schedule = await db.schedule.findUnique({ where: { id } });
    if (!schedule) throw new Error('Programmation introuvable');
    await db.schedule.update({ where: { id }, data: { status: 'cancelled' } });
    const otherPending = await db.schedule.count({
      where: { campaignId: schedule.campaignId, status: 'pending', id: { not: id } },
    });
    if (otherPending === 0) {
      await db.campaign.update({
        where: { id: schedule.campaignId },
        data: { status: 'draft', scheduledAt: null },
      });
    }
    return true;
  });

  // === REPORTS ===

  handle(IPC_CHANNELS.REPORTS_LIST, async (params?: unknown) => {
    const { page, pageSize, sortOrder } = paginationSchema.parse(params ?? {});
    const [items, total] = await Promise.all([
      db.report.findMany({
        include: { campaign: true },
        orderBy: { createdAt: sortOrder },
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
      db.report.count(),
    ]);
    return { items, total, page, pageSize };
  });

  handle(IPC_CHANNELS.REPORTS_GET, async (id: unknown) => {
    if (typeof id !== 'string') throw new Error('ID requis');
    return db.report.findUnique({ where: { id }, include: { campaign: true } });
  });

  handle(IPC_CHANNELS.REPORTS_CAMPAIGN, async (campaignId: unknown) => {
    if (typeof campaignId !== 'string') throw new Error('ID campagne requis');
    return db.report.findMany({
      where: { campaignId },
      include: { campaign: true },
      orderBy: { createdAt: 'desc' },
    });
  });

  // === EXECUTION LOGS ===

  handle(IPC_CHANNELS.LOGS_LIST, async (params?: unknown) => {
    const { page, pageSize, sortOrder } = paginationSchema.parse(params ?? {});
    const [items, total] = await Promise.all([
      db.executionLog.findMany({
        orderBy: { createdAt: sortOrder },
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
      db.executionLog.count(),
    ]);
    return { items, total, page, pageSize };
  });

  handle(IPC_CHANNELS.LOGS_CAMPAIGN, async (campaignId: unknown) => {
    if (typeof campaignId !== 'string') throw new Error('ID requis');
    return db.executionLog.findMany({
      where: { campaignId },
      orderBy: { createdAt: 'desc' },
      take: 200,
    });
  });

  // === SETTINGS ===

  handle(IPC_CHANNELS.SETTINGS_GET, async () => {
    const rows = await db.setting.findMany();
    const settings: Record<string, string> = { ...DEFAULT_SETTINGS };
    for (const row of rows) {
      settings[row.key] = row.value;
    }
    return settings;
  });

  handle(IPC_CHANNELS.SETTINGS_UPDATE, async (data: unknown) => {
    const items = settingsBulkUpdateSchema.parse(data);
    for (const { key, value } of items) {
      await db.setting.upsert({
        where: { key },
        create: { key, value },
        update: { value },
      });
    }
    return true;
  });

  handle(IPC_CHANNELS.SETTINGS_RESET, async () => {
    await db.setting.deleteMany();
    return true;
  });

  // === DASHBOARD ===

  handle(IPC_CHANNELS.DASHBOARD_STATS, async () => {
    const [
      totalCampaigns,
      totalPublished,
      totalFailed,
      totalPending,
      totalSubreddits,
      totalAccounts,
    ] = await Promise.all([
      db.campaign.count({ where: { deletedAt: null } }),
      db.publication.count({ where: { status: 'published' } }),
      db.publication.count({ where: { status: 'failed' } }),
      db.publication.count({ where: { status: 'pending' } }),
      db.subreddit.count(),
      db.redditAccount.count(),
    ]);
    return { totalCampaigns, totalPublished, totalFailed, totalPending, totalSubreddits, totalAccounts };
  });

  handle(IPC_CHANNELS.DASHBOARD_RECENT, async () => {
    return db.executionLog.findMany({
      orderBy: { createdAt: 'desc' },
      take: 20,
      include: { campaign: true },
    });
  });

  // === WORKER ===

  handle(IPC_CHANNELS.WORKER_STATUS, async () => {
    return { status: 'stopped', pid: null, uptime: null, pendingTasks: 0, lastError: null };
  });

  // === ADVANCED AUTH ===

  handle(IPC_CHANNELS.ADVANCED_AUTH, async (data: unknown) => {
    const { password } = advancedAuthSchema.parse(data);
    return handleAdvancedAuth(password);
  });

  // === PUBLISH DIRECT ===

  handle(IPC_CHANNELS.PUBLISH_DIRECT, async (data: unknown) => {
    const params = data as PublishDirectParams;
    if (!params?.accountId || !params?.subreddit || !params?.title) {
      throw new Error('Compte, subreddit et titre requis');
    }
    return publishDirect(params);
  });

  // === BROWSERS ===

  handle(IPC_CHANNELS.BROWSERS_LIST, async () => {
    return getActiveBrowsers();
  });

  handle(IPC_CHANNELS.BROWSERS_CLOSE, async (accountId: unknown) => {
    if (typeof accountId !== 'string') throw new Error('ID requis');
    closeBrowserForAccount(accountId);
    return true;
  });

  handle(IPC_CHANNELS.BROWSERS_CLOSE_ALL, async () => {
    return closeAllBrowsers();
  });

  // === APP ===

  handle(IPC_CHANNELS.APP_GET_PATH, async (name: unknown) => {
    if (typeof name !== 'string') throw new Error('Path name requis');
    return app.getPath(name as Parameters<typeof app.getPath>[0]);
  });

  handle(IPC_CHANNELS.APP_PLATFORM, async () => {
    return process.platform;
  });
}
