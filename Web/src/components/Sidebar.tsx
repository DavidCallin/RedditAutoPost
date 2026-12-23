import Link from 'next/link';
import { auth, signOut } from '@/lib/auth';
import {
  LayoutDashboard, Send, Pencil, FileText, Search, Users, Calendar, List, Clock, Settings, Shield, LogOut, UserCircle, BarChart3, Radar, FileEdit, MessageSquare
} from 'lucide-react';
import { ThemeToggle } from '@/components/ThemeToggle';
import { BrowserManager } from '@/components/BrowserManager';

const navItems = [
  { href: '/publish', label: 'Publier', icon: Pencil },
  { href: '/campaigns', label: 'Campagnes', icon: Send },
  { href: '/posts', label: 'Publications', icon: FileText },
  { href: '/subreddits', label: 'Subreddits', icon: Search },
  { href: '/accounts', label: 'Comptes Reddit', icon: Users },
  { href: '/calendar', label: 'Calendrier', icon: Calendar },
  { href: '/queue', label: 'File d\'attente', icon: List },
  { href: '/tracking', label: 'Tracking', icon: Radar },
  { href: '/commenter', label: 'À commenter', icon: MessageSquare },
  { href: '/templates', label: 'Templates', icon: FileEdit },
  { href: '/performances', label: 'Performances', icon: BarChart3 },
  { href: '/history', label: 'Historique', icon: Clock },
  { href: '/settings', label: 'Paramètres', icon: Settings },
];

export async function Sidebar() {
  const session = await auth();
  const isSuperAdmin = session?.user?.role === 'superadmin';

  return (
    <aside className="w-64 bg-card border-r flex flex-col h-full shrink-0">
      <div className="p-6 border-b">
        <h1 className="text-lg font-bold text-primary">Reddit Post Assistant</h1>
        <p className="text-xs text-muted-foreground">{process.env.APP_DATA_DIR ? 'Version Desktop' : 'Version Web'}</p>
      </div>

      <nav className="flex-1 p-3 space-y-1 overflow-y-auto">
        {navItems.map((item) => (
          <Link
            key={item.href}
            href={item.href}
            className="flex items-center gap-3 px-3 py-2 rounded-lg text-sm text-muted-foreground hover:bg-accent hover:text-accent-foreground transition-colors"
          >
            <item.icon className="h-4 w-4" />
            {item.label}
          </Link>
        ))}

        {isSuperAdmin && (
          <>
            <div className="pt-4 pb-2">
              <p className="px-3 text-xs font-semibold text-muted-foreground uppercase tracking-wider">Administration</p>
            </div>
            <Link href="/admin/users" className="flex items-center gap-3 px-3 py-2 rounded-lg text-sm text-muted-foreground hover:bg-accent hover:text-accent-foreground transition-colors">
              <UserCircle className="h-4 w-4" />
              Utilisateurs
            </Link>
            <Link href="/admin/settings" className="flex items-center gap-3 px-3 py-2 rounded-lg text-sm text-muted-foreground hover:bg-accent hover:text-accent-foreground transition-colors">
              <Shield className="h-4 w-4" />
              Paramètres avancés
            </Link>
          </>
        )}
      </nav>

      <BrowserManager />
      <div className="px-3 py-2 border-t">
        <ThemeToggle />
      </div>
      <div className="p-3 border-t">
        <div className="flex items-center gap-3 px-3 py-2">
          <div className="flex-1 min-w-0">
            <p className="text-sm font-medium truncate">{session?.user?.name}</p>
            <p className="text-xs text-muted-foreground truncate">{session?.user?.email}</p>
            <Badge role={session?.user?.role || 'user'} />
          </div>
          <form action={async () => { 'use server'; await signOut({ redirectTo: '/login' }); }}>
            <button type="submit" className="p-2 rounded-md hover:bg-accent text-muted-foreground" title="Déconnexion">
              <LogOut className="h-4 w-4" />
            </button>
          </form>
        </div>
      </div>
    </aside>
  );
}

function Badge({ role }: { role: string }) {
  const colors: Record<string, string> = {
    superadmin: 'bg-red-100 text-red-700 dark:bg-red-900/30 dark:text-red-400',
    admin: 'bg-blue-100 text-blue-700 dark:bg-blue-900/30 dark:text-blue-400',
    user: 'bg-gray-100 text-gray-700 dark:bg-gray-800 dark:text-gray-400',
  };
  return (
    <span className={`inline-block mt-1 text-[10px] font-semibold px-1.5 py-0.5 rounded ${colors[role] || colors.user}`}>
      {role}
    </span>
  );
}
