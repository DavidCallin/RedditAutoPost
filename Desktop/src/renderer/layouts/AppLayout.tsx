import { Outlet, NavLink, useLocation } from 'react-router-dom';
import {
  LayoutDashboard,
  Pencil,
  Megaphone,
  FileText,
  Search,
  Users,
  Calendar,
  ListOrdered,
  History,
  Settings,
} from 'lucide-react';
import { cn } from '@renderer/lib/utils';
import { useSecretSequence } from '@renderer/hooks/useSecretSequence';
import { ThemeToggle } from '@renderer/components/ThemeToggle';
import { BrowserManager } from '@renderer/components/BrowserManager';

const navItems = [
  { to: '/', icon: LayoutDashboard, label: 'Tableau de bord' },
  { to: '/publish', icon: Pencil, label: 'Publier' },
  { to: '/campaigns', icon: Megaphone, label: 'Campagnes' },
  { to: '/posts', icon: FileText, label: 'Publications' },
  { to: '/subreddits', icon: Search, label: 'Subreddits' },
  { to: '/accounts', icon: Users, label: 'Comptes Reddit' },
  { to: '/calendar', icon: Calendar, label: 'Calendrier' },
  { to: '/queue', icon: ListOrdered, label: 'File de publication' },
  { to: '/history', icon: History, label: 'Historique' },
  { to: '/settings', icon: Settings, label: 'Paramètres' },
];

export function AppLayout() {
  const location = useLocation();
  useSecretSequence();

  return (
    <div className="flex h-screen w-full">
      <aside className="w-64 border-r bg-card flex flex-col shrink-0">
        <div className="p-4 border-b">
          <h1 className="text-lg font-bold text-primary">Reddit Post Assistant</h1>
          <p className="text-xs text-muted-foreground">Gestion de publications</p>
        </div>
        <nav className="flex-1 overflow-auto p-2">
          {navItems.map(({ to, icon: Icon, label }) => (
            <NavLink
              key={to}
              to={to}
              className={({ isActive }) =>
                cn(
                  'flex items-center gap-3 rounded-md px-3 py-2 text-sm transition-colors',
                  isActive || (to !== '/' && location.pathname.startsWith(to))
                    ? 'bg-primary/10 text-primary font-medium'
                    : 'text-muted-foreground hover:bg-accent hover:text-accent-foreground',
                  to === '/' && location.pathname !== '/' && 'text-muted-foreground hover:bg-accent hover:text-accent-foreground'
                )
              }
              end={to === '/'}
            >
              <Icon className="h-4 w-4" />
              {label}
            </NavLink>
          ))}
        </nav>
        <BrowserManager />
        <div className="px-3 py-2 border-t">
          <ThemeToggle />
        </div>
        <div className="p-4 border-t text-xs text-muted-foreground">
          v1.0.0
        </div>
      </aside>
      <main className="flex-1 min-w-0 overflow-auto">
        <div className="p-6 w-full">
          <Outlet />
        </div>
      </main>
    </div>
  );
}
