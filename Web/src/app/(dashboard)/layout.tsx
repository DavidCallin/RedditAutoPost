import { Sidebar } from '@/components/Sidebar';

export default function DashboardLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex h-screen w-full">
      <Sidebar />
      <main className="flex-1 min-w-0 overflow-auto bg-muted/30">
        <div className="p-8 w-full">
          {children}
        </div>
      </main>
    </div>
  );
}
