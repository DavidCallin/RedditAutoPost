'use client';

import { useEffect, useState } from 'react';
import { Chrome, X, XCircle, Eye, EyeOff, Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';

type BrowserEntry = {
  id: string;
  username: string;
  purpose: 'login' | 'campaign' | 'check';
  headless: boolean;
  startedAt: string;
  campaignName?: string;
};

const purposeLabels: Record<string, string> = {
  login: 'Connexion',
  campaign: 'Campagne',
  check: 'Vérification',
};

export function BrowserManager() {
  const [browsers, setBrowsers] = useState<BrowserEntry[]>([]);
  const [open, setOpen] = useState(false);

  async function load() {
    try {
      const res = await fetch('/api/browsers');
      if (res.ok) setBrowsers(await res.json());
    } catch {}
  }

  useEffect(() => {
    load();
    const interval = setInterval(load, 3000);
    return () => clearInterval(interval);
  }, []);

  async function handleClose(id: string) {
    await fetch(`/api/browsers/${id}`, { method: 'DELETE' });
    await load();
  }

  async function handleCloseAll() {
    await fetch('/api/browsers', { method: 'DELETE' });
    await load();
  }

  if (browsers.length === 0 && !open) return null;

  return (
    <div className="px-3 py-2 border-t">
      <button
        onClick={() => setOpen(!open)}
        className="flex items-center justify-between w-full text-xs font-medium text-muted-foreground hover:text-foreground transition-colors"
      >
        <span className="flex items-center gap-1.5">
          <Chrome className="h-3.5 w-3.5" />
          Navigateurs ({browsers.length})
        </span>
        {browsers.length > 0 && (
          <span className="flex h-2 w-2 rounded-full bg-green-500 animate-pulse" />
        )}
      </button>

      {open && (
        <div className="mt-2 space-y-1.5">
          {browsers.length === 0 ? (
            <p className="text-[11px] text-muted-foreground py-1">Aucun navigateur actif</p>
          ) : (
            <>
              {browsers.map((b) => (
                <div
                  key={b.id}
                  className="flex items-center justify-between gap-1 rounded-md bg-muted/50 px-2 py-1.5 text-[11px]"
                >
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-1">
                      {b.headless ? (
                        <span title="Arrière-plan"><EyeOff className="h-3 w-3 text-muted-foreground shrink-0" /></span>
                      ) : (
                        <span title="Visible"><Eye className="h-3 w-3 text-green-600 dark:text-green-400 shrink-0" /></span>
                      )}
                      <span className="font-medium truncate">u/{b.username}</span>
                    </div>
                    <div className="text-muted-foreground truncate">
                      {purposeLabels[b.purpose] || b.purpose}
                      {b.campaignName && ` — ${b.campaignName}`}
                    </div>
                    <div className="text-muted-foreground">
                      {formatDuration(b.startedAt)}
                    </div>
                  </div>
                  <button
                    onClick={() => handleClose(b.id)}
                    className="p-1 rounded hover:bg-destructive/10 text-muted-foreground hover:text-destructive shrink-0"
                    title="Fermer"
                  >
                    <X className="h-3 w-3" />
                  </button>
                </div>
              ))}
              {browsers.length > 1 && (
                <Button
                  variant="ghost"
                  size="sm"
                  className="w-full h-7 text-[11px] text-destructive hover:text-destructive"
                  onClick={handleCloseAll}
                >
                  <XCircle className="h-3 w-3 mr-1" />
                  Tout fermer
                </Button>
              )}
            </>
          )}
        </div>
      )}
    </div>
  );
}

function formatDuration(startedAt: string): string {
  const seconds = Math.floor((Date.now() - new Date(startedAt).getTime()) / 1000);
  if (seconds < 60) return `${seconds}s`;
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes}min`;
  const hours = Math.floor(minutes / 60);
  return `${hours}h ${minutes % 60}min`;
}
