import { createCampaign, getAccounts } from '@/lib/actions';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { FormSelect } from '@/components/ui/form-select';

export default async function NewCampaignPage() {
  const accounts = await getAccounts();

  return (
    <div className="w-full">
      <h2 className="text-3xl font-bold tracking-tight mb-6">Nouvelle campagne</h2>
      <Card>
        <CardHeader><CardTitle>Détails de la campagne</CardTitle></CardHeader>
        <CardContent>
          <form action={createCampaign} className="space-y-4">
            <div className="space-y-2">
              <label className="text-sm font-medium">Nom *</label>
              <Input name="name" required placeholder="Ma campagne" />
            </div>
            <div className="space-y-2">
              <label className="text-sm font-medium">Description</label>
              <textarea name="description" className="flex w-full rounded-md border border-input bg-background text-foreground px-3 py-2 text-sm shadow-sm placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring min-h-[80px]" placeholder="Description optionnelle" />
            </div>
            <div className="space-y-2">
              <label className="text-sm font-medium">Compte Reddit</label>
              <FormSelect
                name="accountId"
                placeholder="Aucun"
                options={accounts.map((a) => ({ value: a.id, label: a.username }))}
              />
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2">
                <label className="text-sm font-medium">Mots-clés</label>
                <Input name="keywords" placeholder="dev web, marketing" />
              </div>
              <div className="space-y-2">
                <label className="text-sm font-medium">Nombre de subreddits</label>
                <Input name="targetCount" type="number" defaultValue={3} min={1} />
              </div>
            </div>
            <div className="space-y-2">
              <label className="text-sm font-medium">Titre du post</label>
              <Input name="title" maxLength={300} placeholder="Titre (300 caractères max)" />
            </div>
            <div className="space-y-2">
              <label className="text-sm font-medium">Contenu</label>
              <textarea name="content" className="flex w-full rounded-md border border-input bg-background text-foreground px-3 py-2 text-sm shadow-sm placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring min-h-[120px]" placeholder="Contenu du post" />
            </div>
            <div className="space-y-2">
              <label className="text-sm font-medium">URL (pour posts lien)</label>
              <Input name="url" type="url" placeholder="https://example.com" />
            </div>
            <div className="space-y-2">
              <label className="text-sm font-medium">Mode</label>
              <FormSelect
                name="mode"
                defaultValue="manual"
                options={[
                  { value: 'manual', label: 'Manuel' },
                  { value: 'automatic', label: 'Automatique' },
                ]}
              />
            </div>
            <Button type="submit" className="w-full">Créer la campagne</Button>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}
