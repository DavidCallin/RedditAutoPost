import { HashRouter, Routes, Route } from 'react-router-dom';
import { ThemeProvider } from './components/ThemeProvider';
import { AppLayout } from './layouts/AppLayout';
import { DashboardPage } from './pages/DashboardPage';
import { CampaignsPage } from './pages/CampaignsPage';
import { CampaignEditPage } from './pages/CampaignEditPage';
import { PostsPage } from './pages/PostsPage';
import { PostEditPage } from './pages/PostEditPage';
import { SubredditsPage } from './pages/SubredditsPage';
import { AccountsPage } from './pages/AccountsPage';
import { CalendarPage } from './pages/CalendarPage';
import { QueuePage } from './pages/QueuePage';
import { HistoryPage } from './pages/HistoryPage';
import { SettingsPage } from './pages/SettingsPage';
import { AdvancedSettingsPage } from './pages/AdvancedSettingsPage';
import { PublishPage } from './pages/PublishPage';
import { Toaster } from './components/Toaster';

export function App() {
  return (
    <ThemeProvider>
    <HashRouter>
      <Routes>
        <Route element={<AppLayout />}>
          <Route path="/" element={<DashboardPage />} />
          <Route path="/publish" element={<PublishPage />} />
          <Route path="/campaigns" element={<CampaignsPage />} />
          <Route path="/campaigns/new" element={<CampaignEditPage />} />
          <Route path="/campaigns/:id" element={<CampaignEditPage />} />
          <Route path="/posts" element={<PostsPage />} />
          <Route path="/posts/new" element={<PostEditPage />} />
          <Route path="/posts/:id" element={<PostEditPage />} />
          <Route path="/subreddits" element={<SubredditsPage />} />
          <Route path="/accounts" element={<AccountsPage />} />
          <Route path="/calendar" element={<CalendarPage />} />
          <Route path="/queue" element={<QueuePage />} />
          <Route path="/history" element={<HistoryPage />} />
          <Route path="/settings" element={<SettingsPage />} />
          <Route path="/advanced-settings" element={<AdvancedSettingsPage />} />
        </Route>
      </Routes>
      <Toaster />
    </HashRouter>
    </ThemeProvider>
  );
}
