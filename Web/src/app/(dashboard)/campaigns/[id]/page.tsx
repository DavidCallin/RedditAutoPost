'use client';

import { useState, useEffect } from 'react';
import { useParams } from 'next/navigation';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  ArrowLeft, CheckCircle2, XCircle, AlertTriangle, Clock, Image,
  ExternalLink, Loader2, ChevronDown, ChevronUp, Info,
} from 'lucide-react';
import { CTA_MODES } from '@/lib/cta';
import Link from 'next/link';
import { CampaignLiveBanner, type LiveProgress } from '@/components/CampaignLiveBanner';

interface Publication {
  id: string;
  status: string;
  publishedUrl: string;
  error: string;
  screenshotPath: string;
  executedAt: string | null;
  createdAt: string;
  subreddit: { name: string };
}

interface Log {
  id: string;
  level: string;
  event: string;
  message: string;
  metadata: string;
  createdAt: string;
  publication: Publication | null;
}

interface Report {
  totalSearched: number;
  totalSelected: number;
  totalSucceeded: number;
  totalFailed: number;
  totalSkipped: number;
  error: string;
}

interface CampaignDetail {
  campaign: {
    id: string;
    name: string;
    status: string;
    title: string;
    content: string;
    url: string;
    nsfw: boolean;
    ctaText: string;
    ctaMode: string;
    mode: string;
    createdAt: string;
    account: { username: string } | null;
    subreddits: Array<{ subreddit: { name: string } }>;
  };
  logs: Log[];
  publications: Publication[];
  report: Report | null;
}

const statusLabels: Record<string, string> = {
  draft: 'Brouillon', running: 'En cours', completed: 'Terminée',
  completed_with_errors: 'Terminée avec erreurs', failed: 'Échouée', cancelled: 'Annulée',
};
const statusVariants: Record<string, 'default' | 'secondary' | 'destructive' | 'success' | 'warning'> = {
  draft: 'secondary', running: 'default', completed: 'success',
  completed_with_errors: 'warning', failed: 'destructive',
};

const levelIcons: Record<string, React.ReactNode> = {
  info: <Info className="h-3.5 w-3.5 text-blue-500" />,
  warning: <AlertTriangle className="h-3.5 w-3.5 text-amber-500" />,
  error: <XCircle className="h-3.5 w-3.5 text-red-500" />,
};

