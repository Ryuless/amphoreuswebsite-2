import { useState } from 'react';
import { Award, CheckCircle2, Edit3, Plus, Save, Scale, ShieldAlert, Swords, Trash2, UserCheck, X } from 'lucide-react';
import { useAmphoreus } from '../context/AmphoreusContext';
import { GUILD_RANK_LADDER, evaluateRankPromotion } from '../utils/reputationHelpers';
import CustomSelect from './CustomSelect';
import ModalPortal from './ModalPortal';
import PaginationBar from './PaginationBar';
import ReputationBadge from './ReputationBadge';
import TierBadge from './TierBadge';
import TitleChip from './TitleChip';
import ToggleSwitch from './ToggleSwitch';

const RARITY_OPTIONS = [
  { value: 'Celestial', label: 'Celestial (Gold Sovereign)' },
  { value: 'Mythic', label: 'Mythic (Terracotta Flame)' },
  { value: 'Radiant', label: 'Radiant (Laurel Emerald)' },
  { value: 'Oathbound', label: 'Oathbound (Cobalt Azure)' },
  { value: 'Abyssal', label: 'Abyssal (Obsidian Violet)' },
  { value: 'Chronicle', label: 'Chronicle (Neutral Slate)' },
];

const CATEGORY_OPTIONS = [
  { value: 'GOD Decree', label: 'GOD Decree' },
  { value: 'Guild Honor', label: 'Guild Honor' },
  { value: 'Sanctum', label: 'Sanctum' },
  { value: 'Abyssal', label: 'Abyssal' },
  { value: 'Community', label: 'Community' },
];

const ICON_OPTIONS = [
  { value: 'Award', label: 'Award Medallion' },
  { value: 'Flame', label: 'Coreflame' },
  { value: 'Sun', label: 'Sanctum Sun' },
  { value: 'Swords', label: 'Crossed Blades' },
  { value: 'Sparkles', label: 'Starlight Sparkles' },
  { value: 'Shield', label: 'GOD Aegis Shield' },
  { value: 'Compass', label: 'Guild Compass' },
  { value: 'EyeOff', label: 'Abyssal Veil' },
];

