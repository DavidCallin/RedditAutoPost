import { createPost, getAccounts } from '@/lib/actions';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { FormSelect } from '@/components/ui/form-select';

export default async function NewPostPage() {
  const accounts = await getAccounts();

  return (
    <div className="w-full max-w-2xl">
      <h2 className="text-3xl font-bold tracking-tight mb-6">Nouveau post</h2>
      <Card>
        <CardHeader><CardTitle>Détails du post</CardTitle></CardHeader>
        <CardContent>
          <form action={createPost} className="space-y-4">
            <div className="space-y-2">
              <label className="text-sm font-medium">Nom *</label>
              <Input name="name" required placeholder="Nom du post" />
            </div>
            <div className="space-y-2">
              <label className="text-sm font-medium">Type</label>
              <FormSelect
                name="type"
                defaultValue="text"
                options={[
                  { value: 'text', label: 'Texte' },
                  { value: 'link', label: 'Lien' },
                  { value: 'image', label: 'Image' },
                ]}
              />
            </div>
            <div className="space-y-2">
              <label className="text-sm font-medium">Titre</label>
              <Input name="title" maxLength={300} placeholder="Titre du post (300 caractères max)" />
            </div>
            <div className="space-y-2">
              <label className="text-sm font-medium">Contenu</label>
              <textarea name="content" className="flex w-full rounded-md border border-input bg-background text-foreground px-3 py-2 text-sm shadow-sm placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring min-h-[120px]" placeholder="Contenu du post" />
            </div>
            <div className="space-y-2">
              <label className="text-sm font-medium">URL (pour posts lien)</label>
              <Input name="url" type="url" placeholder="https://example.com" />
            </div>
            <Button type="submit" className="w-full">Créer le post</Button>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}
