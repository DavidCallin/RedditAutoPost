import { Sun, Moon, Monitor } from 'lucide-react';
import { useTheme } from './ThemeProvider';

const themes = [
  { value: 'system' as const, label: 'Système', icon: Monitor },
  { value: 'light' as const, label: 'Clair', icon: Sun },
  { value: 'dark' as const, label: 'Sombre', icon: Moon },
];

export function ThemeToggle() {
  const { theme, setTheme } = useTheme();

  return (
    <div className="flex items-center gap-1 rounded-lg bg-muted p-1">
      {themes.map(({ value, label, icon: Icon }) => (
        <button
          key={value}
          onClick={() => setTheme(value)}
          className={`flex items-center gap-1.5 rounded-md px-2 py-1 text-xs transition-colors ${
            theme === value
              ? 'bg-background text-foreground shadow-sm'
              : 'text-muted-foreground hover:text-foreground'
          }`}
          title={label}
        >
          <Icon className="h-3.5 w-3.5" />
          <span>{label}</span>
        </button>
      ))}
    </div>
  );
}
