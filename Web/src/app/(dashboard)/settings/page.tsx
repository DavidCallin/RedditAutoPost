import { auth } from '@/lib/auth';
import { redirect } from 'next/navigation';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';

export default async function SettingsPage() {
  const session = await auth();
  if (!session?.user) redirect('/login');

  async function updateProfile(formData: FormData) {
    'use server';
    const { prisma } = await import('@/lib/db');
    const sess = await auth();
    if (!sess?.user) return;
    const name = formData.get('name') as string;
    if (name) {
      await prisma.user.update({ where: { id: sess.user.id }, data: { name } });
    }
    const { revalidatePath } = await import('next/cache');
    revalidatePath('/settings');
  }

  return (
    <div className="space-y-6 w-full max-w-2xl">
      <div>
        <h2 className="text-3xl font-bold tracking-tight">Paramètres</h2>
        <p className="text-muted-foreground">Gérez votre profil</p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Profil</CardTitle>
          <CardDescription>Vos informations personnelles</CardDescription>
        </CardHeader>
        <CardContent>
          <form action={updateProfile} className="space-y-4">
            <div className="space-y-2">
              <label className="text-sm font-medium">Nom</label>
              <Input name="name" defaultValue={session.user.name || ''} />
            </div>
            <div className="space-y-2">
              <label className="text-sm font-medium">Email</label>
              <Input value={session.user.email || ''} disabled />
              <p className="text-xs text-muted-foreground">L'email ne peut pas être modifié</p>
            </div>
            <div className="space-y-2">
              <label className="text-sm font-medium">Rôle</label>
              <Input value={session.user.role || 'user'} disabled />
            </div>
            <Button type="submit">Enregistrer</Button>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}
