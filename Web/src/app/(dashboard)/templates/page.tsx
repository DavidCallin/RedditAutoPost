'use client';

import { useState, useEffect, useCallback } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  FileText, AlertTriangle, CheckCircle2, Shield, Loader2, RefreshCw,
  Type, Link2, FileEdit, Ban, Tag, ChevronDown, ChevronUp,
} from 'lucide-react';

interface SubredditInfo {
  id: string;
  name: string;
  subscribers: number | null;
  postType: string;
  rules: string;
  postingRules: string;
  flairRequired: boolean;
  titleRequired: string;
  titleBlacklist: string;
  isAccessible: boolean;
  isNsfw: boolean;
  lastRulesCheck: string | null;
}

interface Watch {
  id: string;
  subreddit: SubredditInfo;
}

interface Template {
  subredditId: string;
  subredditName: string;
  subscribers: number | null;
  isNsfw: boolean;
  postType: string;
  flairRequired: boolean;
  titlePrefix: string;
  titleBlacklist: string[];
  rules: Array<{ title: string; description: string; kind: string }>;
  flairs: Array<{ id: string; text: string }>;
  canAutoPublish: boolean;
  blockingReasons: string[];
  recommendations: string[];
  lastChecked: string | null;
}

function parseJson(json: string, fallback: any = []) {
  try { return JSON.parse(json); } catch { return fallback; }
}

function buildTemplate(sub: SubredditInfo): Template {
  const titleRequired: string[] = parseJson(sub.titleRequired);
  const titleBlacklist: string[] = parseJson(sub.titleBlacklist);
  const rules = parseJson(sub.rules, []);
  const postingRules = parseJson(sub.postingRules, {});

  const blockingReasons: string[] = [];
  const recommendations: string[] = [];

  const flairs = postingRules.flairs || [];

  if (sub.flairRequired && flairs.length > 0) {
    recommendations.push(`Flair obligatoire — sélection automatique du premier flair disponible`);
  } else if (sub.flairRequired) {
    blockingReasons.push('Flair obligatoire — aucun flair récupéré');
  }

  if (!sub.isAccessible) {
    blockingReasons.push('Subreddit inaccessible (privé ou restreint)');
  }

  if (titleRequired.length > 0) {
    recommendations.push(`Le titre doit contenir : ${titleRequired.map(r => `[${r}]`).join(' ')}`);
  }

  if (titleBlacklist.length > 0) {
    recommendations.push(`Mots interdits dans le titre : ${titleBlacklist.join(', ')}`);
  }

  if (sub.postType === 'self') {
    recommendations.push('Ce subreddit accepte uniquement les posts texte (pas de liens)');
  } else if (sub.postType === 'link') {
    recommendations.push('Ce subreddit accepte uniquement les posts lien (pas de texte)');
  }

  if (postingRules.body_restriction_policy === 'required') {
    recommendations.push('Le corps du post est obligatoire');
  }

  if (postingRules.title_text_min_length > 0) {
    recommendations.push(`Titre minimum : ${postingRules.title_text_min_length} caractères`);
  }

  if (postingRules.title_text_max_length && postingRules.title_text_max_length < 300) {
    recommendations.push(`Titre maximum : ${postingRules.title_text_max_length} caractères`);
  }

  if (postingRules.domain_whitelist?.length > 0) {
    recommendations.push(`Domaines autorisés : ${postingRules.domain_whitelist.join(', ')}`);
  }

  if (postingRules.domain_blacklist?.length > 0) {
    recommendations.push(`Domaines interdits : ${postingRules.domain_blacklist.join(', ')}`);
  }

  const titlePrefix = titleRequired.length > 0
    ? titleRequired.map(r => `[${r}]`).join(' ') + ' '
    : '';

  return {
    subredditId: sub.id,
    subredditName: sub.name,
    subscribers: sub.subscribers,
    isNsfw: sub.isNsfw,
    postType: sub.postType,
    flairRequired: sub.flairRequired,
    titlePrefix,
    titleBlacklist,
    rules,
    flairs,
    canAutoPublish: blockingReasons.length === 0,
    blockingReasons,
    recommendations,
    lastChecked: sub.lastRulesCheck,
  };
}

