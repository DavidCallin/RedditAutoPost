import { z } from 'zod';
export const campaignCreateSchema = z.object({
    name: z.string().min(1, 'Le nom est requis').max(200),
    description: z.string().max(2000).default(''),
    accountId: z.string().nullable().default(null),
    keywords: z.string().max(1000).default(''),
    title: z.string().max(300).default(''),
    content: z.string().max(40000).default(''),
    url: z.string().max(2000).default(''),
    targetCount: z.number().int().min(1).max(100).default(3),
    mode: z.enum(['manual', 'automatic']).default('manual'),
    scheduledAt: z.string().nullable().default(null),
    timezone: z.string().default(Intl.DateTimeFormat().resolvedOptions().timeZone),
});
export const campaignUpdateSchema = campaignCreateSchema.partial().extend({
    id: z.string(),
});
export const campaignStatusSchema = z.object({
    id: z.string(),
    status: z.enum([
        'draft', 'preparing', 'searching', 'awaiting_validation',
        'scheduled', 'running', 'completed', 'completed_with_errors', 'cancelled',
    ]),
});
export const postCreateSchema = z.object({
    name: z.string().min(1, 'Le nom est requis').max(200),
    campaignId: z.string().nullable().default(null),
    accountId: z.string().nullable().default(null),
    title: z.string().max(300).default(''),
    content: z.string().max(40000).default(''),
    url: z.string().max(2000).default(''),
    type: z.enum(['text', 'link']).default('text'),
    isDraft: z.boolean().default(true),
    isTemplate: z.boolean().default(false),
});
export const postUpdateSchema = postCreateSchema.partial().extend({
    id: z.string(),
});
export const accountCreateSchema = z.object({
    username: z.string().min(1, 'Le nom est requis').max(100),
});
export const accountUpdateSchema = z.object({
    id: z.string(),
    username: z.string().min(1).max(100).optional(),
    status: z.enum(['connected', 'disconnected', 'expired', 'unknown']).optional(),
});
export const scheduleCreateSchema = z.object({
    campaignId: z.string(),
    scheduledAt: z.string(),
    timezone: z.string().default(Intl.DateTimeFormat().resolvedOptions().timeZone),
});
export const scheduleUpdateSchema = z.object({
    id: z.string(),
    scheduledAt: z.string().optional(),
    timezone: z.string().optional(),
    status: z.enum(['pending', 'running', 'completed', 'failed', 'cancelled', 'expired']).optional(),
});
export const settingsUpdateSchema = z.object({
    key: z.string(),
    value: z.string(),
});
export const settingsBulkUpdateSchema = z.array(settingsUpdateSchema);
export const subredditSearchSchema = z.object({
    keywords: z.array(z.string()).min(1),
    accountId: z.string(),
    minSubscribers: z.number().int().min(0).default(1000),
    maxPages: z.number().int().min(1).max(10).default(2),
});
export const campaignSubredditUpdateSchema = z.object({
    id: z.string(),
    selected: z.boolean().optional(),
    validated: z.boolean().optional(),
    exclusionReason: z.string().optional(),
});
export const advancedAuthSchema = z.object({
    password: z.string().min(1),
});
export const paginationSchema = z.object({
    page: z.number().int().min(1).default(1),
    pageSize: z.number().int().min(1).max(100).default(20),
    search: z.string().optional(),
    sortBy: z.string().optional(),
    sortOrder: z.enum(['asc', 'desc']).default('desc'),
});
export const exportSchema = z.object({
    campaignId: z.string(),
    format: z.enum(['txt', 'csv', 'pdf']),
});
//# sourceMappingURL=schemas.js.map