export default function CampaignDetailPage() {
  const params = useParams();
  const id = params.id as string;
  const [data, setData] = useState<CampaignDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [expandedScreenshots, setExpandedScreenshots] = useState<Set<string>>(new Set());
  const [progress, setProgress] = useState<LiveProgress | null>(null);

  useEffect(() => {
    async function load() {
      try {
        const [res, statusRes] = await Promise.all([
          fetch(`/api/campaigns/${id}/logs`),
          fetch(`/api/campaigns/${id}/status`),
        ]);
        if (res.ok) setData(await res.json());
        if (statusRes.ok) setProgress(await statusRes.json());
      } finally {
        setLoading(false);
      }
    }
    load();
    const interval = setInterval(load, 3000);
    return () => clearInterval(interval);
  }, [id]);

  function toggleScreenshot(pubId: string) {
    setExpandedScreenshots(prev => {
      const next = new Set(prev);
      if (next.has(pubId)) next.delete(pubId); else next.add(pubId);
      return next;
    });
  }

  if (loading) {
    return (
      <div className="flex items-center justify-center h-64">
        <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
      </div>
    );
  }

  if (!data) {
    return (
      <div className="text-center py-12">
        <p className="text-muted-foreground">Campagne introuvable</p>
        <Button asChild variant="ghost" className="mt-4"><Link href="/campaigns"><ArrowLeft className="h-4 w-4 mr-2" />Retour</Link></Button>
      </div>
    );
  }

  const { campaign, logs, publications, report } = data;

  return (
    <div className="space-y-6 w-full">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-4">
          <Button asChild variant="ghost" size="sm"><Link href="/campaigns"><ArrowLeft className="h-4 w-4" /></Link></Button>
          <div>
            <h2 className="text-2xl font-bold">{campaign.name}</h2>
            <p className="text-sm text-muted-foreground">
              {campaign.account?.username && `@${campaign.account.username} · `}
              {campaign.mode === 'automatic' ? 'Automatique' : campaign.mode === 'quick' ? 'Publications rapides' : 'Manuel (vous cliquez « Publier »)'} · {campaign.subreddits.length} subreddit{campaign.subreddits.length !== 1 ? 's' : ''}
            </p>
          </div>
        </div>
        <Badge variant={statusVariants[campaign.status] || 'secondary'} className="text-sm px-3 py-1">
          {statusLabels[campaign.status] || campaign.status}
        </Badge>
      </div>

      {/* Pause CAPTCHA / compte à rebours */}
      <CampaignLiveBanner
        progress={progress}
        campaignName={campaign.name}
        onContinuer={async () => { await fetch(`/api/campaigns/${campaign.id}/continue`, { method: 'POST' }); }}
      />

      {/* Résumé */}
      {report && (
        <div className="grid grid-cols-2 md:grid-cols-5 gap-4">
          <Card>
            <CardContent className="pt-4 pb-3 text-center">
              <p className="text-2xl font-bold">{report.totalSelected}</p>
              <p className="text-xs text-muted-foreground">Ciblés</p>
            </CardContent>
          </Card>
          <Card>
            <CardContent className="pt-4 pb-3 text-center">
              <p className="text-2xl font-bold text-green-600">{report.totalSucceeded}</p>
              <p className="text-xs text-muted-foreground">Publiés</p>
            </CardContent>
          </Card>
          <Card>
            <CardContent className="pt-4 pb-3 text-center">
              <p className="text-2xl font-bold text-red-600">{report.totalFailed}</p>
              <p className="text-xs text-muted-foreground">Échoués</p>
            </CardContent>
          </Card>
          <Card>
            <CardContent className="pt-4 pb-3 text-center">
              <p className="text-2xl font-bold text-amber-600">{report.totalSkipped}</p>
              <p className="text-xs text-muted-foreground">Ignorés</p>
            </CardContent>
          </Card>
          <Card>
            <CardContent className="pt-4 pb-3 text-center">
              <p className="text-2xl font-bold">{report.totalSearched}</p>
              <p className="text-xs text-muted-foreground">Total</p>
            </CardContent>
          </Card>
        </div>
      )}

      {/* Contenu de la campagne */}
      <Card>
        <CardHeader><CardTitle className="text-base">Contenu de la publication</CardTitle></CardHeader>
        <CardContent className="space-y-2 text-sm">
          <div className="whitespace-pre-line"><span className="text-muted-foreground font-medium">{campaign.title.includes('\n') ? 'Titres (à tour de rôle) :\n' : 'Titre : '}</span>{campaign.title || '(vide)'}</div>
          <div>
            <span className="text-muted-foreground font-medium">NSFW (18+) :</span>{' '}
            {campaign.nsfw ? <Badge variant="destructive" className="text-[10px]">Oui</Badge> : 'Non'}
          </div>
          {campaign.content && <div><span className="text-muted-foreground font-medium">Contenu :</span> {campaign.content}</div>}
          <div>
            <span className="text-muted-foreground font-medium">CTA :</span>{' '}
            {CTA_MODES.find(m => m.value === campaign.ctaMode)?.label ?? campaign.ctaMode}
            {campaign.ctaMode !== 'none' && (campaign.ctaText
              ? <> — <span className="whitespace-pre-wrap">{campaign.ctaText}</span></>
              : <span className="text-muted-foreground"> — CTA du compte</span>)}
          </div>
          {campaign.url && <div><span className="text-muted-foreground font-medium">URL :</span> <a href={campaign.url} target="_blank" rel="noopener" className="text-primary underline">{campaign.url}</a></div>}
          <div>
            <span className="text-muted-foreground font-medium">Subreddits :</span>{' '}
            {campaign.subreddits.map((s, i) => (
              <span key={i}>r/{s.subreddit.name}{i < campaign.subreddits.length - 1 ? ', ' : ''}</span>
            ))}
          </div>
        </CardContent>
      </Card>

      {/* Publications - résultat par subreddit */}
      <Card>
        <CardHeader><CardTitle className="text-base">Résultat par subreddit</CardTitle></CardHeader>
        <CardContent>
          {publications.length === 0 ? (
            <p className="text-sm text-muted-foreground text-center py-4">Aucune publication encore</p>
          ) : (
            <div className="space-y-3">
              {publications.map(pub => (
                <div key={pub.id} className={`rounded-lg border p-4 ${pub.status === 'failed' ? 'border-red-300 dark:border-red-800 bg-red-50/50 dark:bg-red-900/10' : pub.status === 'published' ? 'border-green-300 dark:border-green-800 bg-green-50/50 dark:bg-green-900/10' : ''}`}>
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-3">
                      {pub.status === 'published' ? (
                        <CheckCircle2 className="h-5 w-5 text-green-600" />
                      ) : pub.status === 'failed' ? (
                        <XCircle className="h-5 w-5 text-red-600" />
                      ) : (
                        <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
                      )}
                      <div>
                        <span className="font-medium">r/{pub.subreddit.name}</span>
                        {pub.executedAt && (
                          <span className="text-xs text-muted-foreground ml-2">
                            {new Date(pub.executedAt).toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'medium' })}
                          </span>
                        )}
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      {pub.publishedUrl && (
                        <a href={pub.publishedUrl} target="_blank" rel="noopener" className="text-primary hover:underline text-xs flex items-center gap-1">
                          <ExternalLink className="h-3 w-3" />Voir le post
                        </a>
                      )}
                      {pub.screenshotPath && (
                        <Button variant="ghost" size="sm" onClick={() => toggleScreenshot(pub.id)}>
                          <Image className="h-4 w-4 mr-1" />
                          {expandedScreenshots.has(pub.id) ? <ChevronUp className="h-3 w-3" /> : <ChevronDown className="h-3 w-3" />}
                        </Button>
                      )}
                    </div>
                  </div>

                  {/* Erreur */}
                  {pub.error && (
                    <div className="mt-2 p-2 rounded bg-red-100 dark:bg-red-900/30 text-xs text-red-800 dark:text-red-300 font-mono break-all">
                      {pub.error}
                    </div>
                  )}

                  {/* Screenshot */}
                  {pub.screenshotPath && expandedScreenshots.has(pub.id) && (
                    <div className="mt-3">
                      <p className="text-xs text-muted-foreground mb-1 flex items-center gap-1">
                        <Image className="h-3 w-3" />Capture d&apos;écran au moment de l&apos;erreur
                      </p>
                      <img
                        src={pub.screenshotPath}
                        alt={`Erreur sur r/${pub.subreddit.name}`}
                        className="rounded-lg border max-w-full shadow-sm"
                      />
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      {/* Logs détaillés */}
      <Card>
        <CardHeader><CardTitle className="text-base">Logs détaillés ({logs.length})</CardTitle></CardHeader>
        <CardContent>
          {logs.length === 0 ? (
            <p className="text-sm text-muted-foreground text-center py-4">Aucun log</p>
          ) : (
            <div className="space-y-1 max-h-[500px] overflow-y-auto">
              {logs.map(log => {
                const meta = log.metadata !== '{}' ? JSON.parse(log.metadata || '{}') : null;
                return (
                  <div key={log.id} className={`flex items-start gap-2 text-xs p-2 rounded ${
                    log.level === 'error' ? 'bg-red-50 dark:bg-red-900/10' :
                    log.level === 'warning' ? 'bg-amber-50 dark:bg-amber-900/10' : ''
                  }`}>
                    <span className="mt-0.5 shrink-0">{levelIcons[log.level] || levelIcons.info}</span>
                    <span className="text-muted-foreground shrink-0 w-16">
                      {new Date(log.createdAt).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit', second: '2-digit' })}
                    </span>
                    <span className={`flex-1 break-all ${log.level === 'error' ? 'text-red-700 dark:text-red-400' : log.level === 'warning' ? 'text-amber-700 dark:text-amber-400' : 'text-foreground'}`}>
                      {log.message}
                    </span>
                    {meta?.screenshot && (
                      <a href={meta.screenshot} target="_blank" rel="noopener" className="shrink-0 text-primary hover:underline flex items-center gap-0.5">
                        <Image className="h-3 w-3" />Screenshot
                      </a>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
