import './styles/layout.css';
import { useEffect } from 'react';
import { AlertTriangle, X } from 'lucide-react';
import { AmphoreusProvider, useAmphoreus } from './context/AmphoreusContext';
import { installGlobalErrorMonitors } from './services/errorMonitor';
import { installModalScrollLock } from './utils/modalScrollLock';
import AppErrorBoundary from './components/AppErrorBoundary';
import HeaderShell from './components/HeaderShell';
import FooterShell from './components/FooterShell';
import DiscordAuthModal from './components/DiscordAuthModal';
import GuildRegistrationModal from './components/GuildRegistrationModal';
import CommandPalette from './components/CommandPalette';
import TelemetryDrawer from './components/TelemetryDrawer';
import SettingsDrawer from './components/SettingsDrawer';
import LiveChatDrawer from './components/LiveChatDrawer';
import NotificationsDrawer from './components/NotificationsDrawer';
import NetworkLoadingScene from './components/NetworkLoadingScene';
import HomePage from './pages/HomePage';
import GaleryPage from './pages/GaleryPage';
import GamesConnectionPage from './pages/GamesConnectionPage';
import LeaderboardPage from './pages/LeaderboardPage';
import StaffPage from './pages/StaffPage';
import EventPage from './pages/EventPage';
import AgendaPage from './pages/AgendaPage';
import AnnocementPage from './pages/AnnocementPage';
import ProfilePage from './pages/ProfilePage';
import AdminDashboardPage from './pages/AdminDashboardPage';
import AdventurerGuildPage from './pages/AdventurerGuildPage';
import ShopPage from './pages/ShopPage';
import TransferPage from './pages/TransferPage';
import WikiPage from './pages/WikiPage';

function AmphoreusShell() {
  const {
    activePage,
    profileTargetId,
    isGuildRegistered,
    toast,
    networkSceneCycle,
    databaseError,
    clearDatabaseError,
  } = useAmphoreus();
  const safePage = isGuildRegistered ? activePage : 'home';

  useEffect(() => installModalScrollLock(), []);
  useEffect(() => installGlobalErrorMonitors(), []);

  const renderPage = () => {
    switch (safePage) {
      case 'galery':
        return <GaleryPage />;
      case 'games-connection':
        return <GamesConnectionPage />;
      case 'leaderboard':
        return <LeaderboardPage />;
      case 'guild':
        return <AdventurerGuildPage />;
      case 'shop':
        return <ShopPage />;
      case 'transfer':
        return <TransferPage />;
      case 'staff':
        return <StaffPage />;
      case 'event':
        return <EventPage />;
      case 'agenda':
        return <AgendaPage />;
      case 'annocement':
        return <AnnocementPage />;
      case 'wiki':
        return <WikiPage />;
      case 'profile':
        return <ProfilePage key={profileTargetId || 'self'} />;
      case 'admin':
        return <AdminDashboardPage />;
      case 'home':
      default:
        return <HomePage />;
    }
  };

  return (
    <>
      <NetworkLoadingScene key={networkSceneCycle} />
      <HeaderShell />
      {databaseError && (
        <div className="db-alert-banner" role="alert" aria-live="assertive">
          <div className="db-alert-inner">
            <AlertTriangle size={18} className="db-alert-icon" aria-hidden="true" />
            <div className="db-alert-copy">
              <strong className="db-alert-title">Koneksi Server Terputus</strong>
              <span className="db-alert-msg">{databaseError}</span>
            </div>
            <button
              type="button"
              className="db-alert-close"
              onClick={clearDatabaseError}
              aria-label="Tutup notifikasi koneksi server"
            >
              <X size={15} />
            </button>
          </div>
        </div>
      )}
      <main className="main-content">{renderPage()}</main>
      <FooterShell />
      <DiscordAuthModal />
      <GuildRegistrationModal />
      <CommandPalette />
      <TelemetryDrawer />
      <SettingsDrawer />
      <LiveChatDrawer />
      <NotificationsDrawer />
      {toast && (
        <div className={`toast-notice ${toast.tone || 'info'}`} role="status" aria-live="polite">
          {toast.message}
        </div>
      )}
    </>
  );
}

export default function App() {
  return (
    <AppErrorBoundary>
      <AmphoreusProvider>
        <AmphoreusShell />
      </AmphoreusProvider>
    </AppErrorBoundary>
  );
}
