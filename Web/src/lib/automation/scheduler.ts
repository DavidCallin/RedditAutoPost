import { prisma } from '@/lib/db';
import { runCampaign } from './campaign-runner';
import { checkPostPerformances } from './post-tracker';
import { checkSubredditTracking } from './subreddit-tracker';

let intervalId: ReturnType<typeof setInterval> | null = null;
let running = false;

async function checkSchedules(): Promise<void> {
  if (running) return;
  running = true;

  try {
    const now = new Date();
    const dueSchedules = await prisma.schedule.findMany({
      where: {
        status: 'pending',
        scheduledAt: { lte: now },
      },
      include: { campaign: true },
    });

    for (const schedule of dueSchedules) {
      if (!schedule.campaign || schedule.campaign.deletedAt) {
        await prisma.schedule.update({
          where: { id: schedule.id },
          data: { status: 'cancelled' },
        });
        continue;
      }

      try {
        await prisma.schedule.update({
          where: { id: schedule.id },
          data: { status: 'running' },
        });

        await prisma.campaign.update({
          where: { id: schedule.campaignId },
          data: { status: 'running' },
        });

        const userId = schedule.campaign.userId;
        runCampaign(schedule.campaignId, userId)
          .then(async () => {
            await prisma.schedule.update({
              where: { id: schedule.id },
              data: { status: 'executed', executedAt: new Date() },
            });
          })
          .catch(async () => {
            await prisma.schedule.update({
              where: { id: schedule.id },
              data: { status: 'failed', executedAt: new Date() },
            });
          });

        await prisma.executionLog.create({
          data: {
            campaignId: schedule.campaignId,
            userId: schedule.campaign.userId,
            level: 'info',
            event: 'schedule:triggered',
            message: `Campagne "${schedule.campaign.name}" lancée automatiquement (programmée à ${schedule.scheduledAt.toLocaleString('fr-FR')})`,
          },
        });
      } catch (err) {
        await prisma.schedule.update({
          where: { id: schedule.id },
          data: { status: 'failed', executedAt: new Date() },
        });
        await prisma.executionLog.create({
          data: {
            campaignId: schedule.campaignId,
            userId: schedule.campaign.userId,
            level: 'error',
            event: 'schedule:error',
            message: `Erreur programmation: ${String(err)}`,
          },
        });
      }
    }
  } catch {
    // DB error — will retry next tick
  }

  try {
    await checkPostPerformances();
  } catch {
    // tracking error — will retry next tick
  }

  try {
    await checkSubredditTracking();
  } catch {
    // subreddit tracking error — will retry next tick
  }

  running = false;
}

export function startScheduler(): void {
  if (intervalId) return;
  intervalId = setInterval(checkSchedules, 60_000);
  checkSchedules();
}

export function stopScheduler(): void {
  if (intervalId) {
    clearInterval(intervalId);
    intervalId = null;
  }
}

export function isSchedulerRunning(): boolean {
  return intervalId !== null;
}