export default function TemplatesPage() {
  const [templates, setTemplates] = useState<Template[]>([]);
  const [loading, setLoading] = useState(true);
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const [refreshing, setRefreshing] = useState<string | null>(null);

  const fetchTemplates = useCallback(async () => {
    try {
      const res = await fetch('/api/tracking');
      if (res.ok) {
        const watches: Watch[] = await res.json();
        setTemplates(watches.map(w => buildTemplate(w.subreddit)));
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { fetchTemplates(); }, [fetchTemplates]);

  async function handleRefreshRules(subredditName: string) {
    setRefreshing(subredditName);
    try {
      const res = await fetch(`/api/subreddits/${encodeURIComponent(subredditName)}/rules`);
      if (res.ok) {
        await fetchTemplates();
      }
    } finally {
      setRefreshing(null);
    }
  }

  function toggleExpand(id: string) {
    setExpanded(prev => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });
  }

  const canPublish = templates.filter(t => t.canAutoPublish).length;
  const blocked = templates.filter(t => !t.canAutoPublish).length;

  if (loading) {
    return (
      <div className="flex items-center justify-center h-64">
        <p className="text-muted-foreground">Chargement des templates...</p>
      </div>
    );
  }

  return (
    <div className="space-y-8 w-full">
      <div>
        <h2 className="text-3xl font-bold tracking-tight">Templates de publication</h2>
        <p className="text-muted-foreground">
          Templates auto-générés pour chaque subreddit suivi, basés sur leurs règles de publication
        </p>
      </div>

      {/* Stats */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <Card>
          <CardContent className="pt-6">
            <div className="flex items-center gap-3">
              <div className="p-2 rounded-lg bg-blue-100 dark:bg-blue-900/30">
                <FileText className="h-5 w-5 text-blue-600 dark:text-blue-400" />
              </div>
              <div>
                <p className="text-2xl font-bold">{templates.length}</p>
                <p className="text-xs text-muted-foreground">Templates total</p>
              </div>
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="pt-6">
            <div className="flex items-center gap-3">
              <div className="p-2 rounded-lg bg-green-100 dark:bg-green-900/30">
                <CheckCircle2 className="h-5 w-5 text-green-600 dark:text-green-400" />
              </div>
              <div>
                <p className="text-2xl font-bold">{canPublish}</p>
                <p className="text-xs text-muted-foreground">Publication auto possible</p>
              </div>
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="pt-6">
            <div className="flex items-center gap-3">
              <div className="p-2 rounded-lg bg-amber-100 dark:bg-amber-900/30">
                <AlertTriangle className="h-5 w-5 text-amber-600 dark:text-amber-400" />
              </div>
              <div>
                <p className="text-2xl font-bold">{blocked}</p>
                <p className="text-xs text-muted-foreground">Bloqués (flair / accès)</p>
              </div>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Templates list */}
      {templates.length === 0 ? (
        <Card>
          <CardContent className="py-8 text-center text-muted-foreground">
            <p>Aucun template disponible.</p>
            <p className="text-sm mt-1">
              Ajoutez des subreddits dans <a href="/tracking" className="text-primary underline">Tracking</a> — les templates seront générés automatiquement.
            </p>
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-4">
          {templates.map(t => {
            const isExpanded = expanded.has(t.subredditId);

            return (
              <Card key={t.subredditId} className={`overflow-hidden ${!t.canAutoPublish ? 'border-amber-300 dark:border-amber-700' : ''}`}>
                <CardHeader className="pb-3 cursor-pointer" onClick={() => toggleExpand(t.subredditId)}>
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-3 flex-wrap">
                      <CardTitle className="text-lg">r/{t.subredditName}</CardTitle>
                      {t.isNsfw && <Badge variant="destructive" className="text-xs">NSFW</Badge>}
                      {t.canAutoPublish ? (
                        <Badge variant="success" className="text-xs">
                          <CheckCircle2 className="h-3 w-3 mr-1" />Auto OK
                        </Badge>
                      ) : (
                        <Badge variant="warning" className="text-xs">
                          <AlertTriangle className="h-3 w-3 mr-1" />Bloqué
                        </Badge>
                      )}
                      {t.postType === 'self' && (
                        <Badge variant="outline" className="text-xs"><Type className="h-3 w-3 mr-1" />Texte seul</Badge>
                      )}
                      {t.postType === 'link' && (
                        <Badge variant="outline" className="text-xs"><Link2 className="h-3 w-3 mr-1" />Lien seul</Badge>
                      )}
                      {t.flairRequired && (
                        <Badge variant="warning" className="text-xs"><Tag className="h-3 w-3 mr-1" />Flair requis</Badge>
                      )}
                    </div>
                    <div className="flex items-center gap-2">
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={(e) => { e.stopPropagation(); handleRefreshRules(t.subredditName); }}
                        disabled={refreshing === t.subredditName}
                      >
                        {refreshing === t.subredditName ? (
                          <Loader2 className="h-4 w-4 animate-spin" />
                        ) : (
                          <RefreshCw className="h-4 w-4" />
                        )}
                      </Button>
                      {isExpanded ? <ChevronUp className="h-4 w-4 text-muted-foreground" /> : <ChevronDown className="h-4 w-4 text-muted-foreground" />}
                    </div>
                  </div>
                </CardHeader>

                <CardContent className="space-y-4">
                  {/* Template résumé - toujours visible */}
                  <div className="p-4 rounded-lg bg-muted/50 border">
                    <div className="flex items-center gap-2 mb-3">
                      <FileEdit className="h-4 w-4 text-primary" />
                      <span className="text-sm font-semibold">Template de publication</span>
                    </div>
                    <div className="space-y-2 text-sm">
                      <div className="flex items-start gap-2">
                        <span className="text-muted-foreground w-24 shrink-0 font-medium">Type :</span>
                        <span>{t.postType === 'self' ? 'Texte' : t.postType === 'link' ? 'Lien' : 'Texte ou Lien'}</span>
                      </div>
                      <div className="flex items-start gap-2">
                        <span className="text-muted-foreground w-24 shrink-0 font-medium">Titre :</span>
                        <span className="font-mono text-xs bg-background px-2 py-1 rounded border">
                          {t.titlePrefix ? (
                            <><span className="text-primary font-bold">{t.titlePrefix}</span>Votre titre ici</>
                          ) : (
                            'Votre titre ici (aucun préfixe requis)'
                          )}
                        </span>
                      </div>
                      {t.titleBlacklist.length > 0 && (
                        <div className="flex items-start gap-2">
                          <span className="text-muted-foreground w-24 shrink-0 font-medium">Interdit :</span>
                          <div className="flex flex-wrap gap-1">
                            {t.titleBlacklist.map((w, i) => (
                              <span key={i} className="inline-flex items-center text-xs px-1.5 py-0.5 rounded bg-red-100 text-red-700 dark:bg-red-900/30 dark:text-red-400">
                                <Ban className="h-3 w-3 mr-0.5" />{w}
                              </span>
                            ))}
                          </div>
                        </div>
                      )}
                      <div className="flex items-start gap-2">
                        <span className="text-muted-foreground w-24 shrink-0 font-medium">Flair :</span>
                        <span>
                          {t.flairRequired
                            ? t.flairs.length > 0
                              ? `Obligatoire — auto-sélection parmi ${t.flairs.length} flair(s)`
                              : '⚠ Obligatoire — aucun flair récupéré'
                            : 'Non requis'}
                        </span>
                      </div>
                      {t.flairs.length > 0 && (
                        <div className="flex items-start gap-2">
                          <span className="text-muted-foreground w-24 shrink-0 font-medium">Flairs :</span>
                          <div className="flex flex-wrap gap-1">
                            {t.flairs.map((f, i) => (
                              <span key={i} className="inline-flex items-center text-xs px-1.5 py-0.5 rounded bg-blue-100 text-blue-700 dark:bg-blue-900/30 dark:text-blue-400">
                                <Tag className="h-3 w-3 mr-0.5" />{f.text}
                              </span>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Bloqueurs */}
                  {t.blockingReasons.length > 0 && (
                    <div className="p-3 rounded-lg bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-800">
                      <div className="flex items-center gap-2 mb-1">
                        <Ban className="h-4 w-4 text-red-600 dark:text-red-400" />
                        <span className="text-sm font-medium text-red-800 dark:text-red-300">Publication automatique impossible</span>
                      </div>
                      <ul className="text-xs text-red-700 dark:text-red-400 space-y-0.5">
                        {t.blockingReasons.map((r, i) => <li key={i}>• {r}</li>)}
                      </ul>
                    </div>
                  )}

                  {/* Recommandations */}
                  {t.recommendations.length > 0 && (
                    <div className="p-3 rounded-lg bg-amber-50 dark:bg-amber-900/20 border border-amber-200 dark:border-amber-800">
                      <div className="flex items-center gap-2 mb-1">
                        <AlertTriangle className="h-4 w-4 text-amber-600 dark:text-amber-400" />
                        <span className="text-sm font-medium text-amber-800 dark:text-amber-300">Adaptations automatiques</span>
                      </div>
                      <ul className="text-xs text-amber-700 dark:text-amber-400 space-y-0.5">
                        {t.recommendations.map((r, i) => <li key={i}>• {r}</li>)}
                      </ul>
                      <p className="text-[11px] text-amber-600 dark:text-amber-500 mt-2 italic">
                        Ces règles sont appliquées automatiquement lors du lancement d&apos;une campagne.
                      </p>
                    </div>
                  )}

                  {/* Détails étendus */}
                  {isExpanded && (
                    <div className="space-y-4 border-t pt-4">
                      {/* Règles communautaires */}
                      {t.rules.length > 0 && (
                        <div>
                          <h4 className="text-sm font-semibold mb-2 flex items-center gap-2">
                            <Shield className="h-4 w-4" />
                            Règles communautaires ({t.rules.length})
                          </h4>
                          <div className="space-y-1">
                            {t.rules.map((rule, i) => (
                              <div key={i} className="text-xs p-2 rounded bg-muted/50">
                                <span className="font-medium">{rule.title}</span>
                                {rule.description && (
                                  <span className="text-muted-foreground ml-2">— {rule.description}</span>
                                )}
                              </div>
                            ))}
                          </div>
                        </div>
                      )}

                      {/* Infos techniques */}
                      <div className="text-xs text-muted-foreground space-y-1">
                        {t.subscribers && <p>Abonnés : {t.subscribers.toLocaleString('fr-FR')}</p>}
                        {t.lastChecked && (
                          <p>Dernière vérification des règles : {new Date(t.lastChecked).toLocaleString('fr-FR')}</p>
                        )}
                      </div>
                    </div>
                  )}
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
