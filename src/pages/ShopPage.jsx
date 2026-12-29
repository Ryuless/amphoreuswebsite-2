import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Clock,
  Coins,
  Compass,
  Eye,
  Package,
  RotateCcw,
  ShieldAlert,
  Sparkles,
  Store,
  Tag,
  User,
  X,
} from 'lucide-react';
import { useAmphoreus } from '../context/AmphoreusContext';
import {
  ALL_COSMETIC_ITEMS,
  AVATAR_FRAMES,
  COIN_SHOP_ITEMS,
  COSMETIC_GROUPS,
  COSMETIC_PACKAGES,
  COSMETIC_THEME_META,
  DRAWER_THEMES,
  LEADERBOARD_BANNERS,
  NAME_EFFECTS,
  PROFILE_BANNERS,
  SHOP_CATEGORY_SECTIONS,
  SHOP_ITEMS_PER_LIST,
  evaluateItemCooldown,
  evaluatePackagePurchasePricing,
  formatCosmeticTagLine,
  formatShopItemHeading,
  getActiveXpBoostStatus,
  getDrawerThemeClass,
  getLeaderboardBannerClass,
  getNameEffectClass,
  getProfileBannerClass,
  handleInteractiveBannerPointerMove,
  normalizeShopDiscounts,
  resolveShopDiscountedPrice,
} from '../utils/coinShopHelpers';
import BannerEffectLayer from '../components/BannerEffectLayer';
import CitizenDrawerContent from '../components/CitizenDrawerContent';
import CosmeticAvatar from '../components/CosmeticAvatar';
import ModalPortal from '../components/ModalPortal';
import { AnimatedNumber } from '../components/MotionPrimitives';
import PaginationBar from '../components/PaginationBar';
import TierBadge from '../components/TierBadge';
import TitleChip from '../components/TitleChip';

const SHOP_TABS = [
  { id: 'all', label: 'Semua' },
  { id: 'items', label: 'Item' },
  { id: 'package', label: 'Package' },
  { id: 'cosmetics', label: 'Kosmetik' },
  { id: 'titles', label: 'Title Market' },
];

const COSMETIC_THEME_FILTERS = [
  { id: 'all', label: 'Semua Tema' },
  { id: 'api', label: 'Tema Api' },
  { id: 'galaksi', label: 'Tema Galaksi' },
  { id: 'soul', label: 'Tema Soul' },
  { id: 'kny', label: 'Kimetsu no Yaiba' },
  { id: 'non_animasi', label: 'Non-Animasi (Terpisah)' },
  { id: 'classic_anim', label: 'Klasik Beranimasi' },
];

const COSMETIC_LIST_BY_GROUP = {
  frames: AVATAR_FRAMES,
  profile_banners: PROFILE_BANNERS,
  leaderboard_banners: LEADERBOARD_BANNERS,
  name_effects: NAME_EFFECTS,
  drawer_themes: DRAWER_THEMES,
};

function paginateEntries(list, page, pageSize = SHOP_ITEMS_PER_LIST) {
  const totalPages = Math.max(1, Math.ceil(list.length / pageSize));
  const safePage = Math.max(1, Math.min(page, totalPages));
  const start = (safePage - 1) * pageSize;
  return {
    slice: list.slice(start, start + pageSize),
    safePage,
    totalPages,
  };
}