export function TitleAtelierPanel() {
  const {
    titles,
    leaderboard,
    createTitle,
    deleteTitle,
    grantTitleToMember,
    revokeTitleFromMember,
  } = useAmphoreus();

  const [form, setForm] = useState({
    name: '',
    description: '',
    rarity: 'Celestial',
    category: 'GOD Decree',
    iconKey: 'Flame',
    minReputation: 0,
    coinPrice: 0,
  });

  const [targetUserId, setTargetUserId] = useState(leaderboard[0]?.discordId || '');
  const [selectedTitleId, setSelectedTitleId] = useState(titles[0]?.id || '');
  const [autoEquip, setAutoEquip] = useState(true);
  const [submittingTitle, setSubmittingTitle] = useState(false);
  const [grantingTitle, setGrantingTitle] = useState(false);

  const activeTargetUserId = leaderboard.some((m) => m.discordId === targetUserId)
    ? targetUserId
    : leaderboard[0]?.discordId || '';
  const activeTitleId = titles.some((t) => t.id === selectedTitleId)
    ? selectedTitleId
    : titles[0]?.id || '';

  const memberOptions = leaderboard.map((m) => ({
    value: m.discordId,
    label: `${m.displayName} (@${m.username}) — ${m.tier}`,
  }));

  const titleOptions = titles.map((t) => ({
    value: t.id,
    label: `${t.name} (${t.rarity})`,
  }));

  const handleCreate = async (e) => {
    e.preventDefault();
    if (submittingTitle) return;
    setSubmittingTitle(true);
    try {
      const created = await createTitle(form);
      if (created) {
        setSelectedTitleId(created.id);
        setForm({
          name: '',
          description: '',
          rarity: 'Celestial',
          category: 'GOD Decree',
          iconKey: 'Flame',
          minReputation: 0,
          coinPrice: 0,
        });
      }
    } finally {
      setSubmittingTitle(false);
    }
  };

  const handleGrant = async (e) => {
    e.preventDefault();
    if (grantingTitle || !activeTargetUserId || !activeTitleId) return;
    setGrantingTitle(true);
    try {
      await grantTitleToMember(activeTargetUserId, activeTitleId, autoEquip);
    } finally {
      setGrantingTitle(false);
    }
  };

  return (
    <div>
      <h2 style={{ fontSize: '2.2rem', marginBottom: '8px' }}>Title Atelier</h2>
      <p style={{ color: 'var(--ink-secondary)', maxWidth: '62ch', marginBottom: '26px' }}>
        Buat Title khusus oleh GOD dan anugerahkan ke warga Amphoreus. Setiap Title yang diberikan akan langsung
        muncul di Profile, Dropdown, Leaderboard, serta Discord <code>/profile</code>.
      </p>

      {/* Grant Existing Title to User */}
      <form onSubmit={handleGrant} style={{ paddingBottom: '28px', borderBottom: '1px solid var(--rule-hairline)' }}>
        <h3 style={{ fontSize: '1.45rem', marginBottom: '4px' }}>Berikan Title ke Member</h3>
        <div className="inline-form-grid">
          <div className="field-stack">
            <label className="field-label" htmlFor="ttl-target-user">Target Citizen</label>
            <CustomSelect
              id="ttl-target-user"
              value={activeTargetUserId}
              onChange={setTargetUserId}
              options={memberOptions}
            />
          </div>
          <div className="field-stack">
            <label className="field-label" htmlFor="ttl-select-item">Pilih Title</label>
            <CustomSelect
              id="ttl-select-item"
              value={activeTitleId}
              onChange={setSelectedTitleId}
              options={titleOptions}
            />
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '16px', marginTop: '14px' }}>
          <ToggleSwitch
            checked={autoEquip}
            onChange={setAutoEquip}
            label="Langsung Pasang (Equip) di Profile Penerima"
          />
          <button
            type="submit"
            className="action-primary"
            disabled={grantingTitle || !activeTargetUserId || !activeTitleId}
            style={{ opacity: activeTargetUserId && activeTitleId ? 1 : 0.45 }}
          >
            <UserCheck size={15} />
            <span>{grantingTitle ? 'Menyimpan...' : 'Berikan Title ke Member'}</span>
          </button>
        </div>
      </form>

      {/* Create New Custom Title */}
      <form onSubmit={handleCreate} style={{ padding: '28px 0', borderBottom: '1px solid var(--rule-hairline)' }}>
        <h3 style={{ fontSize: '1.45rem', marginBottom: '4px' }}>Buat Title Baru</h3>
        <div className="inline-form-grid">
          <div className="field-stack">
            <label className="field-label" htmlFor="ttl-name">Nama Title</label>
            <input
              id="ttl-name"
              required
              className="field-line"
              placeholder="Contoh: Heir of Chrysos"
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
            />
          </div>
          <div className="field-stack">
            <label className="field-label" htmlFor="ttl-rarity">Rarity</label>
            <CustomSelect
              id="ttl-rarity"
              value={form.rarity}
              onChange={(val) => setForm({ ...form, rarity: val })}
              options={RARITY_OPTIONS}
            />
          </div>
          <div className="field-stack">
            <label className="field-label" htmlFor="ttl-cat">Kategori</label>
            <CustomSelect
              id="ttl-cat"
              value={form.category}
              onChange={(val) => setForm({ ...form, category: val })}
              options={CATEGORY_OPTIONS}
            />
          </div>
          <div className="field-stack">
            <label className="field-label" htmlFor="ttl-icon">Ikon Badge</label>
            <CustomSelect
              id="ttl-icon"
              value={form.iconKey}
              onChange={(val) => setForm({ ...form, iconKey: val })}
              options={ICON_OPTIONS}
            />
          </div>
          <div className="field-stack">
            <label className="field-label" htmlFor="ttl-price">Harga Coins (0 = Anugerah GOD)</label>
            <input
              id="ttl-price"
              type="number"
              min="0"
              className="field-line mono"
              value={form.coinPrice}
              onChange={(e) => setForm({ ...form, coinPrice: e.target.value })}
            />
          </div>
        </div>

        <div className="field-stack" style={{ marginBottom: '18px' }}>
          <label className="field-label" htmlFor="ttl-desc">Deskripsi Kehormatan Title</label>
          <input
            id="ttl-desc"
            required
            className="field-line"
            placeholder="Jelaskan makna atau cara memperoleh Title ini..."
            value={form.description}
            onChange={(e) => setForm({ ...form, description: e.target.value })}
          />
        </div>

        <button type="submit" className="action-primary" disabled={submittingTitle}>
          <Plus size={15} />
          <span>{submittingTitle ? 'Menyimpan...' : 'Buat Title Baru ke Katalog'}</span>
        </button>
      </form>

      {/* Catalog List & Holders */}
      <div className="stream-list" style={{ marginTop: '24px' }}>
        {titles.length === 0 ? (
          <p style={{ color: 'var(--ink-muted)', padding: '16px 0' }}>
            Belum ada Title dibuat. Buat Title pertama melalui form di atas atau command Discord <code>/title create</code>.
          </p>
        ) : (
          titles.map((t) => {
            const holders = leaderboard.filter((m) => (m.unlockedTitles || []).includes(t.id));
            return (
              <div key={t.id} className="stream-row" style={{ padding: '16px 0' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '14px' }}>
                  <div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
                      <TitleChip title={t} />
                      <span className="mono" style={{ fontSize: '0.72rem', color: 'var(--ink-muted)' }}>
                        {t.category} | dibuat oleh {t.createdBy} | {holders.length} pemegang
                        {Number(t.coinPrice) > 0 ? ` | Harga: ${Number(t.coinPrice).toLocaleString()} Coins` : ''}
                      </span>
                    </div>
                    <p style={{ fontSize: '0.86rem', color: 'var(--ink-secondary)', marginTop: '6px' }}>
                      {t.description}
                    </p>

                    {holders.length > 0 && (
                      <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', marginTop: '10px' }}>
                        {holders.map((h) => (
                          <button
                            key={h.discordId}
                            type="button"
                            className="stats-sync-pill mono"
                            style={{ padding: '3px 9px', fontSize: '0.68rem' }}
                            title={`Klik untuk cabut "${t.name}" dari ${h.displayName}`}
                            onClick={() => revokeTitleFromMember(h.discordId, t.id)}
                          >
                            <span>{h.displayName}</span>
                            <X size={11} color="var(--accent-terracotta)" />
                          </button>
                        ))}
                      </div>
                    )}
                  </div>

                  <button
                    type="button"
                    className="icon-action"
                    style={{ color: 'var(--accent-terracotta)' }}
                    onClick={() => deleteTitle(t.id)}
                    title="Hapus Title dari katalog"
                  >
                    <Trash2 size={15} />
                  </button>
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}

const RANK_SELECT_OPTIONS = GUILD_RANK_LADDER.map((r) => ({
  value: r.id,
  label: `${r.label} (${r.tierName})`,
}));

function AdventurerVerificationRow({ adv, memberRec, verifyPromoteAdventurer }) {
  const evalRes = evaluateRankPromotion(adv, memberRec);
  const [targetRank, setTargetRank] = useState(
    adv.rankRequest?.status === 'pending' && adv.rankRequest?.targetRank
      ? adv.rankRequest.targetRank
      : evalRes.nextRank || evalRes.currentRank
  );
  const [note, setNote] = useState('');
  const [verifyingRank, setVerifyingRank] = useState(false);
  const isPending = adv.rankRequest?.status === 'pending';

  return (
    <div className="stream-row" style={{ padding: '18px 0' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '16px', flexWrap: 'wrap' }}>
        <div style={{ display: 'flex', alignItems: 'flex-start', gap: '12px', minWidth: 0, flex: '1 1 240px' }}>
          <img src={adv.avatar} alt={adv.displayName} className="avatar-circle" />
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
              <strong>{adv.displayName}</strong>
              <span className="tier-mark mono" style={{ '--tier-color': evalRes.currentMeta.color }}>
                Rank {evalRes.currentRank}
              </span>
              {isPending && (
                <span className="tier-mark mono" style={{ '--tier-color': 'var(--accent-bronze)' }}>
                  PENDING -&gt; Rank {adv.rankRequest.targetRank}
                </span>
              )}
              {!evalRes.isMaxRank && (
                <span
                  className="mono"
                  style={{
                    fontSize: '0.68rem',
                    fontWeight: 700,
                    color: evalRes.allMet ? 'var(--accent-laurel)' : 'var(--ink-muted)',
                  }}
                >
                  {evalRes.allMet ? 'SYARAT AKTIVITAS TERPENUHI' : `${evalRes.overallPct}% ke Rank ${evalRes.nextRank}`}
                </span>
              )}
            </div>

            <div className="mono" style={{ fontSize: '0.72rem', color: 'var(--ink-secondary)', marginTop: '4px' }}>
              {adv.guildRace || 'Human'} · {adv.guildClass} | Chat {(memberRec?.messages || 0).toLocaleString()} msgs | Voice{' '}
              {(memberRec?.voiceMinutes || 0).toLocaleString()} mnt | {adv.questsCompleted || 0} Quests |{' '}
              {(memberRec?.xp || 0).toLocaleString()} XP
            </div>
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap', flex: '1 1 200px', minWidth: 0, maxWidth: '100%' }}>
          <div style={{ width: 'min(215px, 100%)', flex: '1 1 150px', minWidth: 0 }}>
            <CustomSelect
              value={targetRank}
              onChange={setTargetRank}
              options={RANK_SELECT_OPTIONS}
            />
          </div>
          <input
            className="field-line"
            placeholder="Catatan verifikasi GOD..."
            value={note}
            onChange={(e) => setNote(e.target.value)}
            style={{ width: 'min(190px, 100%)', flex: '1 1 130px', minWidth: 0, padding: '8px 4px', fontSize: '0.82rem' }}
          />
          <button
            type="button"
            className="action-primary"
            style={{ padding: '8px 14px', fontSize: '0.78rem' }}
            disabled={verifyingRank}
            onClick={async () => {
              if (verifyingRank) return;
              setVerifyingRank(true);
              try {
                const ok = await verifyPromoteAdventurer(adv.discordId, { targetRank, approved: true, note });
                if (ok !== false) setNote('');
              } finally {
                setVerifyingRank(false);
              }
            }}
          >
            <CheckCircle2 size={14} />
            <span>{verifyingRank ? 'Menyimpan...' : 'Verifikasi & Promosi'}</span>
          </button>
          {isPending && (
            <button
              type="button"
              className="action-subtle"
              style={{ color: 'var(--accent-terracotta)', fontSize: '0.76rem' }}
              disabled={verifyingRank}
              onClick={async () => {
                if (verifyingRank) return;
                setVerifyingRank(true);
                try {
                  const ok = await verifyPromoteAdventurer(adv.discordId, { approved: false, note });
                  if (ok !== false) setNote('');
                } finally {
                  setVerifyingRank(false);
                }
              }}
            >
              Tolak
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

const QUEST_CYCLE_OPTIONS = [
  { value: 'daily', label: 'Daily Quest' },
  { value: 'weekly', label: 'Weekly Quest' },
  { value: 'sanctum', label: 'Sanctum Special (Butuh +200 Rep)' },
  { value: 'dark', label: 'Dark Contract (Khusus Judged <= -200 Rep)' },
];

const QUEST_METRIC_OPTIONS = [
  { value: 'chat', label: 'Pesan Chat Discord' },
  { value: 'voice', label: 'Menit Voice Discord' },
  { value: 'commands', label: 'Eksekusi Slash Command' },
  { value: 'xp', label: 'Total EXP Discord' },
  { value: 'manual', label: 'Klaim / Check-in Langsung' },
];

function formatQuestMetricBadge(quest) {
  const target = Math.max(1, Number(quest?.targetCount) || 1);
  if (quest?.metricType === 'chat') return `${target} Chat`;
  if (quest?.metricType === 'voice') return `${target} Mnt Voice`;
  if (quest?.metricType === 'commands') return `${target} Command`;
  if (quest?.metricType === 'xp') return `${target.toLocaleString()} XP`;
  return 'Check-in';
}

function QuestFormFields({ idPrefix, form, setForm }) {
  const handleCycleChange = (nextCycle) => {
    setForm((prev) => {
      const updated = { ...prev, cycle: nextCycle };
      if (nextCycle === 'dark') {
        if (!Number.isFinite(Number(prev.maxReputation)) || prev.cycle !== 'dark') {
          updated.maxReputation = -200;
        }
      } else if (nextCycle === 'sanctum') {
        if (!Number.isFinite(Number(prev.minReputation)) || Number(prev.minReputation) < 0) {
          updated.minReputation = 200;
        }
      } else {
        updated.minReputation = -1000;
      }
      return updated;
    });
  };

  return (
    <>
      <div className="inline-form-grid">
        <div className="field-stack">
          <label className="field-label" htmlFor={`${idPrefix}-title`}>Judul Quest</label>
          <input
            id={`${idPrefix}-title`}
            required
            className="field-line"
            value={form.title}
            onChange={(e) => setForm((prev) => ({ ...prev, title: e.target.value }))}
          />
        </div>
        <div className="field-stack">
          <label className="field-label" htmlFor={`${idPrefix}-cycle`}>Tipe &amp; Gate</label>
          <CustomSelect
            id={`${idPrefix}-cycle`}
            value={form.cycle}
            onChange={handleCycleChange}
            options={QUEST_CYCLE_OPTIONS}
          />
        </div>
        <div className="field-stack">
          <label className="field-label" htmlFor={`${idPrefix}-metric`}>Pelacakan Progres</label>
          <CustomSelect
            id={`${idPrefix}-metric`}
            value={form.metricType}
            onChange={(val) => setForm((prev) => ({ ...prev, metricType: val }))}
            options={QUEST_METRIC_OPTIONS}
          />
        </div>
        <div className="field-stack">
          <label className="field-label" htmlFor={`${idPrefix}-target`}>Target Jumlah</label>
          <input
            id={`${idPrefix}-target`}
            type="number"
            min="1"
            required
            className="field-line"
            value={form.targetCount}
            onChange={(e) => setForm((prev) => ({ ...prev, targetCount: e.target.value }))}
          />
        </div>
        <div className="field-stack">
          <label className="field-label" htmlFor={`${idPrefix}-xp`}>Reward EXP</label>
          <input
            id={`${idPrefix}-xp`}
            type="number"
            min="0"
            className="field-line"
            value={form.rewardXp}
            onChange={(e) => setForm((prev) => ({ ...prev, rewardXp: e.target.value }))}
          />
        </div>
        <div className="field-stack">
          <label className="field-label" htmlFor={`${idPrefix}-coins`}>Reward Coins</label>
          <input
            id={`${idPrefix}-coins`}
            type="number"
            min="0"
            className="field-line"
            value={form.rewardCoins}
            onChange={(e) => setForm((prev) => ({ ...prev, rewardCoins: e.target.value }))}
          />
        </div>
        <div className="field-stack">
          <label className="field-label" htmlFor={`${idPrefix}-rep`}>Delta Reputasi</label>
          <input
            id={`${idPrefix}-rep`}
            type="number"
            className="field-line"
            value={form.rewardRep}
            onChange={(e) => setForm((prev) => ({ ...prev, rewardRep: e.target.value }))}
          />
        </div>
        {form.cycle === 'sanctum' && (
          <div className="field-stack">
            <label className="field-label" htmlFor={`${idPrefix}-minrep`}>Min Reputasi Gate</label>
            <input
              id={`${idPrefix}-minrep`}
              type="number"
              className="field-line"
              value={form.minReputation ?? 200}
              onChange={(e) => setForm((prev) => ({ ...prev, minReputation: e.target.value }))}
            />
          </div>
        )}
        {form.cycle === 'dark' && (
          <div className="field-stack">
            <label className="field-label" htmlFor={`${idPrefix}-maxrep`}>Max Reputasi Gate</label>
            <input
              id={`${idPrefix}-maxrep`}
              type="number"
              className="field-line"
              value={form.maxReputation ?? -200}
              onChange={(e) => setForm((prev) => ({ ...prev, maxReputation: e.target.value }))}
            />
          </div>
        )}
      </div>

      <div className="field-stack" style={{ marginBottom: '18px' }}>
        <label className="field-label" htmlFor={`${idPrefix}-desc`}>Deskripsi Misi</label>
        <input
          id={`${idPrefix}-desc`}
          required
          className="field-line"
          value={form.description}
          onChange={(e) => setForm((prev) => ({ ...prev, description: e.target.value }))}
        />
      </div>
    </>
  );
}

export function GuildReputationAdminPanel() {
  const {
    leaderboard,
    adventurers,
    quests,
    reputationLogs,
    getTitleById,
    adjustReputation,
    verifyPromoteAdventurer,
    createQuest,
    updateQuest,
    deleteQuest,
  } = useAmphoreus();

  const [repForm, setRepForm] = useState({
    discordId: leaderboard[0]?.discordId || '',
    mode: 'commend',
    amount: 75,
    reason: '',
  });
  const [rosterPage, setRosterPage] = useState(1);
  const [submittingRep, setSubmittingRep] = useState(false);
  const [submittingQuest, setSubmittingQuest] = useState(false);
  const [editingQuest, setEditingQuest] = useState(null);
  const [savingQuestEdit, setSavingQuestEdit] = useState(false);

  const [qForm, setQForm] = useState({
    title: '',
    description: '',
    cycle: 'daily',
    metricType: 'chat',
    targetCount: 30,
    rewardXp: 240,
    rewardCoins: 180,
    rewardRep: 25,
    minReputation: -1000,
    maxReputation: -200,
  });

  const memberOptions = leaderboard.map((m) => ({
    value: m.discordId,
    label: `${m.displayName} (${m.reputation >= 0 ? `+${m.reputation}` : m.reputation} Rep)`,
  }));

  const activeRepMemberId = leaderboard.some((m) => m.discordId === repForm.discordId)
    ? repForm.discordId
    : leaderboard[0]?.discordId || '';
  const selectedMember = leaderboard.find((m) => m.discordId === activeRepMemberId) || leaderboard[0];

  const handleApplyRep = async (e) => {
    e.preventDefault();
    if (submittingRep || !activeRepMemberId) return;
    setSubmittingRep(true);
    try {
      const mag = Math.abs(Number(repForm.amount) || 50);
      const delta = repForm.mode === 'judge' ? -mag : mag;
      const ok = await adjustReputation(activeRepMemberId, {
        delta,
        reason: repForm.reason,
        mode: repForm.mode,
      });
      if (ok !== false) {
        setRepForm((prev) => ({ ...prev, reason: '' }));
      }
    } finally {
      setSubmittingRep(false);
    }
  };

  const handleCreateQuest = async (e) => {
    e.preventDefault();
    if (submittingQuest) return;
    setSubmittingQuest(true);
    try {
      const ok = await createQuest({
        ...qForm,
        ...(qForm.cycle === 'dark'
          ? { maxReputation: Number(qForm.maxReputation ?? -200) }
          : { minReputation: qForm.cycle === 'sanctum' ? Number(qForm.minReputation ?? 200) : -1000 }),
      });
      if (ok !== false) {
        setQForm({
          title: '',
          description: '',
          cycle: 'daily',
          metricType: 'chat',
          targetCount: 30,
          rewardXp: 240,
          rewardCoins: 180,
          rewardRep: 25,
          minReputation: -1000,
          maxReputation: -200,
        });
      }
    } finally {
      setSubmittingQuest(false);
    }
  };

  const handleSaveQuestEdit = async (e) => {
    e.preventDefault();
    if (!editingQuest || savingQuestEdit) return;
    setSavingQuestEdit(true);
    try {
      const ok = await updateQuest(editingQuest.id, editingQuest);
      if (ok !== false) {
        setEditingQuest(null);
      }
    } finally {
      setSavingQuestEdit(false);
    }
  };

  return (
    <div>
      <h2 style={{ fontSize: '2.2rem', marginBottom: '8px' }}>Guild &amp; Reputasi</h2>
      <p style={{ color: 'var(--ink-secondary)', maxWidth: '62ch', marginBottom: '24px' }}>
        Verifikasi aktivitas human untuk promosi <strong>Rank F – SSS</strong>, terapkan{' '}
        <strong>Commendation (+Rep)</strong>, atau jatuhkan <strong>Judgement (-Rep)</strong> Dewan GOD.
      </p>

      {/* GOD Rank Verification Console (F -> SSS) */}
      <div style={{ paddingBottom: '28px', marginBottom: '28px', borderBottom: '1px solid var(--rule-hairline)' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '12px', marginBottom: '10px' }}>
          <h3 style={{ fontSize: '1.45rem' }}>Verifikasi Promosi Rank Human (F – SSS)</h3>
          <span className="mono" style={{ fontSize: '0.74rem', color: 'var(--accent-bronze)', fontWeight: 600 }}>
            {adventurers.filter((a) => a.rankRequest?.status === 'pending').length} Antrean Pending | {adventurers.length} Terdaftar
          </span>
        </div>

        <div className="stream-list">
          {adventurers.length === 0 ? (
            <p style={{ color: 'var(--ink-muted)', padding: '12px 0' }}>
              Belum ada Adventurer terdaftar untuk diverifikasi.
            </p>
          ) : (
            [...adventurers]
              .sort((a, b) => {
                const pa = a.rankRequest?.status === 'pending' ? 1 : 0;
                const pb = b.rankRequest?.status === 'pending' ? 1 : 0;
                return pb - pa;
              })
              .map((adv) => {
                const memberRec = leaderboard.find((m) => m.discordId === adv.discordId);
                return (
                  <AdventurerVerificationRow
                    key={`${adv.id}-${adv.guildRank || 'F'}-${adv.rankRequest?.status || 'none'}`}
                    adv={adv}
                    memberRec={memberRec}
                    verifyPromoteAdventurer={verifyPromoteAdventurer}
                  />
                );
              })
          )}
        </div>
      </div>

      {/* Judge / Commend Form */}
      <form onSubmit={handleApplyRep} style={{ paddingBottom: '28px', borderBottom: '1px solid var(--rule-hairline)' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '12px', marginBottom: '10px' }}>
          <h3 style={{ fontSize: '1.45rem' }}>Keputusan Reputasi Dewan GOD</h3>
          {selectedMember && <ReputationBadge reputation={selectedMember.reputation ?? 0} />}
        </div>

        <div className="inline-form-grid">
          <div className="field-stack">
            <label className="field-label" htmlFor="rep-member">Target Citizen</label>
            <CustomSelect
              id="rep-member"
              value={activeRepMemberId}
              onChange={(val) => setRepForm({ ...repForm, discordId: val })}
              options={memberOptions}
            />
          </div>

          <div className="field-stack">
            <label className="field-label" htmlFor="rep-mode">Jenis Keputusan</label>
            <CustomSelect
              id="rep-mode"
              value={repForm.mode}
              onChange={(val) => setRepForm({ ...repForm, mode: val })}
              options={[
                { value: 'commend', label: 'Berikan Penghargaan (+Reputasi)' },
                { value: 'judge', label: 'Jatuhkan Judgement (-Reputasi)' },
              ]}
            />
          </div>

          <div className="field-stack">
            <label className="field-label" htmlFor="rep-amt">Jumlah Poin Reputasi</label>
            <input
              id="rep-amt"
              type="number"
              min="5"
              max="1000"
              required
              className="field-line"
              value={repForm.amount}
              onChange={(e) => setRepForm({ ...repForm, amount: e.target.value })}
            />
          </div>
        </div>

        <div className="field-stack" style={{ marginBottom: '18px' }}>
          <label className="field-label" htmlFor="rep-reason">Alasan / Catatan Dewan</label>
          <input
            id="rep-reason"
            required
            className="field-line"
            placeholder={
              repForm.mode === 'judge'
                ? 'Contoh: Pelanggaran aturan event / mengaktifkan kontrak terlarang...'
                : 'Contoh: Berkontribusi aktif membimbing newcomer di Adventurer Guild...'
            }
            value={repForm.reason}
            onChange={(e) => setRepForm({ ...repForm, reason: e.target.value })}
          />
        </div>

        <button
          type="submit"
          className="action-primary"
          disabled={submittingRep}
          style={repForm.mode === 'judge' ? { background: 'var(--accent-terracotta)', color: '#fff' } : undefined}
        >
          <Scale size={15} />
          <span>
            {submittingRep
              ? 'Menyimpan...'
              : repForm.mode === 'judge'
                ? 'Jatuhkan Judgement Sekarang'
                : 'Berikan Penghargaan Reputasi'}
          </span>
        </button>
      </form>

      {/* Create Guild Quest */}
      <form onSubmit={handleCreateQuest} style={{ padding: '28px 0', borderBottom: '1px solid var(--rule-hairline)' }}>
        <h3 style={{ fontSize: '1.45rem', marginBottom: '4px' }}>Tambah Daily / Weekly / Dark Quest Baru</h3>
        <QuestFormFields idPrefix="q" form={qForm} setForm={setQForm} />

        <button type="submit" className="action-primary" disabled={submittingQuest}>
          <Swords size={15} />
          <span>{submittingQuest ? 'Menyimpan...' : 'Terbitkan Quest ke Adventurer Guild'}</span>
        </button>
      </form>

      {/* Active Quests + Audit Logs */}
      <div className="stats-split-grid" style={{ marginTop: '26px' }}>
        <div>
          <h4 style={{ fontSize: '1.25rem', marginBottom: '10px' }}>Papan Quest Aktif ({quests.length})</h4>
          <div className="stream-list">
            {quests.length === 0 ? (
              <p style={{ color: 'var(--ink-muted)', padding: '12px 0' }}>
                Belum ada quest diterbitkan. Buat quest baru menggunakan form di atas.
              </p>
            ) : (
              quests.map((q) => (
                <div key={q.id} className="stream-row" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '12px', padding: '12px 0' }}>
                  <div style={{ minWidth: 0, flex: 1 }}>
                    <div style={{ fontWeight: 600 }}>{q.title}</div>
                    <div className="mono" style={{ fontSize: '0.7rem', color: 'var(--ink-muted)' }}>
                      {String(q.cycle || 'daily').toUpperCase()} · {formatQuestMetricBadge(q)} | +{q.rewardXp} XP | +{q.rewardCoins} Coins | {q.rewardRep >= 0 ? `+${q.rewardRep}` : q.rewardRep} Rep
                    </div>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexShrink: 0 }}>
                    <button
                      type="button"
                      className="icon-action"
                      aria-label={`Edit quest ${q.title}`}
                      title={`Edit ${q.title}`}
                      onClick={() =>
                        setEditingQuest({
                          id: q.id,
                          title: q.title || '',
                          description: q.description || '',
                          cycle: q.cycle || 'daily',
                          metricType: q.metricType || 'manual',
                          targetCount: q.targetCount ?? 1,
                          rewardXp: q.rewardXp ?? 0,
                          rewardCoins: q.rewardCoins ?? 0,
                          rewardRep: q.rewardRep ?? 0,
                          minReputation: typeof q.minReputation === 'number' ? q.minReputation : (q.cycle === 'sanctum' ? 200 : -1000),
                          maxReputation: typeof q.maxReputation === 'number' ? q.maxReputation : -200,
                        })
                      }
                    >
                      <Edit3 size={14} />
                    </button>
                    <button
                      type="button"
                      className="icon-action"
                      style={{ color: 'var(--accent-terracotta)' }}
                      aria-label={`Hapus quest ${q.title}`}
                      title={`Hapus ${q.title}`}
                      onClick={() => deleteQuest(q.id)}
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>

        <div>
          <h4 style={{ fontSize: '1.25rem', marginBottom: '10px' }}>Riwayat Reputasi &amp; Judgement ({reputationLogs.length})</h4>
          <div className="stream-list">
            {reputationLogs.length === 0 ? (
              <p style={{ color: 'var(--ink-muted)', padding: '12px 0' }}>
                Belum ada riwayat reputasi maupun judgement tercatat.
              </p>
            ) : (
              reputationLogs.slice(0, 8).map((l) => (
                <div key={l.id} className="stream-row" style={{ padding: '12px 0' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', fontWeight: 600 }}>
                      {l.delta < 0 ? <ShieldAlert size={13} color="var(--accent-terracotta)" /> : <Award size={13} color="var(--accent-laurel)" />}
                      {l.targetName}
                    </span>
                    <span className="mono" style={{ fontSize: '0.74rem', fontWeight: 700, color: l.delta < 0 ? 'var(--accent-terracotta)' : 'var(--accent-laurel)' }}>
                      {l.delta >= 0 ? `+${l.delta}` : l.delta} Rep
                    </span>
                  </div>
                  <div style={{ fontSize: '0.8rem', color: 'var(--ink-secondary)', marginTop: '3px' }}>
                    {l.reason} — <span className="mono">{l.actorName}</span>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      </div>

      {/* Citizen Reputation Roster Summary */}
      {(() => {
        const pageSize = 10;
        const totalPages = Math.max(1, Math.ceil(leaderboard.length / pageSize));
        const safeRosterPage = Math.min(rosterPage, totalPages);
        const startIdx = (safeRosterPage - 1) * pageSize;
        const pagedRoster = leaderboard.slice(startIdx, startIdx + pageSize);
        return (
          <>
            <div className="ledger-table-wrap desktop-ledger-only" style={{ marginTop: '28px' }}>
              <table className="ledger-table">
                <thead>
                  <tr>
                    <th>Citizen</th>
                    <th>Title</th>
                    <th>Reputasi</th>
                    <th>Coins</th>
                    <th>Aksi Cepat Dewan</th>
                  </tr>
                </thead>
                <tbody>
                  {pagedRoster.map((m) => (
                    <tr key={m.id}>
                      <td>
                        <div style={{ fontWeight: 600 }}>{m.displayName}</div>
                        <TierBadge tier={m.tier} />
                      </td>
                      <td>
                        {getTitleById(m.equippedTitleId) ? (
                          <TitleChip title={getTitleById(m.equippedTitleId)} compact />
                        ) : (
                          <span className="mono" style={{ fontSize: '0.72rem', color: 'var(--ink-muted)' }}>-</span>
                        )}
                      </td>
                      <td>
                        <ReputationBadge reputation={m.reputation ?? 0} />
                      </td>
                      <td className="mono" style={{ fontWeight: 600, color: 'var(--accent-bronze)' }}>
                        {(m.coins ?? 250).toLocaleString()}
                      </td>
                      <td>
                        <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
                          <button
                            type="button"
                            className="action-outline"
                            style={{ padding: '4px 8px', fontSize: '0.74rem' }}
                            onClick={() => adjustReputation(m.discordId, { delta: 50, reason: 'Apresiasi Cepat GOD', mode: 'commend' })}
                          >
                            +50 Rep
                          </button>
                          <button
                            type="button"
                            className="action-subtle"
                            style={{ padding: '4px 8px', fontSize: '0.74rem', color: 'var(--accent-terracotta)' }}
                            onClick={() => adjustReputation(m.discordId, { delta: -150, reason: 'Sanction Cepat Dewan GOD', mode: 'judge' })}
                          >
                            Judge -150
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="mobile-ledger-list" style={{ marginTop: '24px' }}>
              {pagedRoster.map((m) => {
                const eqTitle = getTitleById(m.equippedTitleId);
                return (
                  <div key={m.id} className="mobile-ledger-row" style={{ cursor: 'default' }}>
                    <div className="mobile-ledger-head" style={{ justifyContent: 'space-between', flexWrap: 'wrap' }}>
                      <div style={{ minWidth: 0, flex: '1 1 160px' }}>
                        <div style={{ fontWeight: 600, wordBreak: 'break-word' }}>{m.displayName}</div>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap', marginTop: '4px' }}>
                          <TierBadge tier={m.tier} />
                          {eqTitle && <TitleChip title={eqTitle} compact />}
                        </div>
                      </div>
                      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: '4px' }}>
                        <ReputationBadge reputation={m.reputation ?? 0} />
                        <span className="mono" style={{ fontSize: '0.74rem', fontWeight: 600, color: 'var(--accent-bronze)' }}>
                          {(m.coins ?? 250).toLocaleString()} Coins
                        </span>
                      </div>
                    </div>
                    <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
                      <button
                        type="button"
                        className="action-outline"
                        style={{ padding: '5px 10px', fontSize: '0.74rem' }}
                        onClick={() => adjustReputation(m.discordId, { delta: 50, reason: 'Apresiasi Cepat GOD', mode: 'commend' })}
                      >
                        +50 Rep
                      </button>
                      <button
                        type="button"
                        className="action-subtle"
                        style={{ padding: '5px 10px', fontSize: '0.74rem', color: 'var(--accent-terracotta)' }}
                        onClick={() => adjustReputation(m.discordId, { delta: -150, reason: 'Sanction Cepat Dewan GOD', mode: 'judge' })}
                      >
                        Judge -150
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>

            <PaginationBar
              page={safeRosterPage}
              totalItems={leaderboard.length}
              pageSize={pageSize}
              itemLabel="user"
              onPageChange={setRosterPage}
            />
          </>
        );
      })()}

      {editingQuest && (
        <ModalPortal>
          <div
            className="scrim-center"
            role="dialog"
            aria-modal="true"
            aria-label="Edit Quest Adventurer Guild"
            onClick={() => {
              if (!savingQuestEdit) setEditingQuest(null);
            }}
          >
            <div
              className="center-sheet"
              style={{ width: 'min(740px, 100%)' }}
              onClick={(e) => e.stopPropagation()}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '16px', marginBottom: '18px' }}>
                <div>
                  <h2 style={{ fontSize: '1.85rem', lineHeight: 1.08 }}>Edit Guild Quest</h2>
                  <p style={{ fontSize: '0.84rem', color: 'var(--ink-secondary)', marginTop: '6px' }}>
                    Perubahan judul, tipe, target, maupun hadiah EXP / Coins / Reputasi langsung disinkronkan ke Adventurer Guild &amp; bot Discord.
                  </p>
                </div>
                <button
                  type="button"
                  className="icon-action"
                  disabled={savingQuestEdit}
                  onClick={() => setEditingQuest(null)}
                  aria-label="Tutup popup edit quest"
                >
                  <X size={18} />
                </button>
              </div>

              <form onSubmit={handleSaveQuestEdit}>
                <QuestFormFields idPrefix="q-edit" form={editingQuest} setForm={setEditingQuest} />

                <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '12px', marginTop: '18px', flexWrap: 'wrap' }}>
                  <button
                    type="button"
                    className="action-outline"
                    disabled={savingQuestEdit}
                    onClick={() => setEditingQuest(null)}
                  >
                    Batal
                  </button>
                  <button
                    type="submit"
                    className="action-primary"
                    disabled={savingQuestEdit}
                  >
                    <Save size={15} />
                    <span>{savingQuestEdit ? 'Menyimpan...' : 'Simpan Perubahan Quest'}</span>
                  </button>
                </div>
              </form>
            </div>
          </div>
        </ModalPortal>
      )}
    </div>
  );
}
