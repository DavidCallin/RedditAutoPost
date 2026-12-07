import { useEffect, useState } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@renderer/components/ui/card';
import { Button } from '@renderer/components/ui/button';
import { Badge } from '@renderer/components/ui/badge';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@renderer/components/ui/table';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@renderer/components/ui/tabs';
import { ipc } from '@renderer/lib/api';
import { IPC_CHANNELS } from '@shared/constants/index';
import { showToast } from '@renderer/components/Toaster';
import type { Report, ExecutionLog } from '@shared/types/index';
import { Download, FileText } from 'lucide-react';

export function HistoryPage() {
  const [reports, setReports] = useState<Report[]>([]);
  const [logs, setLogs] = useState<ExecutionLog[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    async function load() {
      try {
        const [reportsData, logsData] = await Promise.all([
          ipc<{ items: Report[] }>(IPC_CHANNELS.REPORTS_LIST, { pageSize: 50 }),
          ipc<{ items: ExecutionLog[] }>(IPC_CHANNELS.LOGS_LIST, { pageSize: 100 }),
        ]);
        setReports(reportsData.items);
        setLogs(logsData.items);
      } catch (err) {
        showToast({ title: 'Erreur', description: String(err), variant: 'destructive' });
      } finally {
        setLoading(false);
      }
    }
    load();
  }, []);

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-3xl font-bold tracking-tight">Historique et rapports</h2>
        <p className="text-muted-foreground">Consultez les résultats de vos campagnes</p>
      </div>

      <Tabs defaultValue="reports">
        <TabsList>
          <TabsTrigger value="reports">Rapports ({reports.length})</TabsTrigger>
          <TabsTrigger value="logs">Journal ({logs.length})</TabsTrigger>
        </TabsList>

        <TabsContent value="reports">
          <Card>
            <CardContent className="p-0">
              {loading ? (
                <div className="p-8 text-center text-muted-foreground">Chargement...</div>
              ) : reports.length === 0 ? (
                <div className="p-8 text-center text-muted-foreground">Aucun rapport disponible.</div>
              ) : (
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Campagne</TableHead>
                      <TableHead>Réussies</TableHead>
                      <TableHead>Échouées</TableHead>
                      <TableHead>Ignorées</TableHead>
                      <TableHead>Durée</TableHead>
                      <TableHead>Date</TableHead>
                      <TableHead className="text-right">Export</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {reports.map((report) => (
                      <TableRow key={report.id}>
                        <TableCell className="font-medium">{(report.campaign as any)?.name || '—'}</TableCell>
                        <TableCell><Badge variant="success">{report.totalSucceeded}</Badge></TableCell>
                        <TableCell><Badge variant="destructive">{report.totalFailed}</Badge></TableCell>
                        <TableCell><Badge variant="secondary">{report.totalSkipped}</Badge></TableCell>
                        <TableCell>{Math.round(report.duration / 1000)}s</TableCell>
                        <TableCell>{new Date(report.createdAt).toLocaleString('fr-FR')}</TableCell>
                        <TableCell className="text-right">
                          <Button variant="ghost" size="icon" title="Télécharger">
                            <Download className="h-4 w-4" />
                          </Button>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="logs">
          <Card>
            <CardContent className="p-0">
              {loading ? (
                <div className="p-8 text-center text-muted-foreground">Chargement...</div>
              ) : logs.length === 0 ? (
                <div className="p-8 text-center text-muted-foreground">Aucun événement enregistré.</div>
              ) : (
                <div className="max-h-[600px] overflow-auto">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Niveau</TableHead>
                        <TableHead>Événement</TableHead>
                        <TableHead>Message</TableHead>
                        <TableHead>Date</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {logs.map((log) => (
                        <TableRow key={log.id}>
                          <TableCell>
                            <Badge variant={log.level === 'error' ? 'destructive' : log.level === 'warn' ? 'warning' : 'secondary'}>
                              {log.level}
                            </Badge>
                          </TableCell>
                          <TableCell className="font-mono text-xs">{log.event}</TableCell>
                          <TableCell className="max-w-[300px] truncate text-sm">{log.message}</TableCell>
                          <TableCell className="text-sm">{new Date(log.createdAt).toLocaleString('fr-FR')}</TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>
    </div>
  );
}
