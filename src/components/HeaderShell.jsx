import { useCallback, useEffect, useRef, useState } from 'react';
import { Lock, Menu, Moon, Search, Sun, X } from 'lucide-react';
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
    theme,
    toggleTheme,
    botStatus,
    currentUser,
    isGuildRegistered,
    setAuthModalOpen,
    setCommandPaletteOpen,
    setTelemetryOpen,
  } = useAmphoreus();

  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [pillStyle, setPillStyle] = useState({ left: 0, width: 0, opacity: 0 });
  const navRef = useRef(null);
  const linkRefs = useRef({});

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
    <header className="site-header">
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
            className="icon-action"
            onClick={toggleTheme}
            aria-label={`Switch to ${theme === 'light' ? 'Dark' : 'Light'} theme`}
            title={theme === 'light' ? 'Switch to Dark Theme' : 'Switch to Light Theme'}
          >
            {theme === 'light' ? <Moon size={16} /> : <Sun size={16} />}
          </button>

          <button
            type="button"
            className="icon-action"
            onClick={() => setCommandPaletteOpen(true)}
            aria-label="Open command search"
            title="Search (Ctrl+K)"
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
              Login Discord
            </button>
          )}

          <button
            type="button"
            className="mobile-menu-btn icon-action"
            onClick={() => setMobileMenuOpen((v) => !v)}
            aria-label="Toggle navigation menu"
          >
            {mobileMenuOpen ? <X size={18} /> : <Menu size={18} />}
          </button>
        </div>
      </div>
    </header>
  );
}