export default function ShopPage() {
  const {
    currentUser,
    setAuthModalOpen,
    botConfig,
    leaderboard,
    getMemberStanding,
    getMemberAdventurer,
    getMemberStatus,
    titles,
    getTitleById,
    purchaseCoinShopItem,
    equipCosmetic,
    equipCosmeticPackage,
    purchaseTitleWithCoins,
    navigate,
    openProfilePage,
  } = useAmphoreus();

  const [shopTab, setShopTab] = useState('all');
  const [cosmeticThemeFilter, setCosmeticThemeFilter] = useState('all');
  const [itemsPage, setItemsPage] = useState(1);
  const [packagesPage, setPackagesPage] = useState(1);
  const [cosmeticsPage, setCosmeticsPage] = useState(1);
  const [titlesPage, setTitlesPage] = useState(1);
  const [inspectedPackage, setInspectedPackage] = useState(null);
  const [detailDrawerTarget, setDetailDrawerTarget] = useState(null);
  const [previewOverride, setPreviewOverride] = useState({
    frame: '',
    profile_banner: '',
    leaderboard_banner: '',
    name_effect: '',
    drawer_theme: '',
  });
  const [nowMs, setNowMs] = useState(() => Date.now());

  const itemsRef = useRef(null);
  const packagesRef = useRef(null);
  const cosmeticsRef = useRef(null);
  const titlesRef = useRef(null);

  const activeDiscounts = useMemo(
    () => normalizeShopDiscounts(botConfig?.shopDiscounts),
    [botConfig?.shopDiscounts]
  );

  const myLeaderboard = useMemo(
    () =>
      currentUser
        ? leaderboard.find(
            (m) => m.discordId === currentUser.discordId || m.username === currentUser.username
          )
        : null,
    [currentUser, leaderboard]
  );

  const xpBoostStatus = getActiveXpBoostStatus(
    myLeaderboard?.xpBoostExpiresAt,
    nowMs,
    myLeaderboard?.xpBoostRate
  );

  const hasActiveShopTimer = useMemo(() => {
    if (xpBoostStatus.active) return true;
    if (!myLeaderboard) return false;
    return COIN_SHOP_ITEMS.some((item) => evaluateItemCooldown(item, myLeaderboard, nowMs).onCooldown);
  }, [xpBoostStatus.active, myLeaderboard, nowMs]);

  useEffect(() => {
    if (!hasActiveShopTimer) return undefined;
    const id = window.setInterval(() => {
      setNowMs(Date.now());
    }, 1000);
    return () => window.clearInterval(id);
  }, [hasActiveShopTimer]);

  const myCoins = myLeaderboard?.coins ?? currentUser?.coins ?? 0;
  const myRep = myLeaderboard?.reputation ?? currentUser?.reputation ?? 0;
  const myTitle = getTitleById(myLeaderboard?.equippedTitleId || currentUser?.equippedTitleId);

  const totalOwnedCosmetics = useMemo(() => {
    if (!myLeaderboard) return 0;
    return COSMETIC_GROUPS.reduce(
      (sum, grp) =>
        sum +
        (Array.isArray(myLeaderboard[grp.unlockedField]) ? myLeaderboard[grp.unlockedField].length : 0),
      0
    );
  }, [myLeaderboard]);

  const ownedTitles = useMemo(
    () => (Array.isArray(myLeaderboard?.unlockedTitles) ? myLeaderboard.unlockedTitles : []),
    [myLeaderboard]
  );

  const pricedTitles = useMemo(
    () => titles.filter((t) => Number(t.coinPrice) > 0),
    [titles]
  );

  const ownedPaidTitlesCount = useMemo(
    () => pricedTitles.filter((t) => ownedTitles.includes(t.id)).length,
    [pricedTitles, ownedTitles]
  );

  // Page List 1: Items (20 items -> 4 pages x 5 items)
  const itemEntries = useMemo(() => {
    const rows = [];
    SHOP_CATEGORY_SECTIONS.forEach((sec) => {
      COIN_SHOP_ITEMS.filter((it) => it.category === sec.id).forEach((item) => {
        rows.push({
          ...item,
          sectionKicker: sec.kicker,
          sectionTitle: sec.title,
          sectionDesc: sec.description,
        });
      });
    });
    return rows;
  }, []);

  // Page List 2: Cosmetic Packages (Api, Galaksi, Soul -> 5 per page)
  const packagePaging = useMemo(
    () => paginateEntries(COSMETIC_PACKAGES, packagesPage, SHOP_ITEMS_PER_LIST),
    [packagesPage]
  );

  // Page List 3: Individual Cosmetics (Filtered by Theme, 5 per page)
  const cosmeticEntries = useMemo(() => {
    const rows = [];
    COSMETIC_GROUPS.forEach((grp) => {
      (COSMETIC_LIST_BY_GROUP[grp.id] || []).forEach((cos) => {
        if (cosmeticThemeFilter === 'all' || cos.theme === cosmeticThemeFilter) {
          rows.push({
            ...cos,
            group: grp,
          });
        }
      });
    });
    return rows;
  }, [cosmeticThemeFilter]);

  const itemPaging = useMemo(
    () => paginateEntries(itemEntries, itemsPage, SHOP_ITEMS_PER_LIST),
    [itemEntries, itemsPage]
  );

  const cosmeticPaging = useMemo(
    () => paginateEntries(cosmeticEntries, cosmeticsPage, SHOP_ITEMS_PER_LIST),
    [cosmeticEntries, cosmeticsPage]
  );

  const titlePaging = useMemo(
    () => paginateEntries(pricedTitles, titlesPage, SHOP_ITEMS_PER_LIST),
    [pricedTitles, titlesPage]
  );

  const activeItemMeta = useMemo(() => {
    const first = itemPaging.slice[0];
    return {
      kicker: first?.sectionKicker || 'Daftar Item Treasury',
      title: first?.sectionTitle || 'Item Utilitas & Progresi',
      description:
        first?.sectionDesc ||
        'Berbagai Scroll EXP, Blessing Discord XP, serta persembahan Reputasi dengan tampilan 5 item per halaman.',
    };
  }, [itemPaging.slice]);

  const activeCosmeticMeta = useMemo(() => {
    if (cosmeticThemeFilter !== 'all') {
      const themeInfo = COSMETIC_THEME_META[cosmeticThemeFilter];
      return {
        kicker: `Filter Tema · ${themeInfo?.label || cosmeticThemeFilter}`,
        title: `Kosmetik Satuan: ${themeInfo?.label || 'Pilihan'}`,
        description:
          cosmeticThemeFilter === 'non_animasi'
            ? 'Koleksi Non-Animasi berdiri terpisah (tidak masuk package) dengan harga jauh lebih terjangkau.'
            : 'Kosmetik bertema yang juga tersedia sebagai bagian dari Package dengan harga bundel lebih hemat.',
        group: cosmeticPaging.slice[0]?.group || COSMETIC_GROUPS[0],
        showClearEquipped: false,
      };
    }
    const first = cosmeticPaging.slice[0];
    const grp = first?.group || COSMETIC_GROUPS[0];
    const uniqueGroups = new Set(cosmeticPaging.slice.map((c) => c.group.id));
    return {
      kicker: uniqueGroups.size === 1 ? grp.kicker : 'Katalog Kosmetik Satuan',
      title: uniqueGroups.size === 1 ? grp.title : 'Kosmetik Profil & Leaderboard',
      description: grp.description,
      group: grp,
      showClearEquipped: uniqueGroups.size === 1,
    };
  }, [cosmeticPaging.slice, cosmeticThemeFilter]);

  const previewMember = useMemo(() => {
    const base = myLeaderboard ||
      currentUser || {
        displayName: 'Member Amphoreus',
        username: 'member',
        tier: 'Mortal',
        xp: 2400,
        level: 3,
        reputation: 120,
      };
    return {
      ...base,
      equippedFrameId: previewOverride.frame || myLeaderboard?.equippedFrameId || '',
      equippedProfileBannerId:
        previewOverride.profile_banner || myLeaderboard?.equippedProfileBannerId || '',
      equippedLeaderboardBannerId:
        previewOverride.leaderboard_banner || myLeaderboard?.equippedLeaderboardBannerId || '',
      equippedNameEffectId:
        previewOverride.name_effect || myLeaderboard?.equippedNameEffectId || '',
      equippedDrawerThemeId:
        previewOverride.drawer_theme || myLeaderboard?.equippedDrawerThemeId || '',
    };
  }, [myLeaderboard, currentUser, previewOverride]);

  useEffect(() => {
    const onKeyDown = (e) => {
      if (e.key !== 'Escape') return;
      if (detailDrawerTarget) {
        setDetailDrawerTarget(null);
      } else if (inspectedPackage) {
        setInspectedPackage(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [detailDrawerTarget, inspectedPackage]);

  const openDetailedDrawerPreview = (memberObj, badgeLabel = 'MODE PRATINJAU') => {
    if (!memberObj) return;
    setDetailDrawerTarget({ member: memberObj, badgeLabel });
  };

  const hasPreviewChanges = Object.values(previewOverride).some(Boolean);

  const promoBannerText = useMemo(() => {
    const overrideCount = Object.keys(activeDiscounts.overrides || {}).length;
    if (activeDiscounts.mode === 'all_global' && activeDiscounts.globalAllPct > 0) {
      return `PROMO GLOBAL AKTIF: Diskon ${activeDiscounts.globalAllPct}% untuk semua Item, Kosmetik & Package!`;
    }
    if (activeDiscounts.mode === 'category_global') {
      const parts = [];
      if (activeDiscounts.globalItemPct > 0) parts.push(`Item -${activeDiscounts.globalItemPct}%`);
      if (activeDiscounts.globalCosmeticPct > 0) parts.push(`Kosmetik -${activeDiscounts.globalCosmeticPct}%`);
      if (activeDiscounts.globalPackagePct > 0) parts.push(`Package -${activeDiscounts.globalPackagePct}%`);
      if (parts.length > 0) return `PROMO KATEGORI AKTIF: ${parts.join(' · ')}`;
    }
    if (overrideCount > 0) {
      return `PROMO SPESIAL AKTIF pada ${overrideCount} entitas pilihan Treasury!`;
    }
    return '';
  }, [activeDiscounts]);

  const toggleTryOn = (cosmetic) => {
    setPreviewOverride((prev) => ({
      ...prev,
      [cosmetic.cosmeticKind]: prev[cosmetic.cosmeticKind] === cosmetic.id ? '' : cosmetic.id,
    }));
  };

  const tryOnPackage = (targetPkg) => {
    const nextPatch = {
      frame: '',
      profile_banner: '',
      leaderboard_banner: '',
      name_effect: '',
      drawer_theme: '',
    };
    targetPkg.itemIds.forEach((id) => {
      const found = ALL_COSMETIC_ITEMS.find((c) => c.id === id);
      if (found) nextPatch[found.cosmeticKind] = found.id;
    });
    setPreviewOverride(nextPatch);
    setShopTab((prev) => (prev === 'all' || prev === 'cosmetics' ? prev : 'cosmetics'));
    window.requestAnimationFrame(() => {
      document.getElementById('cosmetics-studio-section')?.scrollIntoView({
        behavior: 'smooth',
        block: 'start',
      });
    });
  };

  const inspectedPkgEval = inspectedPackage
    ? evaluatePackagePurchasePricing(inspectedPackage, myLeaderboard, activeDiscounts)
    : null;
  const inspectedPkgCantAfford = inspectedPkgEval
    ? !inspectedPkgEval.allOwned && (myCoins || 0) < inspectedPkgEval.finalCost
    : false;
  const inspectedPkgPreviewMember = inspectedPkgEval
    ? {
        ...(myLeaderboard ||
          currentUser || {
            displayName: 'Member Amphoreus',
            username: 'member',
            tier: 'Mortal',
            xp: 2400,
            level: 3,
          }),
        equippedFrameId:
          inspectedPkgEval.members.find((m) => m.cosmeticKind === 'frame')?.id || '',
        equippedProfileBannerId:
          inspectedPkgEval.members.find((m) => m.cosmeticKind === 'profile_banner')?.id || '',
        equippedLeaderboardBannerId:
          inspectedPkgEval.members.find((m) => m.cosmeticKind === 'leaderboard_banner')?.id || '',
        equippedNameEffectId:
          inspectedPkgEval.members.find((m) => m.cosmeticKind === 'name_effect')?.id || '',
        equippedDrawerThemeId:
          inspectedPkgEval.members.find((m) => m.cosmeticKind === 'drawer_theme')?.id || '',
      }
    : null;

  const showItemsSection = shopTab === 'all' || shopTab === 'items';
  const showPackagesSection = shopTab === 'all' || shopTab === 'package';
  const showCosmeticsSection = shopTab === 'all' || shopTab === 'cosmetics';
  const showTitlesSection = shopTab === 'all' || shopTab === 'titles';

  const equippedInActiveCosmeticGroup =
    myLeaderboard?.[activeCosmeticMeta.group.equippedField] || '';

  return (
    <div className="page-transition">
      {/* Masthead */}
      <section className="masthead-band">
        <div className="wrap masthead-split">
          <div>
            <h1 className="page-title">Treasury Shop</h1>
          </div>
          <div>
            <p style={{ color: 'var(--ink-secondary)', lineHeight: 1.65 }}>
              Tukarkan <strong>Amphoreus Coins</strong> dalam daftar terpisah antara <strong>Item Utilitas</strong>,{' '}
              <strong>Kosmetik Package</strong> bertema <em>Api, Galaksi,</em> dan <em>Soul</em> yang lebih hemat daripada beli satuan,
              dan <strong>Kosmetik Satuan</strong> (<em>Beranimasi, Interaktif, hingga Non-Animasi terpisah</em>).
            </p>
            {promoBannerText && (
              <div
                className="mono"
                style={{
                  marginTop: '12px',
                  fontSize: '0.78rem',
                  fontWeight: 700,
                  color: 'var(--accent-laurel)',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '7px',
                }}
              >
                <Tag size={13} />
                <span>{promoBannerText}</span>
              </div>
            )}
            {!currentUser && (
              <div style={{ marginTop: '14px' }}>
                <button type="button" className="action-primary" onClick={() => setAuthModalOpen(true)}>
                  <Store size={14} />
                  <span>Login Discord untuk Berbelanja</span>
                </button>
              </div>
            )}
            <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap', marginTop: '14px' }}>
              <button type="button" className="action-outline" onClick={() => navigate('guild')}>
                <Compass size={14} />
                <span>Adventurer Guild</span>
              </button>
              {currentUser && (
                <button
                  type="button"
                  className="action-subtle"
                  onClick={() => openProfilePage(currentUser.discordId, 'overview')}
                >
                  <User size={14} />
                  <span>Profil &amp; Kosmetik</span>
                </button>
              )}
            </div>
          </div>
        </div>
      </section>

      {/* Band 1: Treasury Standing Summary & Tab Switcher */}
      <section className="band-warm">
        <div className="wrap">
          <div className="stats-kpi-grid" style={{ marginBottom: '26px' }}>
            <div className="stats-kpi-cell">
              <span className="field-label">Saldo Treasury Anda</span>
              <div className="stats-kpi-value" style={{ color: 'var(--accent-bronze)' }}>
                <AnimatedNumber value={myCoins} />
              </div>
              <div className="mono" style={{ fontSize: '0.74rem', color: 'var(--ink-muted)', marginTop: '6px' }}>
                Coins siap dibelanjakan · Tersinkron otomatis
              </div>
            </div>

            <div className="stats-kpi-cell">
              <span className="field-label">Discord XP Blessing</span>
              <div
                className="stats-kpi-value"
                style={{
                  fontSize: xpBoostStatus.active ? '1.85rem' : undefined,
                  color: xpBoostStatus.active ? 'var(--accent-laurel)' : 'var(--ink-primary)',
                }}
              >
                {xpBoostStatus.active ? `AKTIF +${xpBoostStatus.pct}%` : 'Standby'}
              </div>
              <div className="mono" style={{ fontSize: '0.74rem', color: 'var(--ink-muted)', marginTop: '6px' }}>
                {xpBoostStatus.active
                  ? `Sisa waktu: ${xpBoostStatus.label}`
                  : 'Tersedia +10% hingga +35% Discord XP'}
              </div>
            </div>

            <div className="stats-kpi-cell">
              <span className="field-label">Koleksi Kosmetik</span>
              <div className="stats-kpi-value" style={{ color: 'var(--accent-cobalt)' }}>
                {totalOwnedCosmetics} / {ALL_COSMETIC_ITEMS.length}
              </div>
              <div className="mono" style={{ fontSize: '0.74rem', color: 'var(--ink-muted)', marginTop: '6px' }}>
                {COSMETIC_PACKAGES.length} Package Tema · {ALL_COSMETIC_ITEMS.length} Kosmetik
              </div>
            </div>

            <div className="stats-kpi-cell">
              <span className="field-label">Title Marketplace</span>
              <div className="stats-kpi-value" style={{ color: 'var(--accent-terracotta)' }}>
                {ownedPaidTitlesCount} / {pricedTitles.length}
              </div>
              <div className="mono" style={{ fontSize: '0.74rem', color: 'var(--ink-muted)', marginTop: '6px' }}>
                Title berbayar Coins yang tersedia
              </div>
            </div>
          </div>

          <div className="section-bar" style={{ marginBottom: 0 }}>
            <div>
              <h2 className="section-title">Kategori Treasury</h2>
            </div>
            <div className="stats-pill-group">
              {SHOP_TABS.map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  className={`stats-pill-btn ${shopTab === tab.id ? 'active' : ''}`}
                  onClick={() => setShopTab(tab.id)}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* SECTION A: Separate Item List (5 items per page) */}
      {showItemsSection && (
        <section className="band-base" ref={itemsRef}>
          <div className="wrap">
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'flex-end',
                flexWrap: 'wrap',
                gap: '12px',
                marginBottom: '12px',
              }}
            >
              <div>
                <h2 className="section-title" style={{ fontSize: '1.78rem' }}>
                  {activeItemMeta.title}
                </h2>
                <p style={{ fontSize: '0.86rem', color: 'var(--ink-muted)', marginTop: '4px', maxWidth: '64ch' }}>
                  {activeItemMeta.description}
                </p>
              </div>
              <span className="mono" style={{ fontSize: '0.74rem', color: 'var(--ink-muted)', fontWeight: 600 }}>
                Item Page {itemPaging.safePage} / {itemPaging.totalPages}
              </span>
            </div>

            <div className="stream-list">
              {itemPaging.slice.map((item) => {
                const cooldown = evaluateItemCooldown(item, myLeaderboard, nowMs);
                const blockedNegativeOnly = Boolean(item.requiresNegativeRep) && (myRep || 0) >= 0;
                const priceInfo = resolveShopDiscountedPrice(item.cost, 'item', item.id, activeDiscounts);
                const cantAfford = (myCoins || 0) < priceInfo.finalCost;
                const isDisabled =
                  !currentUser || cantAfford || cooldown.onCooldown || blockedNegativeOnly;
                const sameBlessingActive =
                  item.kind === 'xp_boost' &&
                  xpBoostStatus.active &&
                  Math.round(((item.boostMult || 1) - 1) * 100) === xpBoostStatus.pct;

                return (
                  <div
                    key={item.id}
                    className="stream-row"
                    style={{
                      padding: '17px 0',
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      gap: '16px',
                      flexWrap: 'wrap',
                    }}
                  >
                    <div style={{ flex: '1 1 260px', minWidth: 0 }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
                        <strong style={{ fontSize: '1.08rem' }}>{formatShopItemHeading(item)}</strong>
                        {priceInfo.hasDiscount && (
                          <span className="mono" style={{ fontSize: '0.72rem', color: 'var(--accent-laurel)', fontWeight: 700 }}>
                            DISKON -{priceInfo.discountPct}%
                          </span>
                        )}
                        {sameBlessingActive && (
                          <span
                            className="mono"
                            style={{ fontSize: '0.72rem', color: 'var(--accent-laurel)', fontWeight: 700 }}
                          >
                            AKTIF · sisa {xpBoostStatus.label} (klik perpanjang)
                          </span>
                        )}
                        {cooldown.onCooldown && (
                          <span
                            className="mono"
                            style={{ fontSize: '0.72rem', color: 'var(--accent-bronze)', fontWeight: 600 }}
                          >
                            <Clock size={11} style={{ verticalAlign: '-1px', marginRight: '4px' }} />
                            Cooldown {cooldown.label}
                          </span>
                        )}
                        {blockedNegativeOnly && (
                          <span
                            className="mono"
                            style={{ fontSize: '0.72rem', color: 'var(--ink-muted)', fontWeight: 600 }}
                          >
                            <ShieldAlert size={11} style={{ verticalAlign: '-1px', marginRight: '4px' }} />
                            Khusus Reputasi &lt; 0
                          </span>
                        )}
                      </div>
                      <p style={{ fontSize: '0.86rem', color: 'var(--ink-secondary)', marginTop: '5px' }}>
                        {item.subtitle}
                      </p>
                    </div>

                    <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
                      {priceInfo.hasDiscount && (
                        <span className="mono" style={{ fontSize: '0.78rem', color: 'var(--ink-muted)', textDecoration: 'line-through' }}>
                          {priceInfo.baseCost.toLocaleString()} Coins
                        </span>
                      )}
                      <button
                        type="button"
                        className={isDisabled ? 'action-outline' : 'action-primary'}
                        disabled={isDisabled}
                        style={{ opacity: isDisabled ? 0.52 : 1 }}
                        onClick={() => purchaseCoinShopItem(item.id)}
                      >
                        <Coins size={14} />
                        <span>
                          {cooldown.onCooldown
                            ? `Tunggu ${cooldown.label}`
                            : blockedNegativeOnly
                              ? 'Rep Harus < 0'
                              : `Tukar ${priceInfo.finalCost.toLocaleString()} Coins`}
                        </span>
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>

            <PaginationBar
              page={itemPaging.safePage}
              totalItems={itemEntries.length}
              pageSize={SHOP_ITEMS_PER_LIST}
              itemLabel="item"
              onPageChange={(next) => {
                setItemsPage(next);
                itemsRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
              }}
            />
          </div>
        </section>
      )}

      {/* SECTION B: Separate Cosmetic Packages Shop (Api, Galaksi, Soul) */}
      {showPackagesSection && (
        <section className={showItemsSection ? 'band-warm' : 'band-base'} ref={packagesRef}>
          <div className="wrap">
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'flex-end',
                flexWrap: 'wrap',
                gap: '12px',
                marginBottom: '12px',
              }}
            >
              <div>
                <h2 className="section-title" style={{ fontSize: '1.78rem' }}>
                  Paket Kosmetik Beranimasi
                </h2>
                <p style={{ fontSize: '0.86rem', color: 'var(--ink-muted)', marginTop: '4px', maxWidth: '66ch' }}>
                  Beli paket lengkap tema <strong>Api</strong>, <strong>Galaksi</strong>, atau <strong>Soul</strong>{' '}
                  (Border Profil + Banner Profil + Banner Leaderboard + Efek Nama) dengan harga bundel lebih hemat
                  dibandingkan membeli terpisah. Kosmetik <em>Non-Animasi</em> dijual terpisah di etalase satuan.
                </p>
              </div>
              <span className="mono" style={{ fontSize: '0.74rem', color: 'var(--ink-muted)', fontWeight: 600 }}>
                Package Page {packagePaging.safePage} / {packagePaging.totalPages}
              </span>
            </div>

            <div className="stream-list">
              {packagePaging.slice.map((pkg) => {
                const evalPkg = evaluatePackagePurchasePricing(pkg, myLeaderboard, activeDiscounts);
                const cantAfford = !evalPkg.allOwned && (myCoins || 0) < evalPkg.finalCost;

                return (
                  <div
                    key={pkg.id}
                    role="button"
                    tabIndex={0}
                    className="stream-row interactive"
                    onClick={() => setInspectedPackage(pkg)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        setInspectedPackage(pkg);
                      }
                    }}
                    title="Klik untuk melihat seluruh isi kosmetik dan pratinjau visual Package ini"
                    style={{
                      padding: '20px 8px',
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      gap: '18px',
                      flexWrap: 'wrap',
                    }}
                  >
                    <div style={{ flex: '1 1 320px', minWidth: 0 }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
                        <strong style={{ fontSize: '1.14rem' }}>{pkg.name}</strong>
                        <span className="mono" style={{ fontSize: '0.72rem', color: 'var(--accent-bronze)', fontWeight: 700 }}>
                          Hemat {evalPkg.bundleSavingsPct}% vs Terpisah
                        </span>
                        {evalPkg.hasDiscount && !evalPkg.allOwned && (
                          <span className="mono" style={{ fontSize: '0.72rem', color: 'var(--accent-laurel)', fontWeight: 700 }}>
                            DISKON ADMIN -{evalPkg.discountPct}%
                          </span>
                        )}
                      </div>
                      <div
                        style={{
                          fontSize: '0.8rem',
                          fontWeight: 600,
                          color: `color-mix(in srgb, ${pkg.accent} 78%, var(--ink-secondary))`,
                          marginTop: '4px',
                        }}
                      >
                        Package - {pkg.itemIds.length} Item · Klik baris untuk lihat isi &amp; pratinjau
                      </div>
                      <p style={{ fontSize: '0.86rem', color: 'var(--ink-secondary)', marginTop: '6px' }}>
                        {pkg.subtitle}
                      </p>
                    </div>

                    <div
                      style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}
                      onClick={(e) => e.stopPropagation()}
                    >
                      <button
                        type="button"
                        className="action-outline"
                        style={{ padding: '8px 12px', fontSize: '0.78rem' }}
                        onClick={() => setInspectedPackage(pkg)}
                      >
                        <Eye size={13} />
                        <span>Lihat Isi &amp; Pratinjau</span>
                      </button>

                      {evalPkg.allOwned ? (
                        <button
                          type="button"
                          className="action-primary"
                          onClick={() => equipCosmeticPackage(pkg.id)}
                        >
                          <Sparkles size={14} />
                          <span>Pasang Set Lengkap</span>
                        </button>
                      ) : (
                        <>
                          <div style={{ textAlign: 'right' }}>
                            <div className="mono" style={{ fontSize: '0.74rem', color: 'var(--ink-muted)', textDecoration: 'line-through' }}>
                              {(evalPkg.partialOwned
                                ? evalPkg.missingSeparateSum
                                : evalPkg.separateTotal
                              ).toLocaleString()}{' '}
                              Coins (Terpisah)
                            </div>
                            {evalPkg.hasDiscount && (
                              <div className="mono" style={{ fontSize: '0.72rem', color: 'var(--ink-muted)', textDecoration: 'line-through' }}>
                                {evalPkg.proratedBaseCost.toLocaleString()} Coins (Bundel Normal)
                              </div>
                            )}
                          </div>
                          <button
                            type="button"
                            className={cantAfford ? 'action-outline' : 'action-primary'}
                            disabled={!currentUser || cantAfford}
                            style={{ opacity: !currentUser || cantAfford ? 0.52 : 1 }}
                            onClick={() => purchaseCoinShopItem(pkg.id)}
                          >
                            <Package size={14} />
                            <span>
                              {evalPkg.partialOwned
                                ? `Lengkapi ${evalPkg.finalCost.toLocaleString()} Coins`
                                : `Beli Paket ${evalPkg.finalCost.toLocaleString()} Coins`}
                            </span>
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>

            <PaginationBar
              page={packagePaging.safePage}
              totalItems={COSMETIC_PACKAGES.length}
              pageSize={SHOP_ITEMS_PER_LIST}
              itemLabel="package"
              onPageChange={(next) => {
                setPackagesPage(next);
                packagesRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
              }}
            />
          </div>
        </section>
      )}

      {/* SECTION C: Separate Cosmetics Studio + Individual Cosmetic Page List (5 items per page) */}
      {showCosmeticsSection && (
        <section
          id="cosmetics-studio-section"
          className={
            showItemsSection && showPackagesSection
              ? 'band-base'
              : showItemsSection || showPackagesSection
                ? 'band-warm'
                : 'band-base'
          }
          ref={cosmeticsRef}
        >
          <div className="wrap">
            {/* Live Interactive Preview Studio */}
            <div style={{ marginBottom: '34px' }}>
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'flex-end',
                  flexWrap: 'wrap',
                  gap: '12px',
                  marginBottom: '18px',
                }}
              >
                <div>
                  <h2 className="section-title" style={{ fontSize: '1.82rem' }}>
                    Studio Pratinjau Kosmetik
                  </h2>
                  <p style={{ fontSize: '0.86rem', color: 'var(--ink-secondary)', marginTop: '4px' }}>
                    Gerakkan kursor di atas kartu profil untuk menguji cahaya interaktif banner, atau klik tombol{' '}
                    <strong>Pratinjau</strong> di list kosmetik satuan maupun tombol <strong>Coba Set</strong> pada Package.
                  </p>
                </div>
                {hasPreviewChanges && (
                  <button
                    type="button"
                    className="action-outline"
                    onClick={() =>
                      setPreviewOverride({
                        frame: '',
                        profile_banner: '',
                        leaderboard_banner: '',
                        name_effect: '',
                        drawer_theme: '',
                      })
                    }
                  >
                    <RotateCcw size={13} />
                    <span>Reset ke Terpasang</span>
                  </button>
                )}
              </div>

              <div className="cosmetic-stage-grid">
                <div
                  className={`cosmetic-stage-card ${getProfileBannerClass(previewMember)}`}
                  onMouseMove={handleInteractiveBannerPointerMove}
                >
                  <BannerEffectLayer member={previewMember} surface="profile" />
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px' }}>
                    <span className="mono" style={{ fontSize: '0.7rem', color: 'var(--ink-muted)', fontWeight: 600 }}>
                      PRATINJAU HERO PROFIL &amp; DROPDOWN
                    </span>
                    {previewOverride.profile_banner || previewOverride.frame || previewOverride.name_effect ? (
                      <span className="mono" style={{ fontSize: '0.68rem', color: 'var(--accent-bronze)', fontWeight: 700 }}>
                        MODE PRATINJAU
                      </span>
                    ) : null}
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '16px', flexWrap: 'wrap' }}>
                    <CosmeticAvatar
                      member={previewMember}
                      alt={previewMember.displayName}
                      size={64}
                      borderWidth="2px"
                    />
                    <div style={{ minWidth: 0, flex: 1 }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                        <TierBadge tier={previewMember.tier || 'Mortal'} showRank />
                        {myTitle && <TitleChip title={myTitle} compact />}
                      </div>
                      <h3
                        className={getNameEffectClass(previewMember)}
                        style={{ fontSize: '1.7rem', lineHeight: 1.15, marginTop: '4px' }}
                      >
                        {previewMember.displayName}
                      </h3>
                      <div className="mono" style={{ fontSize: '0.74rem', color: 'var(--ink-muted)', marginTop: '4px' }}>
                        @{previewMember.username} · LV {previewMember.level || 1}
                      </div>
                    </div>
                  </div>
                </div>

                <div className="cosmetic-stage-card" style={{ display: 'flex', flexDirection: 'column', justifyContent: 'space-between' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px' }}>
                    <span className="mono" style={{ fontSize: '0.7rem', color: 'var(--ink-muted)', fontWeight: 600 }}>
                      PRATINJAU BARIS LEADERBOARD
                    </span>
                    {previewOverride.leaderboard_banner && (
                      <span className="mono" style={{ fontSize: '0.68rem', color: 'var(--accent-bronze)', fontWeight: 700 }}>
                        MODE PRATINJAU
                      </span>
                    )}
                  </div>

                  <div className={`cosmetic-lb-preview ${getLeaderboardBannerClass(previewMember)}`}>
                    <BannerEffectLayer member={previewMember} surface="leaderboard" compact />
                    <div style={{ display: 'flex', alignItems: 'center', gap: '12px', minWidth: 0, flex: 1 }}>
                      <span className="mono" style={{ fontSize: '1.25rem', fontWeight: 700, color: 'var(--accent-terracotta)' }}>
                        #01
                      </span>
                      <CosmeticAvatar
                        member={previewMember}
                        alt={previewMember.displayName}
                        size={42}
                      />
                      <div style={{ minWidth: 0 }}>
                        <strong
                          className={getNameEffectClass(previewMember)}
                          style={{ display: 'block', fontSize: '1.02rem' }}
                        >
                          {previewMember.displayName}
                        </strong>
                        <span className="mono" style={{ fontSize: '0.72rem', color: 'var(--ink-muted)' }}>
                          @{previewMember.username} · LV {previewMember.level || 1}
                        </span>
                      </div>
                    </div>
                    <div className="mono" style={{ fontSize: '0.8rem', fontWeight: 700, color: 'var(--accent-cobalt)' }}>
                      {(previewMember.xp || 2400).toLocaleString()} XP
                    </div>
                  </div>
                </div>

                <div
                  className={`cosmetic-stage-card cosmetic-drawer-preview cosmetic-drawer-clickable ${getDrawerThemeClass(previewMember)}`}
                  role="button"
                  tabIndex={0}
                  aria-label="Klik untuk membuka pratinjau Drawer Profil lebih detail"
                  onMouseMove={handleInteractiveBannerPointerMove}
                  onClick={() =>
                    openDetailedDrawerPreview(
                      previewMember,
                      previewOverride.drawer_theme ? 'PRATINJAU STUDIO' : 'DRAWER STUDIO'
                    )
                  }
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      openDetailedDrawerPreview(
                        previewMember,
                        previewOverride.drawer_theme ? 'PRATINJAU STUDIO' : 'DRAWER STUDIO'
                      );
                    }
                  }}
                  style={{ display: 'flex', flexDirection: 'column', justifyContent: 'space-between', padding: '20px 22px' }}
                >
                  <BannerEffectLayer member={previewMember} surface="drawer" compact />
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '10px', gap: '8px', flexWrap: 'wrap' }}>
                    <span className="mono" style={{ fontSize: '0.7rem', color: 'var(--ink-muted)', fontWeight: 600 }}>
                      PRATINJAU DRAWER PROFIL
                    </span>
                    <span className="mono" style={{ fontSize: '0.68rem', color: 'var(--accent-bronze)', fontWeight: 700 }}>
                      {previewOverride.drawer_theme ? 'MODE PRATINJAU · ' : ''}Klik Detail &rarr;
                    </span>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                    <CosmeticAvatar
                      member={previewMember}
                      alt={previewMember.displayName}
                      size={44}
                    />
                    <div style={{ minWidth: 0, flex: 1 }}>
                      <strong className={getNameEffectClass(previewMember)} style={{ display: 'block', fontSize: '1.08rem', lineHeight: 1.15 }}>
                        {previewMember.displayName}
                      </strong>
                      <span className="mono" style={{ fontSize: '0.72rem', color: 'var(--ink-muted)' }}>
                        @{previewMember.username} · {previewMember.xp?.toLocaleString() || '2,400'} XP
                      </span>
                    </div>
                  </div>
                  <div style={{ marginTop: '12px', borderTop: '1px solid var(--rule-hairline)', paddingTop: '8px', display: 'flex', justifyContent: 'space-between', fontSize: '0.76rem' }}>
                    <span style={{ color: 'var(--ink-muted)' }}>Amphoreus Coins</span>
                    <strong className="mono">{(previewMember.coins ?? 250).toLocaleString()} Coins</strong>
                  </div>
                </div>
              </div>
            </div>

            {/* Individual Cosmetics Page List (Strictly 5 items per page) */}
            <div style={{ paddingTop: '28px', borderTop: '1px solid var(--rule-hairline)' }}>
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'flex-end',
                  flexWrap: 'wrap',
                  gap: '12px',
                  marginBottom: '12px',
                }}
              >
                <div>
                  <h3 style={{ fontSize: '1.62rem' }}>{activeCosmeticMeta.title}</h3>
                  <p style={{ fontSize: '0.86rem', color: 'var(--ink-muted)', marginTop: '4px', maxWidth: '64ch' }}>
                    {activeCosmeticMeta.description}
                  </p>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '12px', flexWrap: 'wrap' }}>
                  {activeCosmeticMeta.showClearEquipped && equippedInActiveCosmeticGroup && (
                    <button
                      type="button"
                      className="action-subtle mono"
                      style={{ fontSize: '0.74rem' }}
                      onClick={() => equipCosmetic(activeCosmeticMeta.group.kind, '')}
                    >
                      Lepas Kosmetik Aktif
                    </button>
                  )}
                  <span className="mono" style={{ fontSize: '0.74rem', color: 'var(--ink-muted)', fontWeight: 600 }}>
                    Kosmetik Page {cosmeticPaging.safePage} / {cosmeticPaging.totalPages}
                  </span>
                </div>
              </div>

              {/* Compact inline theme filter inside Cosmetics section */}
              <div className="stats-pill-group is-subtle" style={{ flexWrap: 'wrap', borderRadius: '14px', marginBottom: '12px' }}>
                {COSMETIC_THEME_FILTERS.map((tf) => (
                  <button
                    key={tf.id}
                    type="button"
                    className={`stats-pill-btn ${cosmeticThemeFilter === tf.id ? 'active' : ''}`}
                    style={{ fontSize: '0.74rem', padding: '5px 12px' }}
                    onClick={() => {
                      setCosmeticThemeFilter(tf.id);
                      setCosmeticsPage(1);
                    }}
                  >
                    {tf.label}
                  </button>
                ))}
              </div>

              <div className="stream-list">
                {cosmeticPaging.slice.map((cos) => {
                  const grp = cos.group;
                  const ownedList = Array.isArray(myLeaderboard?.[grp.unlockedField])
                    ? myLeaderboard[grp.unlockedField]
                    : [];
                  const equippedId = myLeaderboard?.[grp.equippedField] || '';
                  const isOwned = ownedList.includes(cos.id);
                  const isEquipped = equippedId === cos.id;
                  const isTryOnActive = previewOverride[cos.cosmeticKind] === cos.id;
                  const priceInfo = resolveShopDiscountedPrice(
                    cos.cost,
                    'cosmetic',
                    cos.id,
                    activeDiscounts
                  );
                  const cantAfford = !isOwned && (myCoins || 0) < priceInfo.finalCost;

                  return (
                    <div
                      key={cos.id}
                      className="stream-row"
                      style={{
                        padding: '17px 0',
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        gap: '16px',
                        flexWrap: 'wrap',
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', gap: '16px', flex: '1 1 260px', minWidth: 0 }}>
                        {grp.kind === 'frame' && (
                          <CosmeticAvatar
                            frameId={cos.id}
                            src={currentUser?.avatar || ''}
                            alt={cos.name}
                            size={48}
                          />
                        )}

                        {grp.kind === 'profile_banner' && (
                          <span
                            className={`has-profile-banner ${cos.cssClass}`}
                            onMouseMove={cos.interactive ? handleInteractiveBannerPointerMove : undefined}
                            aria-hidden="true"
                            style={{
                              position: 'relative',
                              width: '82px',
                              height: '44px',
                              borderRadius: '8px',
                              border: '1px solid var(--rule-hairline)',
                              flexShrink: 0,
                              overflow: 'hidden',
                            }}
                          >
                            <BannerEffectLayer bannerId={cos.id} surface="profile" compact />
                          </span>
                        )}

                        {grp.kind === 'leaderboard_banner' && (
                          <span
                            className={`cosmetic-lb-preview has-lb-banner ${cos.cssClass}`}
                            aria-hidden="true"
                            style={{
                              position: 'relative',
                              width: '82px',
                              height: '40px',
                              borderRadius: '8px',
                              padding: 0,
                              border: '1px solid var(--rule-hairline)',
                              flexShrink: 0,
                              overflow: 'hidden',
                            }}
                          >
                            <BannerEffectLayer bannerId={cos.id} surface="leaderboard" compact />
                          </span>
                        )}

                        {grp.kind === 'name_effect' && (
                          <span
                            className={`has-name-fx ${cos.cssClass}`}
                            style={{
                              fontFamily: 'var(--font-display)',
                              fontSize: '1.45rem',
                              fontWeight: 700,
                              minWidth: '58px',
                              textAlign: 'center',
                              flexShrink: 0,
                            }}
                          >
                            Abc
                          </span>
                        )}

                        {grp.kind === 'drawer_theme' && (
                          <button
                            type="button"
                            className={`cosmetic-drawer-preview cosmetic-drawer-clickable ${cos.cssClass}`}
                            onMouseMove={cos.interactive ? handleInteractiveBannerPointerMove : undefined}
                            onClick={() =>
                              openDetailedDrawerPreview(
                                { ...previewMember, equippedDrawerThemeId: cos.id },
                                cos.name
                              )
                            }
                            aria-label={`Buka pratinjau penuh ${cos.name}`}
                            title={`Klik untuk membuka pratinjau lengkap ${cos.name}`}
                            style={{
                              width: '82px',
                              height: '46px',
                              borderRadius: '8px',
                              padding: 0,
                              display: 'block',
                              flexShrink: 0,
                            }}
                          >
                            <BannerEffectLayer bannerId={cos.id} surface="drawer" compact />
                          </button>
                        )}

                        <div style={{ minWidth: 0 }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                            <strong style={{ fontSize: '1.08rem' }}>{cos.name}</strong>
                            {priceInfo.hasDiscount && !isOwned && (
                              <span
                                className="mono"
                                style={{ fontSize: '0.7rem', color: 'var(--accent-laurel)', fontWeight: 700 }}
                              >
                                DISKON -{priceInfo.discountPct}%
                              </span>
                            )}
                            {isEquipped && (
                              <span
                                className="mono"
                                style={{ fontSize: '0.7rem', color: 'var(--accent-laurel)', fontWeight: 700 }}
                              >
                                TERPASANG
                              </span>
                            )}
                          </div>
                          <div
                            style={{
                              fontSize: '0.78rem',
                              fontWeight: 600,
                              color: `color-mix(in srgb, ${cos.accent} 76%, var(--ink-secondary))`,
                              marginTop: '3px',
                            }}
                          >
                            {formatCosmeticTagLine(cos)}
                          </div>
                          <p style={{ fontSize: '0.86rem', color: 'var(--ink-secondary)', marginTop: '4px' }}>
                            {cos.subtitle}
                          </p>
                        </div>
                      </div>

                      <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                        <button
                          type="button"
                          className={isTryOnActive ? 'action-primary' : 'action-outline'}
                          style={{ padding: '8px 12px', fontSize: '0.78rem' }}
                          onClick={() => toggleTryOn(cos)}
                          title="Coba tampilan kosmetik ini secara langsung di Studio Pratinjau"
                        >
                          <Eye size={13} />
                          <span>{isTryOnActive ? 'Dicoba' : 'Pratinjau'}</span>
                        </button>

                        {isOwned ? (
                          <button
                            type="button"
                            className={isEquipped ? 'action-outline' : 'action-primary'}
                            onClick={() => equipCosmetic(grp.kind, isEquipped ? '' : cos.id)}
                          >
                            <Sparkles size={14} />
                            <span>{isEquipped ? 'Lepas' : 'Pasang'}</span>
                          </button>
                        ) : (
                          <>
                            {priceInfo.hasDiscount && (
                              <span
                                className="mono"
                                style={{
                                  fontSize: '0.76rem',
                                  color: 'var(--ink-muted)',
                                  textDecoration: 'line-through',
                                }}
                              >
                                {priceInfo.baseCost.toLocaleString()}
                              </span>
                            )}
                            <button
                              type="button"
                              className={cantAfford ? 'action-outline' : 'action-primary'}
                              disabled={!currentUser || cantAfford}
                              style={{ opacity: !currentUser || cantAfford ? 0.52 : 1 }}
                              onClick={() => purchaseCoinShopItem(cos.id)}
                            >
                              <Coins size={14} />
                              <span>Beli {priceInfo.finalCost.toLocaleString()} Coins</span>
                            </button>
                          </>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>

              <PaginationBar
                page={cosmeticPaging.safePage}
                totalItems={cosmeticEntries.length}
                pageSize={SHOP_ITEMS_PER_LIST}
                itemLabel="kosmetik"
                onPageChange={(next) => {
                  setCosmeticsPage(next);
                  cosmeticsRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                }}
              />
            </div>
          </div>
        </section>
      )}

      {/* SECTION D: Separate Title Marketplace (5 titles per page) */}
      {showTitlesSection && (
        <section
          className={
            shopTab === 'titles'
              ? 'band-base'
              : showItemsSection && showPackagesSection && showCosmeticsSection
                ? 'band-warm'
                : 'band-base'
          }
          ref={titlesRef}
        >
          <div className="wrap">
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'flex-end',
                flexWrap: 'wrap',
                gap: '12px',
                marginBottom: '12px',
              }}
            >
              <div>
                <h2 className="section-title" style={{ fontSize: '1.72rem' }}>
                  Title Marketplace
                </h2>
                <p style={{ fontSize: '0.86rem', color: 'var(--ink-muted)', marginTop: '4px' }}>
                  Title resmi berbayar Coins yang dapat dipasang di Profile, Dropdown, dan Leaderboard.
                </p>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '12px', flexWrap: 'wrap' }}>
                {currentUser && (
                  <button
                    type="button"
                    className="action-subtle mono"
                    style={{ fontSize: '0.74rem' }}
                    onClick={() => openProfilePage(currentUser.discordId, 'overview')}
                  >
                    Kelola &amp; Pasang Title di Profil &rarr;
                  </button>
                )}
                {pricedTitles.length > 0 && (
                  <span className="mono" style={{ fontSize: '0.74rem', color: 'var(--ink-muted)', fontWeight: 600 }}>
                    Title Page {titlePaging.safePage} / {titlePaging.totalPages}
                  </span>
                )}
              </div>
            </div>

            {pricedTitles.length === 0 ? (
              <p style={{ color: 'var(--ink-muted)', padding: '16px 0', fontSize: '0.9rem' }}>
                Belum ada Title berbayar Coins. Dewan GOD dapat membuat Title dengan harga Coins melalui Admin Dashboard &rarr; Title Atelier.
              </p>
            ) : (
              <>
                <div className="stream-list">
                  {titlePaging.slice.map((t) => {
                    const price = Math.max(0, Number(t.coinPrice) || 0);
                    const isOwned = ownedTitles.includes(t.id);
                    const isEquipped = myLeaderboard?.equippedTitleId === t.id;
                    const cantAfford = !isOwned && (myCoins || 0) < price;
                    const repBlocked =
                      typeof t.minReputation === 'number' && (myRep || 0) < t.minReputation;

                    return (
                      <div
                        key={t.id}
                        className="stream-row"
                        style={{
                          padding: '17px 0',
                          display: 'flex',
                          justifyContent: 'space-between',
                          alignItems: 'center',
                          gap: '16px',
                          flexWrap: 'wrap',
                        }}
                      >
                        <div style={{ flex: '1 1 260px', minWidth: 0 }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
                            <TitleChip title={t} />
                            <span className="mono" style={{ fontSize: '0.72rem', color: 'var(--ink-muted)' }}>
                              {t.rarity}
                              {typeof t.minReputation === 'number' && t.minReputation > 0
                                ? ` · Min +${t.minReputation} Rep`
                                : ''}
                            </span>
                          </div>
                          <p style={{ fontSize: '0.86rem', color: 'var(--ink-secondary)', marginTop: '5px' }}>
                            {t.description}
                          </p>
                        </div>
                        {isOwned ? (
                          <span
                            className="mono"
                            style={{ fontSize: '0.78rem', fontWeight: 700, color: 'var(--accent-laurel)' }}
                          >
                            {isEquipped ? 'TERPASANG' : 'SUDAH DIMILIKI'}
                          </span>
                        ) : (
                          <button
                            type="button"
                            className={cantAfford || repBlocked ? 'action-outline' : 'action-primary'}
                            disabled={!currentUser || cantAfford || repBlocked}
                            style={{ opacity: !currentUser || cantAfford || repBlocked ? 0.52 : 1 }}
                            onClick={() => purchaseTitleWithCoins(t.id)}
                          >
                            <Coins size={14} />
                            <span>
                              {repBlocked
                                ? `Butuh +${t.minReputation} Rep`
                                : `Beli ${price.toLocaleString()} Coins`}
                            </span>
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>

                <PaginationBar
                  page={titlePaging.safePage}
                  totalItems={pricedTitles.length}
                  pageSize={SHOP_ITEMS_PER_LIST}
                  itemLabel="title"
                  onPageChange={(next) => {
                    setTitlesPage(next);
                    titlesRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                  }}
                />
              </>
            )}
          </div>
        </section>
      )}

      {/* Interactive Package Detail & Preview Modal */}
      {inspectedPackage && inspectedPkgEval && inspectedPkgPreviewMember && (
        <ModalPortal>
          <div
            className="scrim-center"
            role="dialog"
            aria-modal="true"
            aria-label={`Detail dan pratinjau ${inspectedPackage.name}`}
            onClick={() => setInspectedPackage(null)}
          >
            <div
              className="center-sheet"
              style={{ width: 'min(840px, 100%)', padding: '28px 28px 24px' }}
              onClick={(e) => e.stopPropagation()}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '14px' }}>
                <div>
                  <h2 style={{ fontSize: '1.95rem', lineHeight: 1.08 }}>
                    {inspectedPackage.name}
                  </h2>
                  <div
                    className="mono"
                    style={{
                      fontSize: '0.76rem',
                      fontWeight: 700,
                      color: inspectedPackage.accent,
                      marginTop: '5px',
                    }}
                  >
                    Package - {inspectedPackage.itemIds.length} Item · Hemat {inspectedPkgEval.bundleSavingsPct}% dibanding beli terpisah
                    {inspectedPkgEval.hasDiscount ? ` · Diskon Admin -${inspectedPkgEval.discountPct}%` : ''}
                  </div>
                  <p style={{ fontSize: '0.88rem', color: 'var(--ink-secondary)', marginTop: '6px' }}>
                    {inspectedPackage.subtitle}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setInspectedPackage(null)}
                  aria-label="Tutup popup package"
                  style={{ padding: '4px', flexShrink: 0 }}
                >
                  <X size={20} color="var(--ink-secondary)" />
                </button>
              </div>

              {/* Full-Set Live Interactive Preview inside Modal */}
              <div className="cosmetic-stage-grid" style={{ marginTop: '20px', gap: '16px' }}>
                <div
                  className={`cosmetic-stage-card ${getProfileBannerClass(inspectedPkgPreviewMember)}`}
                  onMouseMove={handleInteractiveBannerPointerMove}
                  style={{ padding: '18px 20px' }}
                >
                  <BannerEffectLayer member={inspectedPkgPreviewMember} surface="profile" />
                  <span className="mono" style={{ fontSize: '0.68rem', color: 'var(--ink-muted)', display: 'block', marginBottom: '10px' }}>
                    PRATINJAU PROFIL (GERAKKAN KURSOR)
                  </span>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '14px' }}>
                    <CosmeticAvatar
                      member={inspectedPkgPreviewMember}
                      alt={inspectedPkgPreviewMember.displayName}
                      size={56}
                      borderWidth="2px"
                    />
                    <div style={{ minWidth: 0 }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
                        <TierBadge tier={inspectedPkgPreviewMember.tier || 'Mortal'} showRank />
                        {myTitle && <TitleChip title={myTitle} compact />}
                      </div>
                      <strong
                        className={getNameEffectClass(inspectedPkgPreviewMember)}
                        style={{ display: 'block', fontSize: '1.35rem', lineHeight: 1.15, marginTop: '4px' }}
                      >
                        {inspectedPkgPreviewMember.displayName}
                      </strong>
                      <span className="mono" style={{ fontSize: '0.72rem', color: 'var(--ink-muted)' }}>
                        @{inspectedPkgPreviewMember.username} · LV {inspectedPkgPreviewMember.level || 1}
                      </span>
                    </div>
                  </div>
                </div>

                <div className="cosmetic-stage-card" style={{ padding: '18px 20px', display: 'flex', flexDirection: 'column', justifyContent: 'center' }}>
                  <span className="mono" style={{ fontSize: '0.68rem', color: 'var(--ink-muted)', display: 'block', marginBottom: '10px' }}>
                    PRATINJAU BARIS LEADERBOARD
                  </span>
                  <div className={`cosmetic-lb-preview ${getLeaderboardBannerClass(inspectedPkgPreviewMember)}`}>
                    <BannerEffectLayer member={inspectedPkgPreviewMember} surface="leaderboard" compact />
                    <div style={{ display: 'flex', alignItems: 'center', gap: '10px', minWidth: 0, flex: 1 }}>
                      <span className="mono" style={{ fontSize: '1.15rem', fontWeight: 700, color: 'var(--accent-terracotta)' }}>
                        #01
                      </span>
                      <CosmeticAvatar
                        member={inspectedPkgPreviewMember}
                        alt={inspectedPkgPreviewMember.displayName}
                        size={38}
                      />
                      <div style={{ minWidth: 0 }}>
                        <strong
                          className={getNameEffectClass(inspectedPkgPreviewMember)}
                          style={{ display: 'block', fontSize: '0.96rem' }}
                        >
                          {inspectedPkgPreviewMember.displayName}
                        </strong>
                        <span className="mono" style={{ fontSize: '0.7rem', color: 'var(--ink-muted)' }}>
                          @{inspectedPkgPreviewMember.username}
                        </span>
                      </div>
                    </div>
                    <span className="mono" style={{ fontSize: '0.76rem', fontWeight: 700, color: 'var(--accent-cobalt)' }}>
                      {(inspectedPkgPreviewMember.xp || 2400).toLocaleString()} XP
                    </span>
                  </div>
                </div>

                <div
                  className={`cosmetic-stage-card cosmetic-drawer-preview cosmetic-drawer-clickable ${getDrawerThemeClass(inspectedPkgPreviewMember)}`}
                  role="button"
                  tabIndex={0}
                  aria-label="Klik untuk membuka pratinjau Drawer Profil package secara penuh"
                  onMouseMove={handleInteractiveBannerPointerMove}
                  onClick={() =>
                    openDetailedDrawerPreview(inspectedPkgPreviewMember, inspectedPackage.name)
                  }
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      openDetailedDrawerPreview(inspectedPkgPreviewMember, inspectedPackage.name);
                    }
                  }}
                  style={{ padding: '18px 20px', display: 'flex', flexDirection: 'column', justifyContent: 'space-between' }}
                >
                  <BannerEffectLayer member={inspectedPkgPreviewMember} surface="drawer" compact />
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px', marginBottom: '10px', flexWrap: 'wrap' }}>
                    <span className="mono" style={{ fontSize: '0.68rem', color: 'var(--ink-muted)' }}>
                      PRATINJAU DRAWER PROFIL
                    </span>
                    <span className="mono" style={{ fontSize: '0.68rem', color: 'var(--accent-bronze)', fontWeight: 700 }}>
                      Klik Detail &rarr;
                    </span>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                    <CosmeticAvatar
                      member={inspectedPkgPreviewMember}
                      alt={inspectedPkgPreviewMember.displayName}
                      size={40}
                    />
                    <div style={{ minWidth: 0 }}>
                      <strong className={getNameEffectClass(inspectedPkgPreviewMember)} style={{ display: 'block', fontSize: '1rem' }}>
                        {inspectedPkgPreviewMember.displayName}
                      </strong>
                      <span className="mono" style={{ fontSize: '0.7rem', color: 'var(--ink-muted)' }}>
                        Panel Detail Member · {(inspectedPkgPreviewMember.xp || 2400).toLocaleString()} XP
                      </span>
                    </div>
                  </div>
                </div>
              </div>

              {/* All Included Cosmetics List */}
              <div style={{ marginTop: '22px' }}>
                <strong style={{ fontSize: '0.92rem', color: 'var(--ink-primary)' }}>
                  Isi Kosmetik Package ({inspectedPkgEval.members.length} Item)
                </strong>
                <div className="stream-list" style={{ marginTop: '8px' }}>
                  {inspectedPkgEval.members.map((m) => {
                    const isOwnedPiece = inspectedPkgEval.ownedItems.some((o) => o.id === m.id);
                    const piecePrice = resolveShopDiscountedPrice(
                      m.cost,
                      'cosmetic',
                      m.id,
                      activeDiscounts
                    );
                    return (
                      <div
                        key={m.id}
                        className="stream-row"
                        style={{
                          padding: '13px 0',
                          display: 'flex',
                          justifyContent: 'space-between',
                          alignItems: 'center',
                          gap: '14px',
                          flexWrap: 'wrap',
                        }}
                      >
                        <div style={{ display: 'flex', alignItems: 'center', gap: '14px', flex: '1 1 260px', minWidth: 0 }}>
                          {m.cosmeticKind === 'frame' && (
                            <CosmeticAvatar
                              frameId={m.id}
                              src={currentUser?.avatar || ''}
                              alt={m.name}
                              size={42}
                            />
                          )}
                          {m.cosmeticKind === 'profile_banner' && (
                            <span
                              className={`has-profile-banner ${m.cssClass}`}
                              onMouseMove={m.interactive ? handleInteractiveBannerPointerMove : undefined}
                              aria-hidden="true"
                              style={{
                                position: 'relative',
                                width: '72px',
                                height: '38px',
                                borderRadius: '7px',
                                border: '1px solid var(--rule-hairline)',
                                flexShrink: 0,
                                overflow: 'hidden',
                              }}
                            >
                              <BannerEffectLayer bannerId={m.id} surface="profile" compact />
                            </span>
                          )}
                          {m.cosmeticKind === 'leaderboard_banner' && (
                            <span
                              className={`cosmetic-lb-preview has-lb-banner ${m.cssClass}`}
                              aria-hidden="true"
                              style={{
                                position: 'relative',
                                width: '72px',
                                height: '36px',
                                borderRadius: '7px',
                                padding: 0,
                                border: '1px solid var(--rule-hairline)',
                                flexShrink: 0,
                                overflow: 'hidden',
                              }}
                            >
                              <BannerEffectLayer bannerId={m.id} surface="leaderboard" compact />
                            </span>
                          )}
                          {m.cosmeticKind === 'name_effect' && (
                            <span
                              className={`has-name-fx ${m.cssClass}`}
                              style={{
                                fontFamily: 'var(--font-display)',
                                fontSize: '1.3rem',
                                fontWeight: 700,
                                minWidth: '54px',
                                textAlign: 'center',
                                flexShrink: 0,
                              }}
                            >
                              Abc
                            </span>
                          )}
                          {m.cosmeticKind === 'drawer_theme' && (
                            <button
                              type="button"
                              className={`cosmetic-drawer-preview cosmetic-drawer-clickable ${m.cssClass}`}
                              onMouseMove={m.interactive ? handleInteractiveBannerPointerMove : undefined}
                              onClick={() =>
                                openDetailedDrawerPreview(
                                  { ...inspectedPkgPreviewMember, equippedDrawerThemeId: m.id },
                                  m.name
                                )
                              }
                              aria-label={`Buka pratinjau penuh ${m.name}`}
                              title={`Klik untuk membuka pratinjau lengkap ${m.name}`}
                              style={{
                                width: '72px',
                                height: '38px',
                                borderRadius: '7px',
                                padding: 0,
                                display: 'block',
                                flexShrink: 0,
                              }}
                            >
                              <BannerEffectLayer bannerId={m.id} surface="drawer" compact />
                            </button>
                          )}

                          <div style={{ minWidth: 0 }}>
                            <strong style={{ fontSize: '1rem', display: 'block' }}>{m.name}</strong>
                            <div
                              style={{
                                fontSize: '0.76rem',
                                fontWeight: 600,
                                color: `color-mix(in srgb, ${m.accent} 76%, var(--ink-secondary))`,
                                marginTop: '2px',
                              }}
                            >
                              {formatCosmeticTagLine(m)}
                            </div>
                            <p style={{ fontSize: '0.8rem', color: 'var(--ink-secondary)', marginTop: '3px' }}>
                              {m.subtitle}
                            </p>
                          </div>
                        </div>

                        <div style={{ textAlign: 'right', flexShrink: 0 }}>
                          {isOwnedPiece ? (
                            <span className="mono" style={{ fontSize: '0.74rem', fontWeight: 700, color: 'var(--accent-laurel)' }}>
                              SUDAH DIMILIKI
                            </span>
                          ) : (
                            <span className="mono" style={{ fontSize: '0.76rem', color: 'var(--ink-muted)' }}>
                              Satuan: {piecePrice.finalCost.toLocaleString()} Coins
                            </span>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Modal Action Footer */}
              <div
                style={{
                  marginTop: '22px',
                  paddingTop: '16px',
                  borderTop: '1px solid var(--rule-hairline)',
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  gap: '12px',
                  flexWrap: 'wrap',
                }}
              >
                <div className="mono" style={{ fontSize: '0.76rem', color: 'var(--ink-secondary)' }}>
                  {inspectedPkgEval.allOwned ? (
                    <span style={{ color: 'var(--accent-laurel)', fontWeight: 700 }}>
                      Seluruh {inspectedPkgEval.members.length} kosmetik sudah Anda miliki.
                    </span>
                  ) : (
                    <>
                      Harga Terpisah:{' '}
                      <span style={{ textDecoration: 'line-through', color: 'var(--ink-muted)' }}>
                        {(inspectedPkgEval.partialOwned
                          ? inspectedPkgEval.missingSeparateSum
                          : inspectedPkgEval.separateTotal
                        ).toLocaleString()}{' '}
                        Coins
                      </span>{' '}
                      &rarr;{' '}
                      <strong style={{ color: 'var(--accent-bronze)' }}>
                        {inspectedPkgEval.finalCost.toLocaleString()} Coins
                      </strong>
                    </>
                  )}
                </div>

                <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
                  <button
                    type="button"
                    className="action-outline"
                    onClick={() => {
                      tryOnPackage(inspectedPackage);
                      setInspectedPackage(null);
                    }}
                  >
                    <Eye size={14} />
                    <span>Terapkan ke Studio</span>
                  </button>

                  {inspectedPkgEval.allOwned ? (
                    <button
                      type="button"
                      className="action-primary"
                      onClick={async () => {
                        const ok = await equipCosmeticPackage(inspectedPackage.id);
                        if (ok) setInspectedPackage(null);
                      }}
                    >
                      <Sparkles size={14} />
                      <span>Pasang Set Lengkap</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      className={inspectedPkgCantAfford ? 'action-outline' : 'action-primary'}
                      disabled={!currentUser || inspectedPkgCantAfford}
                      style={{ opacity: !currentUser || inspectedPkgCantAfford ? 0.52 : 1 }}
                      onClick={async () => {
                        const ok = await purchaseCoinShopItem(inspectedPackage.id);
                        if (ok) setInspectedPackage(null);
                      }}
                    >
                      <Package size={14} />
                      <span>
                        {inspectedPkgEval.partialOwned
                          ? `Lengkapi ${inspectedPkgEval.finalCost.toLocaleString()} Coins`
                          : `Beli Paket ${inspectedPkgEval.finalCost.toLocaleString()} Coins`}
                      </span>
                    </button>
                  )}
                </div>
              </div>
            </div>
          </div>
        </ModalPortal>
      )}
      {detailDrawerTarget && (
        <ModalPortal>
          <div
            className="scrim-backdrop is-preview-drawer"
            role="dialog"
            aria-modal="true"
            aria-label="Pratinjau Penuh Drawer Profil"
            onClick={() => setDetailDrawerTarget(null)}
          >
            <CitizenDrawerContent
              isPreview
              member={detailDrawerTarget.member}
              standing={
                detailDrawerTarget.member?.discordId
                  ? getMemberStanding(
                      detailDrawerTarget.member.discordId,
                      detailDrawerTarget.member.username
                    )
                  : { combinedRank: 1, levelRank: 1, chatRank: 1, voiceRank: 1 }
              }
              adventurer={
                detailDrawerTarget.member?.discordId
                  ? getMemberAdventurer(
                      detailDrawerTarget.member.discordId,
                      detailDrawerTarget.member.username
                    )
                  : null
              }
              titleObj={getTitleById(detailDrawerTarget.member?.equippedTitleId)}
              memberStatus={
                detailDrawerTarget.member?.discordId
                  ? getMemberStatus(detailDrawerTarget.member.discordId)
                  : null
              }
              previewBadgeLabel={detailDrawerTarget.badgeLabel}
              showBioPreview
              onClose={() => setDetailDrawerTarget(null)}
            />
          </div>
        </ModalPortal>
      )}
    </div>
  );
}
