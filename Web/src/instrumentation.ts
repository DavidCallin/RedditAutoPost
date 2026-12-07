export async function register() {
  if (process.env.NEXT_RUNTIME === 'nodejs') {
    const { startScheduler } = await import('@/lib/automation/scheduler');
    startScheduler();
    console.log('[Scheduler] Démarré — vérification toutes les 60s');
  }
}
