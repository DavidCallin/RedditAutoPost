'use server';

import { prisma } from '@/lib/db';
import { auth } from '@/lib/auth';
import bcrypt from 'bcryptjs';
import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { toMs, MAX_DURATION_MS } from '@/lib/duration';

async function requireAuth() {
  const session = await auth();
  if (!session?.user) redirect('/login');
  return session.user;
}

async function requireSuperAdmin() {
  const user = await requireAuth();
  if (user.role !== 'superadmin') throw new Error('Accès refusé');
  return user;
}

// ─── Auth Actions ─────────────────────────────────────

export async function registerUser(formData: FormData): Promise<{ error: string } | null> {
  const name = formData.get('name') as string;
  const email = formData.get('email') as string;
  const password = formData.get('password') as string;

  if (!name || !email || !password || password.length < 6) {
    return { error: 'Tous les champs sont requis (mot de passe min 6 caractères)' };
  }

  const existing = await prisma.user.findUnique({ where: { email } });
  if (existing) return { error: 'Cet email est déjà utilisé' };

  const userCount = await prisma.user.count();
  const role = userCount === 0 ? 'superadmin' : 'user';

  const passwordHash = await bcrypt.hash(password, 12);
  await prisma.user.create({
    data: { name, email, passwordHash, role },
  });

  redirect('/login');
}

// ─── Campaign Actions ─────────────────────────────────

export async function getCampaigns(search?: string) {
  const user = await requireAuth();
  const where: any = { userId: user.id, deletedAt: null };
  if (search) where.name = { contains: search };
  return prisma.campaign.findMany({ where, orderBy: { createdAt: 'desc' }, take: 50 });
}

export async function createCampaign(formData: FormData): Promise<void> {
  const user = await requireAuth();
  const name = formData.get('name') as string;
  if (!name) return;

  await prisma.campaign.create({
    data: {
      name,
      description: (formData.get('description') as string) || '',
      keywords: (formData.get('keywords') as string) || '',
      title: (formData.get('title') as string) || '',
      content: (formData.get('content') as string) || '',
      url: (formData.get('url') as string) || '',
      nsfw: formData.get('nsfw') === 'on',
      targetCount: parseInt((formData.get('targetCount') as string) || '3'),
      mode: (formData.get('mode') as string) || 'manual',
      accountId: (formData.get('accountId') as string) || null,
      userId: user.id,
    },
  });
  revalidatePath('/campaigns');
  redirect('/campaigns');
}

export async function deleteCampaign(id: string) {
  const user = await requireAuth();
  await prisma.campaign.updateMany({
    where: { id, userId: user.id },
    data: { deletedAt: new Date() },
  });
  revalidatePath('/campaigns');
}

// ─── Post Actions ─────────────────────────────────────

export async function getPosts() {
  const user = await requireAuth();
  return prisma.post.findMany({ where: { userId: user.id }, orderBy: { createdAt: 'desc' }, take: 50 });
}

export async function createPost(formData: FormData): Promise<void> {
  const user = await requireAuth();
  const name = formData.get('name') as string;
  if (!name) return;

  await prisma.post.create({
    data: {
      name,
      title: (formData.get('title') as string) || '',
      content: (formData.get('content') as string) || '',
      url: (formData.get('url') as string) || '',
      type: (formData.get('type') as string) || 'text',
      nsfw: formData.get('nsfw') === 'on',
      userId: user.id,
    },
  });
  revalidatePath('/posts');
  redirect('/posts');
}

// ─── Account Actions ──────────────────────────────────

export async function getAccounts() {
  const user = await requireAuth();
  return prisma.redditAccount.findMany({ where: { userId: user.id }, orderBy: { createdAt: 'desc' } });
}

export async function createAccount(formData: FormData): Promise<void> {
  const user = await requireAuth();
  const username = formData.get('username') as string;
  if (!username) return;

  await prisma.redditAccount.create({
    data: { username, userId: user.id },
  });
  revalidatePath('/accounts');
}

export async function deleteAccount(id: string) {
  const user = await requireAuth();
  await prisma.redditAccount.deleteMany({ where: { id, userId: user.id } });
  revalidatePath('/accounts');
}

// ─── Dashboard Stats ──────────────────────────────────

export async function getDashboardStats() {
  const user = await requireAuth();
  const [campaigns, published, failed, pending, subreddits, accounts] = await Promise.all([
    prisma.campaign.count({ where: { userId: user.id, deletedAt: null } }),
    prisma.publication.count({ where: { campaign: { userId: user.id }, status: 'published' } }),
    prisma.publication.count({ where: { campaign: { userId: user.id }, status: 'failed' } }),
    prisma.publication.count({ where: { campaign: { userId: user.id }, status: 'pending' } }),
    prisma.subreddit.count(),
    prisma.redditAccount.count({ where: { userId: user.id } }),
  ]);
  return { campaigns, published, failed, pending, subreddits, accounts };
}

// ─── Admin Actions (superadmin only) ──────────────────

export async function getUsers() {
  await requireSuperAdmin();
  return prisma.user.findMany({
    select: { id: true, name: true, email: true, role: true, active: true, lastLoginAt: true, createdAt: true },
    orderBy: { createdAt: 'desc' },
  });
}

export async function updateUserRole(userId: string, role: string): Promise<void> {
  await requireSuperAdmin();
  if (!['superadmin', 'admin', 'user'].includes(role)) return;
  await prisma.user.update({ where: { id: userId }, data: { role } });
  revalidatePath('/admin/users');
}

export async function toggleUserActive(userId: string): Promise<void> {
  const admin = await requireSuperAdmin();
  if (userId === admin.id) return;
  const user = await prisma.user.findUnique({ where: { id: userId } });
  if (!user) return;
  await prisma.user.update({ where: { id: userId }, data: { active: !user.active } });
  revalidatePath('/admin/users');
}

export async function getAppSettings() {
  await requireSuperAdmin();
  return prisma.setting.findMany();
}

export async function updateAppSettings(formData: FormData) {
  await requireSuperAdmin();
  const values = new Map<string, string>();

  for (const [rawKey, rawValue] of formData.entries()) {
    if (typeof rawValue !== 'string' || rawKey.startsWith('$')) continue;
    if (rawKey.endsWith('__unit')) continue;

    // Champ durée : « clé__value » + « clé__unit » → millisecondes
    if (rawKey.endsWith('__value')) {
      const key = rawKey.slice(0, -'__value'.length);
      const num = parseFloat(rawValue.replace(',', '.'));
      if (rawValue.trim() === '' || !Number.isFinite(num) || num < 0) {
        values.set(key, '');
      } else {
        const unit = (formData.get(`${key}__unit`) as string) || 'ms';
        values.set(key, String(Math.min(toMs(num, unit), MAX_DURATION_MS)));
      }
      continue;
    }

    values.set(rawKey, rawValue);
  }

  // Le délai maximum ne peut pas être inférieur au minimum
  const min = parseInt(values.get('automation.delayMin') || '', 10);
  const max = parseInt(values.get('automation.delayMax') || '', 10);
  if (Number.isFinite(min) && Number.isFinite(max) && max < min) {
    values.set('automation.delayMax', String(min));
  }

  for (const [key, value] of values) {
    await prisma.setting.upsert({
      where: { key },
      update: { value },
      create: { key, value },
    });
  }
  revalidatePath('/admin/settings');
}
