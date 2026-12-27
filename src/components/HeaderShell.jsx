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
    currentUser,
    isGuildRegistered,
    setAuthModalOpen,
    setCommandPaletteOpen,
    setSettingsOpen,
    openChatWithUser,
    totalUnreadChatMessages,
  } = useAmphoreus();

  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [profileMenuOpen, setProfileMenuOpen] = useState(false);
  const [pillStyle, setPillStyle] = useState({ left: 0, width: 0, opacity: 0 });
  const headerRef = useRef(null);
  const navRef = useRef(null);
  const menuBtnRef = useRef(null);
  const linkRefs = useRef({});

  useEffect(() => {
    if (!mobileMenuOpen) return undefined;
    const onPointerDown = (e) => {
      if (
        !navRef.current?.contains(e.target) &&
        !menuBtnRef.current?.contains(e.target)
      ) {
        setMobileMenuOpen(false);
      }
    };
    const onKeyDown = (e) => {
      if (e.key === 'Escape') {
        setMobileMenuOpen(false);
        menuBtnRef.current?.focus();
      }
    };
    const onResize = () => {
      if (window.innerWidth > 1360) setMobileMenuOpen(false);
    };
    document.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('resize', onResize);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('resize', onResize);
    };
  }, [mobileMenuOpen]);

  const closeAllHeaderMenus = () => {
    setMobileMenuOpen(false);
    setProfileMenuOpen(false);
  };

  const handleProfileOpenChange = (nextOpen) => {
    if (nextOpen) setMobileMenuOpen(false);
    setProfileMenuOpen(Boolean(nextOpen));
  };

  const toggleMobileMenu = () => {
    setMobileMenuOpen((prev) => {
      const next = !prev;
      if (next) setProfileMenuOpen(false);
      return next;
    });
  };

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
    closeAllHeaderMenus();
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
            className={`icon-action has-badge ${totalUnreadChatMessages > 0 ? 'is-unread' : ''}`}
            onClick={() => {
              closeAllHeaderMenus();
              openChatWithUser();
            }}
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
            onClick={() => {
              closeAllHeaderMenus();
              setSettingsOpen(true);
            }}
            aria-label="Open Website Settings"
            title="Pengaturan Website & Tema"
          >
            <Settings size={16} />
          </button>

          <button
            type="button"
            className="icon-action"
            onClick={() => {
              closeAllHeaderMenus();
              setCommandPaletteOpen(true);
            }}
            aria-label="Search users and pages"
            title="Cari User, Friendlist & Halaman (Ctrl+K)"
          >
            <Search size={16} />
          </button>

          {currentUser ? (
            <ProfileDropdown open={profileMenuOpen} onOpenChange={handleProfileOpenChange} />
          ) : (
            <button
              type="button"
              className="action-primary header-login-btn"
              onClick={() => {
                closeAllHeaderMenus();
                setAuthModalOpen(true);
              }}
            >
              <LogIn size={13} className="header-login-icon" aria-hidden="true" />
              <span className="header-login-full">Login Discord</span>
              <span className="header-login-short">Login</span>
            </button>
          )}

          <button
            ref={menuBtnRef}
            type="button"
            className="mobile-menu-btn icon-action"
            onClick={toggleMobileMenu}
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
