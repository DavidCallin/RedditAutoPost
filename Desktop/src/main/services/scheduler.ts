import { getDatabase } from './database.js';
import { publishDirect } from './account-service.js';

let intervalId: ReturnType<typeof setInterval> | null = null;
let running = false;

async function checkSchedules(): Promise<void> {
  if (running) return;
  running = true;

  try {
    const db = getDatabase();
    const now = new Date();
    const dueSchedules = await db.schedule.findMany({
      where: {
        status: 'pending',
        scheduledAt: { lte: now },
      },
      include: { campaign: { include: { subreddits: { include: { subreddit: true }, where: { selected: true } }, account: true } } },
    });

    for (const schedule of dueSchedules) {
      if (!schedule.campaign || schedule.campaign.deletedAt) {
        await db.schedule.update({
          where: { id: schedule.id },
          data: { status: 'cancelled' },
        });
        continue;
      }

      const campaign = schedule.campaign;
      const account = campaign.account;

      if (!account) {
        await db.schedule.update({
          where: { id: schedule.id },
          data: { status: 'failed', executedAt: new Date() },
        });
        await db.executionLog.create({
          data: {
            campaignId: campaign.id,
            level: 'error',
            event: 'schedule:error',
            message: `Aucun compte associé à la campagne "${campaign.name}"`,
          },
        });
        continue;
      }

      try {
        await db.schedule.update({
          where: { id: schedule.id },
          data: { status: 'running' },
        });
        await db.campaign.update({
          where: { id: campaign.id },
          data: { status: 'running' },
        });

        await db.executionLog.create({
          data: {
            campaignId: campaign.id,
            level: 'info',
            event: 'schedule:triggered',
            message: `Campagne "${campaign.name}" lancée automatiquement`,
          },
        });

        const selectedSubs = campaign.subreddits.filter((cs) => cs.selected);
        let succeeded = 0;
        let failed = 0;

        for (const cs of selectedSubs) {
          try {
            const result = await publishDirect({
              accountId: account.id,
              subreddit: cs.subreddit.name,
              title: campaign.title,
              content: campaign.content,
              url: campaign.url || undefined,
              type: campaign.url ? 'link' : 'text',
            });

            if (result.success) {
              succeeded++;
            } else {
              failed++;
            }
          } catch {
            failed++;
          }
        }

        const finalStatus = failed === 0 ? 'completed' : succeeded === 0 ? 'failed' : 'completed_with_errors';

        await db.campaign.update({
          where: { id: campaign.id },
          data: { status: finalStatus },
        });

        await db.schedule.update({
          where: { id: schedule.id },
          data: { status: 'executed', executedAt: new Date() },
        });

        await db.executionLog.create({
          data: {
            campaignId: campaign.id,
            level: failed > 0 ? 'warning' : 'info',
            event: 'schedule:complete',
            message: `Campagne "${campaign.name}" terminée — ${succeeded} publiés, ${failed} échoués`,
          },
        });
      } catch (err) {
        await db.schedule.update({
          where: { id: schedule.id },
          data: { status: 'failed', executedAt: new Date() },
        });
        await db.campaign.update({
          where: { id: campaign.id },
          data: { status: 'failed' },
        });
        await db.executionLog.create({
          data: {
            campaignId: campaign.id,
            level: 'error',
            event: 'schedule:error',
            message: `Erreur programmation: ${String(err)}`,
          },
        });
      }
    }
  } catch {
    // DB error — will retry next tick
  } finally {
    running = false;
  }
}

export function startScheduler(): void {
  if (intervalId) return;
  intervalId = setInterval(checkSchedules, 60_000);
  checkSchedules();
  console.log('[Scheduler] Démarré — vérification toutes les 60s');
}

export function stopScheduler(): void {
  if (intervalId) {
    clearInterval(intervalId);
    intervalId = null;
  }
}
