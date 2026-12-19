import { useCallback, useEffect, useRef, useState } from 'react';
import { Lock, LogIn, Menu, MessageCircle, Search, Settings, X } from 'lucide-react';
import { useAmphoreus } from '../context/AmphoreusContext';
import AmphoreusLogo from './AmphoreusLogo';
import ProfileDropdown from './ProfileDropdown';

const NAV_ITEMS = [
  { id: 'home', label: 'Home' },
  { id: 'galery', label: 'Galery' },
  { id: 'games-connection', label: 'Games Connection' },
  { id: 'leaderboard', label: 'Leaderboard' },
  { id: 'staff', label: 'Staff' },
  { id: 'event', label: 'Event' },
  { id: 'agenda', label: 'Agenda' },
  { id: 'annocement', label: 'Annocement' },
];

export default function HeaderShell() {
  const {
    activePage,
    navigate,
    botStatus,
    currentUser,
    isGuildRegistered,
    setAuthModalOpen,
    setCommandPaletteOpen,
    setTelemetryOpen,
    setSettingsOpen,
    openChatWithUser,
    totalUnreadChatMessages,
  } = useAmphoreus();

  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [pillStyle, setPillStyle] = useState({ left: 0, width: 0, opacity: 0 });
  const headerRef = useRef(null);
  const navRef = useRef(null);
  const linkRefs = useRef({});

  useEffect(() => {
    if (!mobileMenuOpen) return undefined;
    const onPointerDown = (e) => {
      if (headerRef.current && !headerRef.current.contains(e.target)) {
        setMobileMenuOpen(false);
      }
    };
    const onKeyDown = (e) => {
      if (e.key === 'Escape') setMobileMenuOpen(false);
    };
    document.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [mobileMenuOpen]);

  const updatePill = useCallback(() => {
    const activeEl = linkRefs.current[activePage];
    if (!activeEl || !navRef.current) {
      setPillStyle((prev) => ({ ...prev, opacity: 0 }));
      return;
    }
    setPillStyle({
      left: activeEl.offsetLeft,
      width: activeEl.offsetWidth,
      opacity: 1,
    });
  }, [activePage]);

  useEffect(() => {
    updatePill();
    window.addEventListener('resize', updatePill);
    let observer;
    if (typeof ResizeObserver !== 'undefined' && navRef.current) {
      observer = new ResizeObserver(updatePill);
      observer.observe(navRef.current);
    }
    return () => {
      window.removeEventListener('resize', updatePill);
      observer?.disconnect();
    };
  }, [updatePill, isGuildRegistered]);

  const handleNav = (id) => {
    navigate(id);
    setMobileMenuOpen(false);
  };

  return (
    <header className="site-header" ref={headerRef}>
      <div className="header-main">
        <button
          type="button"
          className="brand-trigger"
          onClick={() => handleNav('home')}
          aria-label="Amphoreus Universe Home"
        >
          <AmphoreusLogo size={34} showText />
        </button>

        <nav
          ref={navRef}
          className={`nav-capsule ${mobileMenuOpen ? 'mobile-open' : ''}`}
          aria-label="Primary Navigation"
        >
          <span
            className="nav-active-pill"
            aria-hidden="true"
            style={{
              left: `${pillStyle.left}px`,
              width: `${pillStyle.width}px`,
              opacity: pillStyle.opacity,
            }}
          />
          {NAV_ITEMS.map((item) => {
            const isLocked = !isGuildRegistered && item.id !== 'home';
            return (
              <button
                key={item.id}
                ref={(el) => {
                  linkRefs.current[item.id] = el;
                }}
                type="button"
                onClick={() => handleNav(item.id)}
                title={isLocked ? 'Daftar Adventurer Guild terlebih dahulu untuk membuka halaman ini' : item.label}
                className={`nav-link ${activePage === item.id ? 'active' : ''} ${isLocked ? 'is-locked' : ''}`}
              >
                <span>{item.label}</span>
                {isLocked && <Lock size={11} aria-hidden="true" style={{ opacity: 0.72 }} />}
              </button>
            );
          })}
        </nav>

        <div className="header-actions">
          <button
            type="button"
            className="pulse-trigger hide-tablet"
            onClick={() => setTelemetryOpen(true)}
            title="Inspect live Discord Bot & Firebase telemetry"
          >
            <span className={`pulse-beacon ${botStatus.online ? '' : 'offline'}`} aria-hidden="true" />
            <span className="pulse-label mono">
              <span>{botStatus.onlineCount}</span>
              <span>LIVE</span>
            </span>
          </button>

          <button
            type="button"
            className={`icon-action has-badge ${totalUnreadChatMessages > 0 ? 'is-unread' : ''}`}
            onClick={() => openChatWithUser()}
            aria-label={
              totalUnreadChatMessages > 0
                ? `Buka Live Chat (${totalUnreadChatMessages} pesan belum dibaca)`
                : 'Open Live Chat'
            }
            title={
              totalUnreadChatMessages > 0
                ? `${totalUnreadChatMessages} pesan Live Chat belum dibaca`
                : 'Live Chat Antar User'
            }
          >
            <MessageCircle size={16} aria-hidden="true" />
            {totalUnreadChatMessages > 0 && (
              <>
                <span className="header-unread-halo" aria-hidden="true" />
                <span className="header-unread-badge mono">
                  {totalUnreadChatMessages > 9 ? '9+' : totalUnreadChatMessages}
                </span>
              </>
            )}
          </button>

          <button
            type="button"
            className="icon-action settings-trigger"
            onClick={() => setSettingsOpen(true)}
            aria-label="Open Website Settings"
            title="Pengaturan Website & Tema"
          >
            <Settings size={16} />
          </button>

          <button
            type="button"
            className="icon-action"
            onClick={() => setCommandPaletteOpen(true)}
            aria-label="Search users and pages"
            title="Cari User, Friendlist & Halaman (Ctrl+K)"
          >
            <Search size={16} />
          </button>

          {currentUser ? (
            <ProfileDropdown />
          ) : (
            <button
              type="button"
              className="action-primary header-login-btn"
              onClick={() => setAuthModalOpen(true)}
            >
              <LogIn size={13} className="header-login-icon" aria-hidden="true" />
              <span className="header-login-full">Login Discord</span>
              <span className="header-login-short">Login</span>
            </button>
          )}

          <button
            type="button"
            className="mobile-menu-btn icon-action"
            onClick={() => setMobileMenuOpen((v) => !v)}
            aria-label="Toggle navigation menu"
            aria-expanded={mobileMenuOpen}
          >
            {mobileMenuOpen ? <X size={16} /> : <Menu size={16} />}
          </button>
        </div>
      </div>
    </header>
  );
}
