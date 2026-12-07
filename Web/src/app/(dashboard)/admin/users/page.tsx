'use client';

import { useEffect, useState, useTransition } from 'react';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Select } from '@/components/ui/select';
import { Button } from '@/components/ui/button';

type User = {
  id: string;
  name: string | null;
  email: string;
  role: string;
  active: boolean;
  lastLoginAt: string | null;
  createdAt: string;
};

export default function AdminUsersPage() {
  const [users, setUsers] = useState<User[]>([]);
  const [isPending, startTransition] = useTransition();

  useEffect(() => {
    loadUsers();
  }, []);

  async function loadUsers() {
    const res = await fetch('/api/admin/users');
    if (res.ok) setUsers(await res.json());
  }

  async function handleRoleChange(userId: string, role: string) {
    startTransition(async () => {
      await fetch('/api/admin/users', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'updateRole', userId, role }),
      });
      await loadUsers();
    });
  }

  async function handleToggleActive(userId: string) {
    startTransition(async () => {
      await fetch('/api/admin/users', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'toggleActive', userId }),
      });
      await loadUsers();
    });
  }

  const roleColors: Record<string, string> = {
    superadmin: 'bg-red-100 text-red-700 border-red-200',
    admin: 'bg-blue-100 text-blue-700 border-blue-200',
    user: 'bg-gray-100 text-gray-700 border-gray-200',
  };

  return (
    <div className="space-y-6 w-full">
      <div>
        <h2 className="text-3xl font-bold tracking-tight">Gestion des utilisateurs</h2>
        <p className="text-muted-foreground">{users.length} utilisateur{users.length !== 1 ? 's' : ''}</p>
      </div>

      {users.length === 0 ? (
        <Card>
          <CardContent className="py-12 text-center text-muted-foreground">
            Chargement...
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-3">
          {users.map((u) => (
            <Card key={u.id} className={!u.active ? 'opacity-60' : ''}>
              <CardContent className="py-4">
                <div className="flex items-center justify-between">
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-3">
                      <p className="font-medium">{u.name || 'Sans nom'}</p>
                      <span className={`text-[11px] font-semibold px-2 py-0.5 rounded border ${roleColors[u.role] || roleColors.user}`}>
                        {u.role}
                      </span>
                      {!u.active && (
                        <Badge variant="destructive">Désactivé</Badge>
                      )}
                    </div>
                    <p className="text-sm text-muted-foreground">{u.email}</p>
                    <p className="text-xs text-muted-foreground mt-1">
                      Inscrit le {new Date(u.createdAt).toLocaleDateString('fr-FR')}
                      {u.lastLoginAt && ` · Dernière connexion ${new Date(u.lastLoginAt).toLocaleDateString('fr-FR')}`}
                    </p>
                  </div>

                  <div className="flex items-center gap-2">
                    <Select
                      value={u.role}
                      onChange={(val) => handleRoleChange(u.id, val)}
                      options={[
                        { value: 'user', label: 'Utilisateur' },
                        { value: 'admin', label: 'Admin' },
                        { value: 'superadmin', label: 'Super Admin' },
                      ]}
                    />

                    <Button
                      variant={u.active ? 'outline' : 'default'}
                      size="sm"
                      onClick={() => handleToggleActive(u.id)}
                      disabled={isPending}
                    >
                      {u.active ? 'Désactiver' : 'Activer'}
                    </Button>
                  </div>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
