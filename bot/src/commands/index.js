import { EmbedBuilder, SlashCommandBuilder } from 'discord.js';
import {
  computeLevelFromXp,
  db,
  FieldValue,
  GOD_TIERS,
  isGodMember,
  isHighGodMember,
  resolveGodTierFromMember,
} from '../firebase.js';
import {
  getBotConfig,
  getChannelId,
  getPublicSiteUrl,
  getSiteUrl,
  updateBotConfig,
} from '../botConfigStore.js';
import { getMemberAvatarUrl, syncGuildProfiles } from '../profileSync.js';
import {
  applyEmbedSiteMeta,
  buildAgendaEmbed,
  buildAnnouncementEmbed,
  buildEventEmbed,
  buildEventRsvpRow,
  buildGalleryEmbed,
  buildWebLinkRow,
  filterPublicUrl,
  publishBotLog,
  publishStatusHeartbeat,
} from '../websiteBridge.js';
import { getDayKey, getIsoWeekKey, trackLifecycleMetric } from '../activityTracker.js';
import {
  buildGuildRegistrationRequiredPayload,
  ensureUserGuildRegistered,
  markUserGuildRegistered,
} from '../guildRegistry.js';

const REPUTATION_TIERS_BOT = [
  { label: 'Sanctified', min: 500, max: 1000 },
  { label: 'Honored', min: 200, max: 499 },
  { label: 'Trusted', min: 50, max: 199 },
  { label: 'Unaligned', min: -49, max: 49 },
  { label: 'Suspect', min: -199, max: -50 },
  { label: 'Judged', min: -499, max: -200 },
  { label: 'Abyssal', min: -1000, max: -500 },
];

function getBotReputationLabel(rep = 0) {
  const score = Math.max(-1000, Math.min(1000, Math.round(Number(rep) || 0)));
  const found = REPUTATION_TIERS_BOT.find((t) => score >= t.min && score <= t.max) || REPUTATION_TIERS_BOT[3];
  return `${found.label} (${score >= 0 ? `+${score}` : score})`;
}

const WEB_PAGES = [
  { name: 'Home', value: 'home' },
  { name: 'Galery', value: 'galery' },
  { name: 'Games Connection', value: 'games-connection' },
  { name: 'Leaderboard', value: 'leaderboard' },
  { name: 'Adventurer Guild', value: 'guild' },
  { name: 'Staff (GOD)', value: 'staff' },
  { name: 'Event', value: 'event' },
  { name: 'Agenda', value: 'agenda' },
  { name: 'Annocement', value: 'annocement' },
  { name: 'Profile', value: 'profile' },
  { name: 'Admin Dashboard', value: 'admin' },
];

export const commandDefinitions = [
  new SlashCommandBuilder()
    .setName('connect')
    .setDescription('GOD (Primodial/Titan): Connect bot to this server and sync all avatars & data to Firebase.'),

  new SlashCommandBuilder()
    .setName('disconnect')
    .setDescription('GOD (Primodial/Titan): Disconnect this server from the website bridge.'),

  new SlashCommandBuilder()
    .setName('leaderboard')
    .setDescription('View the live Amphoreus Universe Leaderboard (Keduanya, Chat, or Voice).')
    .addStringOption((opt) =>
      opt
        .setName('division')
        .setDescription('Leaderboard division')
        .setRequired(false)
        .addChoices(
          { name: 'Keduanya (Total)', value: 'both' },
          { name: 'Chat', value: 'chat' },
          { name: 'Voice', value: 'voice' }
        )
    ),

  new SlashCommandBuilder()
    .setName('profile')
    .setDescription('Show full Discord profile, leaderboard ranks, voice/chat stats, and web profile link.')
    .addUserOption((opt) => opt.setName('member').setDescription('Target member').setRequired(false)),

  new SlashCommandBuilder()
    .setName('rank')
    .setDescription('Quick rank and XP check for a citizen.')
    .addUserOption((opt) => opt.setName('member').setDescription('Target member').setRequired(false)),

  new SlashCommandBuilder()
    .setName('web')
    .setDescription('Get direct links to the Amphoreus Universe community website.')
    .addStringOption((opt) =>
      opt
        .setName('page')
        .setDescription('Jump straight to a specific page')
        .setRequired(false)
        .addChoices(...WEB_PAGES)
    ),

  new SlashCommandBuilder()
    .setName('botconfig')
    .setDescription('GOD (Primodial/Titan): View or edit live bot settings synced with the Admin Dashboard.')
    .addSubcommand((sub) => sub.setName('view').setDescription('View current live bot configuration.'))
    .addSubcommand((sub) =>
      sub
        .setName('set')
        .setDescription('Update live bot configuration settings.')
        .addNumberOption((o) => o.setName('xp_multiplier').setDescription('XP multiplier (e.g. 1, 1.5, 2, 3)').setRequired(false))
        .addBooleanOption((o) => o.setName('xp_enabled').setDescription('Enable or pause XP gain').setRequired(false))
        .addStringOption((o) => o.setName('presence').setDescription('Bot custom status text').setRequired(false))
        .addStringOption((o) => o.setName('website_url').setDescription('Website public URL').setRequired(false))
        .addChannelOption((o) => o.setName('announcements_channel').setDescription('Channel for Annocement embeds').setRequired(false))
        .addChannelOption((o) => o.setName('events_channel').setDescription('Channel for Event embeds').setRequired(false))
        .addChannelOption((o) => o.setName('agenda_channel').setDescription('Channel for Agenda embeds').setRequired(false))
        .addChannelOption((o) => o.setName('gallery_channel').setDescription('Channel for Galery embeds').setRequired(false))
        .addChannelOption((o) => o.setName('welcome_channel').setDescription('Channel for Welcome embeds').setRequired(false))
        .addChannelOption((o) => o.setName('goodbye_channel').setDescription('Channel for Goodbye embeds').setRequired(false))
        .addChannelOption((o) => o.setName('boost_channel').setDescription('Channel for Boost Highlight embeds').setRequired(false))
        .addBooleanOption((o) => o.setName('welcome_enabled').setDescription('Enable welcome message on join').setRequired(false))
        .addBooleanOption((o) => o.setName('goodbye_enabled').setDescription('Enable goodbye message on leave').setRequired(false))
        .addBooleanOption((o) => o.setName('boost_enabled').setDescription('Enable server boost highlight').setRequired(false))
    ),

  new SlashCommandBuilder()
    .setName('event')
    .setDescription('Manage Amphoreus community events (GOD only)')
    .addSubcommand((sub) =>
      sub
        .setName('create')
        .setDescription('Create a new event and sync it to the website & Discord.')
        .addStringOption((o) => o.setName('title').setDescription('Event title').setRequired(true))
        .addStringOption((o) => o.setName('description').setDescription('Event details').setRequired(true))
        .addStringOption((o) => o.setName('game').setDescription('Game or topic').setRequired(true))
        .addStringOption((o) =>
          o
            .setName('category')
            .setDescription('Category')
            .setRequired(true)
            .addChoices(
              { name: 'Tournament', value: 'Tournament' },
              { name: 'Symposium', value: 'Symposium' },
              { name: 'Exhibition', value: 'Exhibition' }
            )
        )
        .addStringOption((o) =>
          o.setName('starts_at').setDescription('Date/time (e.g. 2026-12-22T20:00+07:00)').setRequired(true)
        )
        .addStringOption((o) => o.setName('channel').setDescription('Channel name (e.g. #colosseum-stage)').setRequired(false))
        .addIntegerOption((o) => o.setName('max_slots').setDescription('Maximum participants').setRequired(false))
        .addStringOption((o) => o.setName('reward').setDescription('Event prize or badge').setRequired(false))
        .addStringOption((o) => o.setName('image_url').setDescription('Banner image URL').setRequired(false))
    ),

  new SlashCommandBuilder()
    .setName('agenda')
    .setDescription('Manage Amphoreus weekly agenda timetable (GOD only)')
    .addSubcommand((sub) =>
      sub
        .setName('create')
        .setDescription('Schedule an agenda slot on Firebase & website.')
        .addStringOption((o) => o.setName('title').setDescription('Session title').setRequired(true))
        .addStringOption((o) => o.setName('day_label').setDescription('Day label (e.g. Saturday)').setRequired(true))
        .addStringOption((o) => o.setName('date_iso').setDescription('Date YYYY-MM-DD').setRequired(true))
        .addStringOption((o) => o.setName('time_range').setDescription('Time range (e.g. 20:00 to 22:00 WIB)').setRequired(true))
        .addStringOption((o) => o.setName('channel').setDescription('Discord channel (e.g. #agora-voice)').setRequired(true))
        .addStringOption((o) =>
          o
            .setName('category')
            .setDescription('Agenda category')
            .setRequired(true)
            .addChoices(
              { name: 'Voice & XP', value: 'Voice & XP' },
              { name: 'Lore & Talk', value: 'Lore & Talk' },
              { name: 'Games Co-op', value: 'Games Co-op' },
              { name: 'Council', value: 'Council' }
            )
        )
        .addStringOption((o) => o.setName('description').setDescription('Notes').setRequired(false))
    ),

  new SlashCommandBuilder()
    .setName('announcement')
    .setDescription('Publish official GOD announcements to Discord and website (GOD only)')
    .addSubcommand((sub) =>
      sub
        .setName('create')
        .setDescription('Publish a new announcement (Annocement page).')
        .addStringOption((o) => o.setName('title').setDescription('Headline').setRequired(true))
        .addStringOption((o) => o.setName('body').setDescription('Announcement message').setRequired(true))
        .addStringOption((o) =>
          o
            .setName('category')
            .setDescription('Dispatch category')
            .setRequired(false)
            .addChoices(
              { name: 'Decree', value: 'Decree' },
              { name: 'Community', value: 'Community' },
              { name: 'Event', value: 'Event' },
              { name: 'System', value: 'System' }
            )
        )
        .addBooleanOption((o) => o.setName('pinned').setDescription('Pin to top of website Annocement page').setRequired(false))
        .addRoleOption((o) => o.setName('ping_role').setDescription('Optional role to mention in Discord').setRequired(false))
    ),

  new SlashCommandBuilder()
    .setName('gallery')
    .setDescription('Curate and submit plates to the Amphoreus Galery')
    .addSubcommand((sub) =>
      sub
        .setName('create')
        .setDescription('Add an artwork or screenshot to the website Galery.')
        .addStringOption((o) => o.setName('title').setDescription('Artwork title').setRequired(true))
        .addStringOption((o) =>
          o
            .setName('category')
            .setDescription('Category')
            .setRequired(true)
            .addChoices(
              { name: 'Fanart', value: 'Fanart' },
              { name: 'In-Game', value: 'In-Game' },
              { name: 'Lore', value: 'Lore' },
              { name: 'Community', value: 'Community' }
            )
        )
        .addAttachmentOption((o) => o.setName('image').setDescription('Upload image directly').setRequired(false))
        .addStringOption((o) => o.setName('image_url').setDescription('Or paste an image URL').setRequired(false))
        .addStringOption((o) => o.setName('caption').setDescription('Caption or lore note').setRequired(false))
    ),

  new SlashCommandBuilder()
    .setName('game')
    .setDescription('Link or browse Games Connection UIDs synced with the website')
    .addSubcommand((sub) =>
      sub
        .setName('link')
        .setDescription('Link your game UID to Amphoreus Games Connection.')
        .addStringOption((o) =>
          o
            .setName('game')
            .setDescription('Game title')
            .setRequired(true)
            .addChoices(
              { name: 'Honkai: Star Rail', value: 'Honkai: Star Rail' },
              { name: 'Genshin Impact', value: 'Genshin Impact' },
              { name: 'Wuthering Waves', value: 'Wuthering Waves' },
              { name: 'Valorant', value: 'Valorant' },
              { name: 'Zenless Zone Zero', value: 'Zenless Zone Zero' },
              { name: 'Minecraft SMP', value: 'Minecraft SMP' }
            )
        )
        .addStringOption((o) => o.setName('uid').setDescription('Your UID / Handle').setRequired(true))
        .addStringOption((o) => o.setName('region').setDescription('Server / Region (e.g. Asia)').setRequired(true))
        .addStringOption((o) => o.setName('main').setDescription('Main character or role').setRequired(false))
        .addBooleanOption((o) => o.setName('lfg').setDescription('Mark as Looking For Group').setRequired(false))
        .addStringOption((o) => o.setName('note').setDescription('Co-op note').setRequired(false))
    )
    .addSubcommand((sub) =>
      sub
        .setName('list')
        .setDescription('Show linked UIDs for a game.')
        .addStringOption((o) => o.setName('game').setDescription('Optional game filter').setRequired(false))
    ),

  new SlashCommandBuilder()
    .setName('god')
    .setDescription('Inspect the Amphoreus GOD Staff Pantheon')
    .addSubcommand((sub) =>
      sub.setName('roster').setDescription('Show Primodial, Titan, Olimpus, and Demigod hierarchy.')
    ),

  new SlashCommandBuilder()
    .setName('xp')
    .setDescription('GOD-only XP adjustments')
    .addSubcommand((sub) =>
      sub
        .setName('grant')
        .setDescription('Grant or deduct Oracle XP for a member.')
        .addUserOption((o) => o.setName('member').setDescription('Target member').setRequired(true))
        .addIntegerOption((o) => o.setName('amount').setDescription('XP amount (can be negative)').setRequired(true))
        .addStringOption((o) =>
          o
            .setName('division')
            .setDescription('Apply to Combined, Chat, or Voice')
            .setRequired(false)
            .addChoices(
              { name: 'Both (Split)', value: 'both' },
              { name: 'Chat XP', value: 'chat' },
              { name: 'Voice XP', value: 'voice' }
            )
        )
    ),

  new SlashCommandBuilder()
    .setName('sync-guild')
    .setDescription('GOD (Primodial/Titan): Refresh all member Discord avatars and GOD hierarchy into Firebase.'),

  new SlashCommandBuilder()
    .setName('title')
    .setDescription('Title System: Buat, berikan (GOD), pasang, atau lihat daftar Title')
    .addSubcommand((sub) =>
      sub
        .setName('create')
        .setDescription('GOD Only: Buat Title kustom baru ke katalog Firebase.')
        .addStringOption((o) => o.setName('name').setDescription('Nama Title').setRequired(true))
        .addStringOption((o) => o.setName('description').setDescription('Deskripsi Title').setRequired(true))
        .addStringOption((o) =>
          o
            .setName('rarity')
            .setDescription('Tingkat Rarity')
            .setRequired(false)
            .addChoices(
              { name: 'Celestial', value: 'Celestial' },
              { name: 'Mythic', value: 'Mythic' },
              { name: 'Radiant', value: 'Radiant' },
              { name: 'Oathbound', value: 'Oathbound' },
              { name: 'Abyssal', value: 'Abyssal' }
            )
        )
    )
    .addSubcommand((sub) =>
      sub
        .setName('grant')
        .setDescription('GOD Only: Berikan Title kepada seorang citizen.')
        .addUserOption((o) => o.setName('member').setDescription('Target member').setRequired(true))
        .addStringOption((o) => o.setName('title_name').setDescription('Nama atau ID Title').setRequired(true))
    )
    .addSubcommand((sub) =>
      sub
        .setName('equip')
        .setDescription('Pasang salah satu Title yang sudah Anda miliki di Profile.')
        .addStringOption((o) => o.setName('title_name').setDescription('Nama atau ID Title').setRequired(true))
    )
    .addSubcommand((sub) => sub.setName('list').setDescription('Lihat katalog Title realm dan Title yang Anda miliki.')),

  new SlashCommandBuilder()
    .setName('guild')
    .setDescription('Adventurer Guild: Registrasi member baru manusia, pilih Ras & Class, Coins & Quest.')
    .addSubcommand((sub) =>
      sub
        .setName('register')
        .setDescription('Daftar resmi ke Adventurer Guild dan pilih Ras + Class (khusus manusia).')
        .addStringOption((o) =>
          o
            .setName('race')
            .setDescription('Pilih Ras Asal Amphoreus')
            .setRequired(true)
            .addChoices(
              { name: 'Okheman', value: 'Okheman' },
              { name: 'Chrysos Kin', value: 'Chrysos Kin' },
              { name: 'Castrum Born', value: 'Castrum Born' },
              { name: 'Nymphkin', value: 'Nymphkin' },
              { name: 'Aetherborn', value: 'Aetherborn' }
            )
        )
        .addStringOption((o) =>
          o
            .setName('class')
            .setDescription('Pilih Specialization Class')
            .setRequired(true)
            .addChoices(
              { name: 'Vanguard', value: 'Vanguard' },
              { name: 'Scholar', value: 'Scholar' },
              { name: 'Starweaver', value: 'Starweaver' },
              { name: 'Warden', value: 'Warden' },
              { name: 'Shadowblade', value: 'Shadowblade' }
            )
        )
        .addStringOption((o) => o.setName('motto').setDescription('Motto petualangan').setRequired(false))
    )
    .addSubcommand((sub) =>
      sub
        .setName('status')
        .setDescription('Lihat Adventurer Guild card, Rank F-SSS, Coins, progres Quest & akses fitur.')
        .addUserOption((o) => o.setName('member').setDescription('Target citizen').setRequired(false))
    )
    .addSubcommand((sub) =>
      sub
        .setName('request-rank')
        .setDescription('Ajukan verifikasi promosi Rank (F -> SSS) kepada Dewan GOD berdasarkan aktivitas Anda.')
    )
    .addSubcommand((sub) =>
      sub
        .setName('promote')
        .setDescription('GOD Only: Verifikasi aktivitas & promosikan Rank Adventurer Human (F - SSS).')
        .addUserOption((o) => o.setName('member').setDescription('Target Adventurer Human').setRequired(true))
        .addStringOption((o) =>
          o
            .setName('rank')
            .setDescription('Rank tujuan (F - SSS)')
            .setRequired(true)
            .addChoices(
              { name: 'Rank F (New Human)', value: 'F' },
              { name: 'Rank E', value: 'E' },
              { name: 'Rank D', value: 'D' },
              { name: 'Rank C', value: 'C' },
              { name: 'Rank B', value: 'B' },
              { name: 'Rank A', value: 'A' },
              { name: 'Rank S', value: 'S' },
              { name: 'Rank SS', value: 'SS' },
              { name: 'Rank SSS', value: 'SSS' }
            )
        )
        .addStringOption((o) => o.setName('note').setDescription('Catatan verifikasi aktivitas GOD').setRequired(false))
    ),

  new SlashCommandBuilder()
    .setName('reputation')
    .setDescription('Reputation System: Cek Reputasi, Commend (+Rep) atau Judgement (-Rep) oleh GOD.')
    .addSubcommand((sub) =>
      sub
        .setName('view')
        .setDescription('Lihat skor Reputasi, status Judged / Sanctified, dan fitur yang terbuka.')
        .addUserOption((o) => o.setName('member').setDescription('Target citizen').setRequired(false))
    )
    .addSubcommand((sub) =>
      sub
        .setName('commend')
        .setDescription('GOD Only: Berikan penghargaan Reputasi (+) ke member.')
        .addUserOption((o) => o.setName('member').setDescription('Target member').setRequired(true))
        .addIntegerOption((o) => o.setName('amount').setDescription('Jumlah +Reputasi (1..500)').setRequired(true))
        .addStringOption((o) => o.setName('reason').setDescription('Alasan penghargaan').setRequired(true))
    )
    .addSubcommand((sub) =>
      sub
        .setName('judge')
        .setDescription('GOD Only: Jatuhkan Judgement (-Reputasi) untuk memblokir Sanctum & buka Dark Features.')
        .addUserOption((o) => o.setName('member').setDescription('Target member').setRequired(true))
        .addIntegerOption((o) => o.setName('amount').setDescription('Pengurangan Reputasi (1..500)').setRequired(true))
        .addStringOption((o) => o.setName('reason').setDescription('Alasan Judgement Dewan').setRequired(true))
    ),

  new SlashCommandBuilder()
    .setName('help')
    .setDescription('List all Amphoreus Universe bot commands and GOD permissions.'),
];

function ensureConnectedReply(interaction) {
  const cfg = getBotConfig();
  if (!cfg.connected) {
    return 'Bot is currently **disconnected** from the website bridge. A Primodial or Titan GOD must run `/connect` first.';
  }
  if (cfg.activeGuildId && interaction.guildId && cfg.activeGuildId !== interaction.guildId) {
    return `Bot is currently bound to **${cfg.activeGuildName}**. A Primodial or Titan GOD can run \`/connect\` here to switch servers.`;
  }
  return null;
}

export async function handleSlashCommand(interaction) {
  const { commandName } = interaction;
  const cfg = getBotConfig();
  const siteUrl = getSiteUrl();
  const subcommandName = interaction.options.getSubcommand(false);
  const isGuildRegisterCommand = commandName === 'guild' && subcommandName === 'register';

  if (!isGuildRegisterCommand) {
    const { registered } = await ensureUserGuildRegistered(interaction.user.id);
    if (!registered) {
      await interaction.reply(
        buildGuildRegistrationRequiredPayload({
          siteUrl,
          commandName: subcommandName ? `${commandName} ${subcommandName}` : commandName,
          buildWebLinkRow,
          applyEmbedSiteMeta,
        })
      );
      return;
    }
  }

  if (interaction.guild) {
    const invokerTier = resolveGodTierFromMember(interaction.member, cfg.roles);
    trackLifecycleMetric({
      field: 'commandsRun',
      type: 'command',
      actor: interaction.member?.displayName || interaction.user.username,
      tier: invokerTier,
      detail: `Menjalankan slash command /${commandName}`,
      metric: `/${commandName}`,
    });
  }

  // ---------------- /connect (High GOD) ----------------
  if (commandName === 'connect') {
    if (!interaction.guild) {
      await interaction.reply({ content: 'Run `/connect` inside a Discord server.', ephemeral: true });
      return;
    }
    if (!isHighGodMember(interaction.member, cfg.roles)) {
      await interaction.reply({
        content: 'Access denied. Only **Primodial** or **Titan** GOD orders can run `/connect`.',
        ephemeral: true,
      });
      return;
    }

    await interaction.deferReply();
    await updateBotConfig({
      connected: true,
      activeGuildId: interaction.guild.id,
      activeGuildName: interaction.guild.name,
      updatedBy: interaction.member.displayName || interaction.user.username,
    });

    const res = await syncGuildProfiles(interaction.client, interaction.guild);
    await publishStatusHeartbeat(interaction.client);
    await publishBotLog(
      interaction.client,
      'Server Connected (/connect)',
      `Connected **${interaction.guild.name}** by <@${interaction.user.id}>. Synced **${res.syncedMembers}** avatars & **${res.syncedGods}** GODs.`
    );

    const publicSiteUrl = getPublicSiteUrl();
    const embed = new EmbedBuilder()
      .setColor(0x48c78e)
      .setTitle(`Connected: ${interaction.guild.name}`)
      .setDescription(
        `Server binding is active and the latest Discord member avatars, leaderboard profiles, channels, roles, and GOD hierarchy have been synced to Firebase Firestore.${!publicSiteUrl ? `\n\n**Local Portal:** ${siteUrl}` : ''}`
      )
      .addFields(
        { name: 'Members & Avatars Synced', value: String(res.syncedMembers), inline: true },
        { name: 'GOD Stewards Synced', value: String(res.syncedGods), inline: true },
        { name: 'Channels / Roles Indexed', value: `${res.channelsCount} ch / ${res.rolesCount} roles`, inline: true }
      )
      .setTimestamp();

    applyEmbedSiteMeta(embed, 'Configure channels & multipliers anytime in Admin Dashboard -> Bot Settings', {
      pagePath: '',
      withThumbnail: true,
    });

    const row = buildWebLinkRow([
      { label: 'Open Website', pagePath: '' },
      { label: 'Bot Settings (Admin)', pagePath: 'admin' },
    ]);

    await interaction.editReply({ embeds: [embed], ...(row ? { components: [row] } : {}) });
    return;
  }

  // ---------------- /disconnect (High GOD) ----------------
  if (commandName === 'disconnect') {
    if (!interaction.guild) {
      await interaction.reply({ content: 'Run `/disconnect` inside a Discord server.', ephemeral: true });
      return;
    }
    if (!isHighGodMember(interaction.member, cfg.roles)) {
      await interaction.reply({
        content: 'Access denied. Only **Primodial** or **Titan** GOD orders can run `/disconnect`.',
        ephemeral: true,
      });
      return;
    }

    await interaction.deferReply();
    await updateBotConfig({
      connected: false,
      updatedBy: interaction.member.displayName || interaction.user.username,
    });
    await publishStatusHeartbeat(interaction.client);
    await publishBotLog(
      interaction.client,
      'Server Disconnected (/disconnect)',
      `Disconnected **${interaction.guild.name}** by <@${interaction.user.id}>.`
    );

    const embed = new EmbedBuilder()
      .setColor(0xe66e5e)
      .setTitle(`Disconnected: ${interaction.guild.name}`)
      .setDescription(
        'The website bridge, XP tracking, and automatic outbox dispatches for this server have been paused. Run `/connect` anytime to reconnect.'
      )
      .setTimestamp();

    applyEmbedSiteMeta(embed, 'Amphoreus Oracle Bridge', { pagePath: null });

    await interaction.editReply({ embeds: [embed] });
    return;
  }

  // ---------------- /web (Public) ----------------
  if (commandName === 'web') {
    const page = interaction.options.getString('page') || 'home';
    const pageMeta = WEB_PAGES.find((p) => p.value === page) || WEB_PAGES[0];
    const targetPath = page === 'home' ? '' : page;
    const targetUrl = page === 'home' ? siteUrl : `${siteUrl}/#/${page}`;

    const embed = new EmbedBuilder()
      .setColor(0x6aa6e8)
      .setTitle(`Amphoreus Universe | ${pageMeta.name}`)
      .setDescription(
        `Access the live community portal synchronized with **${cfg.activeGuildName || 'Amphoreus Universe'}**.\n\n**Status:** ${cfg.connected ? 'Connected Live' : 'Disconnected'}\n**Direct Link:** ${targetUrl}`
      )
      .setTimestamp();

    applyEmbedSiteMeta(embed, 'Amphoreus Community Portal', {
      pagePath: targetPath,
      withThumbnail: true,
    });

    const row = buildWebLinkRow([
      { label: `Open ${pageMeta.name}`, pagePath: targetPath },
      { label: 'Leaderboard', pagePath: 'leaderboard' },
      { label: 'My Profile', pagePath: 'profile' },
    ]);

    await interaction.reply({ embeds: [embed], ...(row ? { components: [row] } : {}) });
    return;
  }

  // ---------------- /help (Public) ----------------
  if (commandName === 'help') {
    const embed = new EmbedBuilder()
      .setColor(0xd9ae5f)
      .setTitle('Amphoreus Oracle Command Directory')
      .addFields(
        {
          name: 'Citizen Commands (Everyone)',
          value: [
            '`/leaderboard [division]` — Combined, Chat, or Voice standings',
            '`/profile [member]` — Full stats, Title, Reputasi, Coins & ranks',
            '`/guild register` & `/guild status` — Daftar & cek Adventurer Guild',
            '`/title equip` & `/title list` — Pasang / lihat Title Anda',
            '`/reputation view [member]` — Cek Sanctum vs Dark Veil access',
            '`/rank [member]` — Quick level & XP summary',
            '`/web [page]` — Open website pages directly',
            '`/gallery create` — Submit artwork/screenshot to Galery',
            '`/game link` & `/game list` — Link or browse game UIDs',
            '`/god roster` — View Primodial, Titan, Olimpus & Demigod orders',
          ].join('\n'),
        },
        {
          name: 'GOD Stewardship Commands (GOD Roles Only)',
          value: [
            '`/title create` & `/title grant` — Buat & berikan Title ke member',
            '`/reputation commend` & `/reputation judge` — Penghargaan / Judgement',
            '`/event create` — Create community event with RSVP button',
            '`/agenda create` — Add weekly schedule entry',
            '`/announcement create` — Publish official decree to website & Discord',
            '`/xp grant` — Grant/deduct Chat, Voice, or Both XP',
          ].join('\n'),
        },
        {
          name: 'High GOD Infrastructure Commands (Primodial & Titan)',
          value: [
            '`/connect` — Bind server, pull all Discord avatars, roles, & channels',
            '`/disconnect` — Pause server bridge & XP sync',
            '`/sync-guild` — Refresh server member avatars & GOD roster',
            '`/botconfig view|set` — Inspect or edit live bot settings',
          ].join('\n'),
        }
      );

    applyEmbedSiteMeta(embed, 'All bot settings can also be edited in Website Admin Dashboard -> Bot Settings', {
      pagePath: '',
      withThumbnail: true,
    });

    await interaction.reply({ embeds: [embed], ephemeral: true });
    return;
  }

  // ---------------- /botconfig (High GOD) ----------------
  if (commandName === 'botconfig') {
    if (!isHighGodMember(interaction.member, cfg.roles)) {
      await interaction.reply({
        content: 'Access denied. Only **Primodial** or **Titan** GOD orders can manage `/botconfig`.',
        ephemeral: true,
      });
      return;
    }

    const sub = interaction.options.getSubcommand();
    if (sub === 'view') {
      const embed = new EmbedBuilder()
        .setColor(0xd9ae5f)
        .setTitle('Live Amphoreus Bot Configuration')
        .addFields(
          { name: 'Connected', value: cfg.connected ? 'Yes' : 'No', inline: true },
          { name: 'Active Server', value: `${cfg.activeGuildName || 'Unbound'} (${cfg.activeGuildId || 'None'})`, inline: true },
          { name: 'XP Multiplier', value: `${cfg.xpMultiplier}x (${cfg.xpEnabled ? 'Active' : 'Paused'})`, inline: true },
          { name: 'Website URL', value: siteUrl, inline: false },
          {
            name: 'Channel Bindings',
            value: [
              `Announcements: ${getChannelId('announcements') ? `<#${getChannelId('announcements')}>` : 'Not set'}`,
              `Events: ${getChannelId('events') ? `<#${getChannelId('events')}>` : 'Not set'}`,
              `Agenda: ${getChannelId('agenda') ? `<#${getChannelId('agenda')}>` : 'Not set'}`,
              `Galery: ${getChannelId('gallery') ? `<#${getChannelId('gallery')}>` : 'Not set'}`,
              `Welcome: ${getChannelId('welcome') ? `<#${getChannelId('welcome')}>` : 'Not set'} (${cfg.welcomeBotMode || 'detect_and_tag'})`,
              `Goodbye: ${getChannelId('goodbye') ? `<#${getChannelId('goodbye')}>` : 'Not set'} (${cfg.goodbyeBotMode || 'ignore_bots'})`,
              `Boost Highlight: ${getChannelId('boostHighlight') ? `<#${getChannelId('boostHighlight')}>` : 'Not set'}`,
            ].join('\n'),
          }
        )
        .setFooter({ text: 'Editable from Website Admin Dashboard -> Bot Settings' });

      await interaction.reply({ embeds: [embed], ephemeral: true });
      return;
    }

    if (sub === 'set') {
      await interaction.deferReply({ ephemeral: true });
      const patch = {};
      const channelPatch = {};

      const mult = interaction.options.getNumber('xp_multiplier');
      const xpEnabled = interaction.options.getBoolean('xp_enabled');
      const presence = interaction.options.getString('presence');
      const webUrl = interaction.options.getString('website_url');
      const welcomeEnabled = interaction.options.getBoolean('welcome_enabled');
      const goodbyeEnabled = interaction.options.getBoolean('goodbye_enabled');
      const boostEnabled = interaction.options.getBoolean('boost_enabled');

      const chAnn = interaction.options.getChannel('announcements_channel');
      const chEvt = interaction.options.getChannel('events_channel');
      const chAgd = interaction.options.getChannel('agenda_channel');
      const chGal = interaction.options.getChannel('gallery_channel');
      const chWel = interaction.options.getChannel('welcome_channel');
      const chBye = interaction.options.getChannel('goodbye_channel');
      const chBoost = interaction.options.getChannel('boost_channel');

      if (mult !== null) patch.xpMultiplier = mult;
      if (xpEnabled !== null) patch.xpEnabled = xpEnabled;
      if (presence !== null) patch.botPresenceText = presence;
      if (webUrl !== null) patch.websiteUrl = webUrl;
      if (welcomeEnabled !== null) patch.welcomeMessageEnabled = welcomeEnabled;
      if (goodbyeEnabled !== null) patch.goodbyeMessageEnabled = goodbyeEnabled;
      if (boostEnabled !== null) patch.boostHighlightEnabled = boostEnabled;

      if (chAnn) channelPatch.announcements = chAnn.id;
      if (chEvt) channelPatch.events = chEvt.id;
      if (chAgd) channelPatch.agenda = chAgd.id;
      if (chGal) channelPatch.gallery = chGal.id;
      if (chWel) channelPatch.welcome = chWel.id;
      if (chBye) channelPatch.goodbye = chBye.id;
      if (chBoost) channelPatch.boostHighlight = chBoost.id;
      if (Object.keys(channelPatch).length > 0) patch.channels = channelPatch;

      patch.updatedBy = interaction.member.displayName || interaction.user.username;
      const updated = await updateBotConfig(patch);

      await interaction.editReply(
        `Bot configuration saved to Firestore! Multiplier: **${updated.xpMultiplier}x**, XP Engine: **${updated.xpEnabled ? 'Active' : 'Paused'}**. Synced with Website Admin Dashboard.`
      );
      return;
    }
  }

  // Check active server connection for remaining data-bound commands
  const blockMsg = ensureConnectedReply(interaction);
  if (blockMsg && !['god', 'sync-guild'].includes(commandName)) {
    await interaction.reply({ content: blockMsg, ephemeral: true });
    return;
  }

  // ---------------- /leaderboard (Public, 3 Divisions) ----------------
  if (commandName === 'leaderboard') {
    const division = interaction.options.getString('division') || 'both';
    const orderField = division === 'chat' ? 'chatXp' : division === 'voice' ? 'voiceXp' : 'xp';
    await interaction.deferReply();

    const snap = await db.collection('leaderboard').orderBy(orderField, 'desc').limit(10).get();
    if (snap.empty) {
      await interaction.editReply('No leaderboard entries found in Firebase yet.');
      return;
    }

    const lines = snap.docs.map((docSnap, idx) => {
      const m = docSnap.data();
      const score =
        division === 'chat'
          ? `${(m.chatXp || 0).toLocaleString()} Chat XP (${(m.messages || 0).toLocaleString()} msgs)`
          : division === 'voice'
            ? `${(m.voiceXp || 0).toLocaleString()} Voice XP (${Math.floor((m.voiceMinutes || 0) / 60)}h ${(m.voiceMinutes || 0) % 60}m)`
            : `${(m.xp || 0).toLocaleString()} XP`;
      return `\`#${String(idx + 1).padStart(2, '0')}\` **${m.displayName}** (${m.tier || 'Mortal'}) — \`${score}\` · LV.${m.level || 1}`;
    });

    const titleSuffix = division === 'chat' ? 'Chat Division' : division === 'voice' ? 'Voice Division' : 'Combined (Keduanya)';
    const embed = new EmbedBuilder()
      .setColor(0xd9ae5f)
      .setTitle(`Amphoreus Leaderboard (${titleSuffix})`)
      .setDescription(lines.join('\n'))
      .setTimestamp();

    applyEmbedSiteMeta(embed, 'Synced in real time with Firebase Firestore', {
      pagePath: 'leaderboard',
      withThumbnail: true,
    });

    const row = buildWebLinkRow([{ label: 'Open Web Leaderboard', pagePath: 'leaderboard' }]);

    await interaction.editReply({ embeds: [embed], ...(row ? { components: [row] } : {}) });
    return;
  }

  // ---------------- /profile (Public) ----------------
  if (commandName === 'profile') {
    const targetUser = interaction.options.getUser('member') || interaction.user;
    await interaction.deferReply();

    const targetMember = interaction.guild
      ? await interaction.guild.members.fetch(targetUser.id).catch(() => null)
      : null;
    const allSnap = await db.collection('leaderboard').get();
    const allRows = allSnap.docs.map((d) => {
      const data = d.data();
      const chatXp = data.chatXp ?? Math.round((data.xp || 0) * 0.56);
      const voiceXp = data.voiceXp ?? Math.max(0, (data.xp || 0) - chatXp);
      return { ...data, chatXp, voiceXp, xp: data.xp ?? chatXp + voiceXp };
    });

    const byCombined = [...allRows].sort((a, b) => (b.xp || 0) - (a.xp || 0));
    const byChat = [...allRows].sort((a, b) => (b.chatXp || 0) - (a.chatXp || 0));
    const byVoice = [...allRows].sort((a, b) => (b.voiceXp || 0) - (a.voiceXp || 0));

    const combinedIdx = byCombined.findIndex((r) => r.discordId === targetUser.id);
    const chatIdx = byChat.findIndex((r) => r.discordId === targetUser.id);
    const voiceIdx = byVoice.findIndex((r) => r.discordId === targetUser.id);
    const record = combinedIdx >= 0 ? byCombined[combinedIdx] : null;

    const gamesSnap = await db.collection('gamesConnections').where('discordId', '==', targetUser.id).get();
    const advSnap = await db.collection('adventurers').doc(targetUser.id).get();
    const advData = advSnap.exists ? advSnap.data() : null;
    let equippedTitleName = 'Belum Dipasang';
    if (record?.equippedTitleId) {
      const ttlSnap = await db.collection('titles').doc(record.equippedTitleId).get();
      if (ttlSnap.exists) equippedTitleName = `${ttlSnap.data().name} (${ttlSnap.data().rarity})`;
    }
    const avatar = getMemberAvatarUrl(targetMember, targetUser) || record?.avatar;
    const safeAvatar = filterPublicUrl(avatar);
    const tier = targetMember ? resolveGodTierFromMember(targetMember, cfg.roles) : record?.tier || 'Mortal';
    const voiceMin = record?.voiceMinutes || 0;

    const embed = new EmbedBuilder()
      .setColor((record?.reputation ?? 0) <= -200 ? 0x992b3b : 0x6aa6e8)
      .setAuthor({
        name: record?.displayName || targetMember?.displayName || targetUser.globalName || targetUser.username,
        ...(safeAvatar ? { iconURL: safeAvatar } : {}),
      })
      .setDescription(record?.bio || 'Citizen of Amphoreus Universe.')
      .addFields(
        { name: 'GOD Order', value: tier, inline: true },
        { name: 'Equipped Title', value: equippedTitleName, inline: true },
        { name: 'Reputation', value: getBotReputationLabel(record?.reputation ?? 0), inline: true },
        { name: 'Level', value: `LV.${record?.level || 1}`, inline: true },
        { name: 'Total Points', value: `${(record?.xp || 0).toLocaleString()} XP`, inline: true },
        { name: 'Guild & Coins', value: `${advData ? `${advData.guildRace || 'Okheman'} · ${advData.guildClass}` : 'Unregistered'} (${(record?.coins ?? 250).toLocaleString()} Coins)`, inline: true },
        { name: 'Combined Rank', value: combinedIdx >= 0 ? `#${combinedIdx + 1}` : 'Unranked', inline: true },
        { name: 'Chat Rank', value: chatIdx >= 0 ? `#${chatIdx + 1}` : 'Unranked', inline: true },
        { name: 'Voice Rank', value: voiceIdx >= 0 ? `#${voiceIdx + 1}` : 'Unranked', inline: true },
        { name: 'Total Chat', value: `${(record?.messages || 0).toLocaleString()} msgs (${(record?.chatXp || 0).toLocaleString()} XP)`, inline: true },
        { name: 'Total Voice', value: `${Math.floor(voiceMin / 60)}h ${voiceMin % 60}m (${(record?.voiceXp || 0).toLocaleString()} XP)`, inline: true },
        { name: 'Linked Games', value: String(gamesSnap.size), inline: true }
      )
      .setTimestamp();

    if (safeAvatar) {
      embed.setThumbnail(safeAvatar);
    }
    applyEmbedSiteMeta(embed, 'Amphoreus Citizen Profile', { pagePath: 'profile' });

    const row = buildWebLinkRow([
      { label: 'Open Profile Page', pagePath: 'profile' },
      { label: 'Adventurer Guild', pagePath: 'guild' },
      { label: 'Leaderboard', pagePath: 'leaderboard' },
    ]);

    await interaction.editReply({ embeds: [embed], ...(row ? { components: [row] } : {}) });
    return;
  }

  // ---------------- /rank (Public) ----------------
  if (commandName === 'rank') {
    const targetUser = interaction.options.getUser('member') || interaction.user;
    await interaction.deferReply();

    const docSnap = await db.collection('leaderboard').doc(targetUser.id).get();
    const data = docSnap.exists ? docSnap.data() : null;
    if (!data) {
      await interaction.editReply(`${targetUser.username} does not have tracked Oracle XP yet. Chat or join voice!`);
      return;
    }

    const safeAvatar = filterPublicUrl(data.avatar || targetUser.displayAvatarURL({ size: 256, extension: 'png' }));
    const embed = new EmbedBuilder()
      .setColor(0xd9ae5f)
      .setAuthor({ name: data.displayName, ...(safeAvatar ? { iconURL: safeAvatar } : {}) })
      .addFields(
        { name: 'GOD Order', value: data.tier || 'Mortal', inline: true },
        { name: 'Level', value: `LV.${data.level || 1}`, inline: true },
        { name: 'Total Points', value: `${(data.xp || 0).toLocaleString()} XP`, inline: true },
        { name: 'Chat Points', value: `${(data.chatXp || 0).toLocaleString()} XP (${data.messages || 0} msgs)`, inline: true },
        { name: 'Voice Points', value: `${(data.voiceXp || 0).toLocaleString()} XP (${Math.floor((data.voiceMinutes || 0) / 60)}h ${(data.voiceMinutes || 0) % 60}m)`, inline: true }
      )
      .setTimestamp();

    if (safeAvatar) {
      embed.setThumbnail(safeAvatar);
    }
    applyEmbedSiteMeta(embed, null, { pagePath: 'profile' });

    await interaction.editReply({ embeds: [embed] });
    return;
  }

  // ---------------- /event create (GOD Only) ----------------
  if (commandName === 'event') {
    if (!isGodMember(interaction.member, cfg.roles)) {
      await interaction.reply({ content: 'Only GOD orders (Primodial, Titan, Olimpus, Demigod) may create events.', ephemeral: true });
      return;
    }
    await interaction.deferReply();

    const hostTier = resolveGodTierFromMember(interaction.member, cfg.roles);
    const id = `evt-${Date.now()}`;
    const eventDoc = {
      id,
      title: interaction.options.getString('title', true),
      description: interaction.options.getString('description', true),
      game: interaction.options.getString('game', true),
      category: interaction.options.getString('category', true),
      startsAt: interaction.options.getString('starts_at', true),
      channelName: interaction.options.getString('channel') || `#${interaction.channel?.name || 'events'}`,
      location: `Discord ${interaction.options.getString('channel') || `#${interaction.channel?.name || 'events'}`}`,
      hostName: interaction.member.displayName || interaction.user.username,
      hostTier,
      imageUrl:
        interaction.options.getString('image_url') ||
        'https://images.unsplash.com/photo-1518709268805-4e9042af9f23?auto=format&fit=crop&w=1400&q=80',
      maxParticipants: interaction.options.getInteger('max_slots') || 50,
      attendees: [],
      status: 'upcoming',
      reward: interaction.options.getString('reward') || 'Community Laurel & XP',
      createdAt: new Date().toISOString(),
      _serverSyncedAt: FieldValue.serverTimestamp(),
    };

    await db.collection('events').doc(id).set(eventDoc);

    const targetChannelId = getChannelId('events');
    const payload = {
      embeds: [buildEventEmbed(eventDoc)],
      components: [buildEventRsvpRow(id)],
    };

    if (targetChannelId && targetChannelId !== interaction.channelId) {
      const ch = await interaction.client.channels.fetch(targetChannelId).catch(() => null);
      if (ch && ch.isTextBased()) await ch.send(payload);
    }

    await interaction.editReply({ content: 'Event published to Firebase & website!', ...payload });
    return;
  }

  // ---------------- /agenda create (GOD Only) ----------------
  if (commandName === 'agenda') {
    if (!isGodMember(interaction.member, cfg.roles)) {
      await interaction.reply({ content: 'Only GOD orders may create agenda slots.', ephemeral: true });
      return;
    }
    await interaction.deferReply();

    const id = `agd-${Date.now()}`;
    const slot = {
      id,
      title: interaction.options.getString('title', true),
      dayLabel: interaction.options.getString('day_label', true),
      dateISO: interaction.options.getString('date_iso', true),
      timeRange: interaction.options.getString('time_range', true),
      channelName: interaction.options.getString('channel', true),
      category: interaction.options.getString('category', true),
      description: interaction.options.getString('description') || '',
      hostName: interaction.member.displayName || interaction.user.username,
      hostTier: resolveGodTierFromMember(interaction.member, cfg.roles),
      status: 'upcoming',
      createdAt: new Date().toISOString(),
      _serverSyncedAt: FieldValue.serverTimestamp(),
    };

    await db.collection('agenda').doc(id).set(slot);
    const embed = buildAgendaEmbed(slot);

    const targetChannelId = getChannelId('agenda');
    if (targetChannelId && targetChannelId !== interaction.channelId) {
      const ch = await interaction.client.channels.fetch(targetChannelId).catch(() => null);
      if (ch && ch.isTextBased()) await ch.send({ embeds: [embed] });
    }

    await interaction.editReply({ content: 'Agenda slot added to Firebase & website!', embeds: [embed] });
    return;
  }

  // ---------------- /announcement create (GOD Only) ----------------
  if (commandName === 'announcement') {
    if (!isGodMember(interaction.member, cfg.roles)) {
      await interaction.reply({ content: 'Only GOD orders may issue announcements.', ephemeral: true });
      return;
    }
    await interaction.deferReply();

    const id = `ann-${Date.now()}`;
    const pingRole = interaction.options.getRole('ping_role');
    const ann = {
      id,
      title: interaction.options.getString('title', true),
      body: interaction.options.getString('body', true),
      category: interaction.options.getString('category') || 'Decree',
      priority: interaction.options.getBoolean('pinned') ? 'pinned' : 'normal',
      authorName: interaction.member.displayName || interaction.user.username,
      authorTier: resolveGodTierFromMember(interaction.member, cfg.roles),
      authorAvatar: getMemberAvatarUrl(interaction.member, interaction.user),
      tags: ['Discord', 'GOD Dispatch'],
      createdAt: new Date().toISOString(),
      _serverSyncedAt: FieldValue.serverTimestamp(),
    };

    await db.collection('announcements').doc(id).set(ann);
    const embed = buildAnnouncementEmbed(ann);

    const targetChannelId = getChannelId('announcements');
    if (targetChannelId && targetChannelId !== interaction.channelId) {
      const ch = await interaction.client.channels.fetch(targetChannelId).catch(() => null);
      if (ch && ch.isTextBased()) {
        await ch.send({ content: pingRole ? `<@&${pingRole.id}>` : undefined, embeds: [embed] });
      }
    }

    await interaction.editReply({
      content: pingRole ? `<@&${pingRole.id}> Announcement synced to website!` : 'Announcement synced to website!',
      embeds: [embed],
    });
    return;
  }

  // ---------------- /gallery create (Public) ----------------
  if (commandName === 'gallery') {
    await interaction.deferReply();

    const attachment = interaction.options.getAttachment('image');
    const url = attachment?.url || interaction.options.getString('image_url');
    if (!url) {
      await interaction.editReply('Please provide either an uploaded `image` attachment or an `image_url`.');
      return;
    }

    const id = `gal-${Date.now()}`;
    const plate = {
      id,
      title: interaction.options.getString('title', true),
      category: interaction.options.getString('category', true),
      imageUrl: url,
      caption: interaction.options.getString('caption') || '',
      artistName: interaction.member?.displayName || interaction.user.username,
      artistHandle: `@${interaction.user.username}`,
      artistTier: resolveGodTierFromMember(interaction.member, cfg.roles),
      likes: 0,
      likedBy: [],
      createdAt: new Date().toISOString(),
      _serverSyncedAt: FieldValue.serverTimestamp(),
    };

    await db.collection('gallery').doc(id).set(plate);
    const embed = buildGalleryEmbed(plate);

    const targetChannelId = getChannelId('gallery');
    if (targetChannelId && targetChannelId !== interaction.channelId) {
      const ch = await interaction.client.channels.fetch(targetChannelId).catch(() => null);
      if (ch && ch.isTextBased()) await ch.send({ embeds: [embed] });
    }

    await interaction.editReply({ content: 'Galery plate published to Firebase & website!', embeds: [embed] });
    return;
  }

  // ---------------- /game link & list (Public) ----------------
  if (commandName === 'game') {
    const sub = interaction.options.getSubcommand();
    await interaction.deferReply({ ephemeral: sub === 'link' });

    if (sub === 'link') {
      const game = interaction.options.getString('game', true);
      const uid = interaction.options.getString('uid', true);
      const docId = `${interaction.user.id}-${game.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`;

      const payload = {
        id: docId,
        discordId: interaction.user.id,
        username: interaction.user.username,
        avatar: getMemberAvatarUrl(interaction.member, interaction.user),
        tier: resolveGodTierFromMember(interaction.member, cfg.roles),
        game,
        uid,
        serverRegion: interaction.options.getString('region', true),
        roleOrMain: interaction.options.getString('main') || '',
        lookingForGroup: interaction.options.getBoolean('lfg') ?? true,
        note: interaction.options.getString('note') || '',
        updatedAt: new Date().toISOString(),
        _serverSyncedAt: FieldValue.serverTimestamp(),
      };

      await db.collection('gamesConnections').doc(docId).set(payload, { merge: true });
      await interaction.editReply(`Linked **${game}** UID \`${uid}\` to the website Games Connection page!`);
      return;
    }

    if (sub === 'list') {
      const gameFilter = interaction.options.getString('game');
      const snap = await db.collection('gamesConnections').limit(15).get();
      const rows = snap.docs
        .map((d) => d.data())
        .filter((r) => !gameFilter || r.game.toLowerCase().includes(gameFilter.toLowerCase()));

      if (rows.length === 0) {
        await interaction.editReply('No linked game accounts found for that query.');
        return;
      }

      const text = rows
        .map((r) => `• **${r.game}** (${r.serverRegion}) — \`${r.uid}\` · @${r.username}${r.lookingForGroup ? ' `[LFG]`' : ''}`)
        .join('\n');

      const embed = new EmbedBuilder()
        .setColor(0xd9ae5f)
        .setTitle('Amphoreus Games Connection')
        .setDescription(text);

      applyEmbedSiteMeta(embed, null, { pagePath: 'games-connection' });

      await interaction.editReply({ embeds: [embed] });
      return;
    }
  }

  // ---------------- /god roster (Public) ----------------
  if (commandName === 'god') {
    await interaction.deferReply();
    const snap = await db.collection('staff').get();
    const allGods = snap.docs.map((d) => d.data());

    const sections = GOD_TIERS.map((tier) => {
      const list = allGods.filter((g) => g.tier === tier);
      const body = list.length ? list.map((g) => `• **${g.name}** (${g.handle}) — *${g.title}*`).join('\n') : '_Unassigned_';
      return `**${tier.toUpperCase()}**\n${body}`;
    });

    const embed = new EmbedBuilder()
      .setColor(0xe5b95c)
      .setTitle('Amphoreus GOD Pantheon')
      .setDescription(sections.join('\n\n'));

    applyEmbedSiteMeta(embed, 'Amphoreus Universe | GOD Council', {
      pagePath: 'staff',
      withThumbnail: true,
    });

    await interaction.editReply({ embeds: [embed] });
    return;
  }

  // ---------------- /xp grant (GOD Only) ----------------
  if (commandName === 'xp') {
    if (!isGodMember(interaction.member, cfg.roles)) {
      await interaction.reply({ content: 'Only GOD orders can grant or adjust XP.', ephemeral: true });
      return;
    }
    await interaction.deferReply();

    const targetUser = interaction.options.getUser('member', true);
    const amount = interaction.options.getInteger('amount', true);
    const division = interaction.options.getString('division') || 'both';
    const member = await interaction.guild.members.fetch(targetUser.id).catch(() => null);
    const ref = db.collection('leaderboard').doc(targetUser.id);

    let nextXp = 0;
    let nextLevel = 1;

    await db.runTransaction(async (tx) => {
      const snap = await tx.get(ref);
      const cur = snap.exists ? snap.data() : {};
      const curChat = cur.chatXp ?? Math.round((cur.xp || 0) * 0.56);
      const curVoice = cur.voiceXp ?? Math.max(0, (cur.xp || 0) - curChat);

      const nextChat =
        division === 'chat'
          ? Math.max(0, curChat + amount)
          : division === 'both'
            ? Math.max(0, curChat + Math.round(amount / 2))
            : curChat;
      const nextVoice =
        division === 'voice'
          ? Math.max(0, curVoice + amount)
          : division === 'both'
            ? Math.max(0, curVoice + Math.round(amount / 2))
            : curVoice;

      nextXp = nextChat + nextVoice;
      nextLevel = computeLevelFromXp(nextXp);
      tx.set(
        ref,
        {
          discordId: targetUser.id,
          username: targetUser.username,
          displayName: member?.displayName || targetUser.globalName || targetUser.username,
          avatar: getMemberAvatarUrl(member, targetUser),
          tier: member ? resolveGodTierFromMember(member, cfg.roles) : cur.tier || 'Mortal',
          chatXp: nextChat,
          voiceXp: nextVoice,
          xp: nextXp,
          level: nextLevel,
          messages: cur.messages || 0,
          voiceMinutes: cur.voiceMinutes || 0,
          streakDays: cur.streakDays || 1,
          updatedAt: new Date().toISOString(),
          _serverSyncedAt: FieldValue.serverTimestamp(),
        },
        { merge: true }
      );
    });

    await publishBotLog(
      interaction.client,
      'XP Adjusted (/xp grant)',
      `<@${interaction.user.id}> applied \`${amount} XP\` (${division}) to <@${targetUser.id}>.`
    );

    await interaction.editReply(
      `${amount >= 0 ? 'Granted' : 'Deducted'} \`${amount} XP\` (${division}) for **${targetUser.username}** → Total: \`${nextXp.toLocaleString()} XP\` (LV.${nextLevel}).`
    );
    return;
  }

  // ---------------- /sync-guild (High GOD) ----------------
  if (commandName === 'sync-guild') {
    if (!isHighGodMember(interaction.member, cfg.roles)) {
      await interaction.reply({ content: 'Only Primodial or Titan GODs may run full guild sync.', ephemeral: true });
      return;
    }
    await interaction.deferReply({ ephemeral: true });

    const { syncedMembers, syncedGods } = await syncGuildProfiles(interaction.client, interaction.guild);
    await interaction.editReply(
      `Synced **${syncedMembers}** Discord member avatars & profiles and **${syncedGods}** GOD hierarchy records to Firebase Firestore.`
    );
    return;
  }

  // ---------------- /title (Create, Grant, Equip, List) ----------------
  if (commandName === 'title') {
    const sub = interaction.options.getSubcommand();
    if (sub === 'create') {
      if (!isGodMember(interaction.member, cfg.roles)) {
        await interaction.reply({ content: 'Hanya GOD Order yang dapat membuat Title baru.', ephemeral: true });
        return;
      }
      await interaction.deferReply();
      const name = interaction.options.getString('name', true);
      const description = interaction.options.getString('description', true);
      const rarity = interaction.options.getString('rarity') || 'Celestial';
      const id = `ttl-${name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-${Date.now().toString(36).slice(-4)}`;
      const titleDoc = {
        id,
        name,
        description,
        rarity,
        category: rarity === 'Abyssal' ? 'Abyssal' : 'GOD Decree',
        iconKey: rarity === 'Abyssal' ? 'EyeOff' : 'Award',
        minReputation: 0,
        createdBy: interaction.member.displayName || interaction.user.username,
        createdAt: new Date().toISOString(),
        _serverSyncedAt: FieldValue.serverTimestamp(),
      };
      await db.collection('titles').doc(id).set(titleDoc, { merge: true });
      await publishBotLog(interaction.client, 'Title Created (/title create)', `<@${interaction.user.id}> membuat Title **${name}** (${rarity}).`);
      await interaction.editReply(`Title **${name}** (${rarity}) berhasil dibuat dan tersimpan ke Firebase!`);
      return;
    }

    if (sub === 'grant') {
      if (!isGodMember(interaction.member, cfg.roles)) {
        await interaction.reply({ content: 'Hanya GOD Order yang dapat memberikan Title.', ephemeral: true });
        return;
      }
      await interaction.deferReply();
      const targetUser = interaction.options.getUser('member', true);
      const queryStr = interaction.options.getString('title_name', true).trim().toLowerCase();
      const allTitlesSnap = await db.collection('titles').get();
      const foundDoc = allTitlesSnap.docs.find((d) => {
        const dt = d.data();
        return d.id.toLowerCase() === queryStr || String(dt.name || '').toLowerCase() === queryStr;
      });
      if (!foundDoc) {
        await interaction.editReply(`Title \`${queryStr}\` tidak ditemukan. Gunakan \`/title list\` atau buat di Admin Dashboard.`);
        return;
      }
      const titleObj = { id: foundDoc.id, ...foundDoc.data() };
      const targetMember = interaction.guild ? await interaction.guild.members.fetch(targetUser.id).catch(() => null) : null;
      const lbRef = db.collection('leaderboard').doc(targetUser.id);
      await db.runTransaction(async (tx) => {
        const snap = await tx.get(lbRef);
        const cur = snap.exists ? snap.data() : {};
        const prevUnlocked = Array.isArray(cur.unlockedTitles) ? cur.unlockedTitles : [];
        const nextUnlocked = prevUnlocked.includes(titleObj.id) ? prevUnlocked : [...prevUnlocked, titleObj.id];
        tx.set(
          lbRef,
          {
            discordId: targetUser.id,
            username: targetUser.username,
            displayName: targetMember?.displayName || targetUser.globalName || targetUser.username,
            avatar: getMemberAvatarUrl(targetMember, targetUser),
            tier: targetMember ? resolveGodTierFromMember(targetMember, cfg.roles) : cur.tier || 'Mortal',
            unlockedTitles: nextUnlocked,
            equippedTitleId: titleObj.id,
            updatedAt: new Date().toISOString(),
            _serverSyncedAt: FieldValue.serverTimestamp(),
          },
          { merge: true }
        );
      });
      await publishBotLog(interaction.client, 'Title Granted (/title grant)', `<@${interaction.user.id}> menganugerahkan Title **${titleObj.name}** kepada <@${targetUser.id}>.`);
      await interaction.editReply(`Title **${titleObj.name}** telah dianugerahkan kepada **${targetUser.username}** dan langsung terpasang di Profile!`);
      return;
    }

    if (sub === 'equip') {
      await interaction.deferReply({ ephemeral: true });
      const queryStr = interaction.options.getString('title_name', true).trim().toLowerCase();
      const allTitlesSnap = await db.collection('titles').get();
      const foundDoc = allTitlesSnap.docs.find((d) => {
        const dt = d.data();
        return d.id.toLowerCase() === queryStr || String(dt.name || '').toLowerCase() === queryStr;
      });
      if (!foundDoc) {
        await interaction.editReply(`Title \`${queryStr}\` tidak ditemukan.`);
        return;
      }
      const lbSnap = await db.collection('leaderboard').doc(interaction.user.id).get();
      const unlocked = lbSnap.exists && Array.isArray(lbSnap.data().unlockedTitles) ? lbSnap.data().unlockedTitles : [];
      if (!unlocked.includes(foundDoc.id)) {
        await interaction.editReply(`Anda belum memiliki Title **${foundDoc.data().name}**.`);
        return;
      }
      await db.collection('leaderboard').doc(interaction.user.id).set({ equippedTitleId: foundDoc.id }, { merge: true });
      await interaction.editReply(`Title **${foundDoc.data().name}** kini aktif di Profile web & Discord!`);
      return;
    }

    if (sub === 'list') {
      await interaction.deferReply({ ephemeral: true });
      const [allSnap, lbSnap] = await Promise.all([
        db.collection('titles').get(),
        db.collection('leaderboard').doc(interaction.user.id).get(),
      ]);
      const owned = lbSnap.exists && Array.isArray(lbSnap.data().unlockedTitles) ? lbSnap.data().unlockedTitles : [];
      const lines = allSnap.docs.map((d) => {
        const t = d.data();
        const tag = owned.includes(d.id) ? '[DIMILIKI]' : '[BELUM]';
        return `• **${t.name}** (${t.rarity}) ${tag} — *${t.description}*`;
      });
      const embed = new EmbedBuilder()
        .setColor(0xd9ae5f)
        .setTitle('Amphoreus Title Directory')
        .setDescription(lines.slice(0, 18).join('\n') || 'Belum ada Title.')
        .setFooter({ text: 'Kelola & pasang Title kapan saja di Profile Page website' });
      await interaction.editReply({ embeds: [embed] });
      return;
    }
  }

  // ---------------- /guild (Register & Status) ----------------
  if (commandName === 'guild') {
    const sub = interaction.options.getSubcommand();
    if (sub === 'register') {
      if (interaction.user.bot) {
        await interaction.reply({ content: 'Akun Bot tidak diizinkan mendaftar Adventurer Guild.', ephemeral: true });
        return;
      }
      await interaction.deferReply();
      const guildRace = interaction.options.getString('race', true);
      const guildClass = interaction.options.getString('class', true);
      const motto = interaction.options.getString('motto') || `${guildRace} ${guildClass} of Amphoreus.`;
      const existingSnap = await db.collection('adventurers').doc(interaction.user.id).get();
      if (existingSnap.exists && existingSnap.data()?.guildRace && existingSnap.data()?.guildClass) {
        const updatedAdv = {
          ...existingSnap.data(),
          id: interaction.user.id,
          discordId: interaction.user.id,
          guildRace,
          guildClass,
          specialtyNote: motto,
        };
        await db.collection('adventurers').doc(interaction.user.id).set({ guildRace, guildClass, specialtyNote: motto }, { merge: true });
        await db.collection('leaderboard').doc(interaction.user.id).set({ guildRace, guildClass }, { merge: true });
        markUserGuildRegistered(updatedAdv);
        await interaction.editReply(`Identitas Adventurer Guild diperbarui: **${guildRace} · ${guildClass}**!`);
        return;
      }
      const dayKey = getDayKey();
      const weekKey = getIsoWeekKey();
      const avatar = getMemberAvatarUrl(interaction.member, interaction.user);
      const advDoc = {
        id: interaction.user.id,
        discordId: interaction.user.id,
        username: interaction.user.username,
        displayName: interaction.member?.displayName || interaction.user.globalName || interaction.user.username,
        avatar,
        isBot: false,
        guildRace,
        guildClass,
        guildRank: 'F',
        rankVerifiedBy: 'Initial Human Registry',
        rankVerifiedAt: new Date().toISOString(),
        rankRequest: null,
        questsCompleted: 0,
        specialtyNote: motto,
        registeredAt: new Date().toISOString(),
        dailyProgress: { dateKey: dayKey, chatCount: 0, voiceMinutes: 0, commandsCount: 1, claimedIds: [] },
        weeklyProgress: { weekKey, chatCount: 0, voiceMinutes: 0, commandsCount: 1, claimedIds: [] },
        oneTimeClaimedIds: [],
        _serverSyncedAt: FieldValue.serverTimestamp(),
      };
      await db.collection('adventurers').doc(interaction.user.id).set(advDoc, { merge: true });
      markUserGuildRegistered(advDoc);
      const starterCoins = guildRace === 'Chrysos Kin' ? 275 : 250;
      const lbRef = db.collection('leaderboard').doc(interaction.user.id);
      await db.runTransaction(async (tx) => {
        const snap = await tx.get(lbRef);
        const cur = snap.exists ? snap.data() : {};
        const prevUnlocked = Array.isArray(cur.unlockedTitles) ? cur.unlockedTitles : [];
        const nextUnlocked = prevUnlocked.includes('ttl-guild-initiate') ? prevUnlocked : [...prevUnlocked, 'ttl-guild-initiate'];
        tx.set(
          lbRef,
          {
            discordId: interaction.user.id,
            username: interaction.user.username,
            displayName: advDoc.displayName,
            avatar,
            tier: interaction.member ? resolveGodTierFromMember(interaction.member, cfg.roles) : cur.tier || 'Mortal',
            guildRace,
            guildClass,
            guildRank: cur.guildRank || 'F',
            coins: (cur.coins ?? 0) + starterCoins,
            reputation: Math.min(1000, (cur.reputation ?? 0) + 25),
            unlockedTitles: nextUnlocked,
            equippedTitleId: cur.equippedTitleId || 'ttl-guild-initiate',
            updatedAt: new Date().toISOString(),
            _serverSyncedAt: FieldValue.serverTimestamp(),
          },
          { merge: true }
        );
      });
      await interaction.editReply(
        `Selamat datang di **Amphoreus Adventurer Guild**, <@${interaction.user.id}>!\nRas: **${guildRace}** · Class: **${guildClass}** · Rank Awal: **Rank F (New Human)** | Reward: **+${starterCoins} Coins**, **+25 Reputasi**, & Title **Guild Pioneer**.\nKunjungi ${siteUrl}/#/guild untuk klaim Daily & Weekly Quest.`
      );
      return;
    }

    if (sub === 'request-rank') {
      await interaction.deferReply({ ephemeral: true });
      const advRef = db.collection('adventurers').doc(interaction.user.id);
      const [advSnap, lbSnap] = await Promise.all([
        advRef.get(),
        db.collection('leaderboard').doc(interaction.user.id).get(),
      ]);
      if (!advSnap.exists) {
        await interaction.editReply('Anda belum terdaftar di Adventurer Guild. Jalankan `/guild register` terlebih dahulu.');
        return;
      }
      const adv = advSnap.data();
      const ladder = ['F', 'E', 'D', 'C', 'B', 'A', 'S', 'SS', 'SSS'];
      const curRank = String(adv.guildRank || 'F').toUpperCase();
      const idx = ladder.indexOf(curRank);
      if (idx === ladder.length - 1) {
        await interaction.editReply('Anda sudah mencapai Rank tertinggi (**Rank SSS**).');
        return;
      }
      const targetRank = ladder[Math.max(1, idx + 1)];
      const lb = lbSnap.exists ? lbSnap.data() : {};
      const rankRequest = {
        targetRank,
        status: 'pending',
        requestedAt: new Date().toISOString(),
        activitySnapshot: {
          messages: lb.messages || 0,
          voiceMinutes: lb.voiceMinutes || 0,
          questsCompleted: adv.questsCompleted || 0,
          xp: lb.xp || 0,
        },
      };
      await advRef.set({ rankRequest }, { merge: true });
      await publishBotLog(
        interaction.client,
        'Rank Promotion Requested (/guild request-rank)',
        `<@${interaction.user.id}> mengajukan verifikasi promosi **Rank ${curRank} -> Rank ${targetRank}** (${lb.messages || 0} chat, ${lb.voiceMinutes || 0} mnt voice, ${adv.questsCompleted || 0} quests).`
      );
      await interaction.editReply(
        `Pengajuan promosi **Rank ${curRank} -> Rank ${targetRank}** telah dikirim ke Dewan GOD untuk verifikasi aktivitas!`
      );
      return;
    }

    if (sub === 'promote') {
      if (!isGodMember(interaction.member, cfg.roles)) {
        await interaction.reply({ content: 'Hanya GOD Order yang dapat memverifikasi dan mempromosikan Rank Human.', ephemeral: true });
        return;
      }
      await interaction.deferReply();
      const targetUser = interaction.options.getUser('member', true);
      const targetRank = interaction.options.getString('rank', true);
      const note = interaction.options.getString('note') || 'Diverifikasi berdasarkan aktivitas oleh Dewan GOD.';
      const advRef = db.collection('adventurers').doc(targetUser.id);
      const advSnap = await advRef.get();
      if (!advSnap.exists) {
        await interaction.editReply(`<@${targetUser.id}> belum terdaftar di Adventurer Guild (\`/guild register\`).`);
        return;
      }

      const verifierName = interaction.member.displayName || interaction.user.username;
      const nowIso = new Date().toISOString();
      await advRef.set(
        {
          guildRank: targetRank,
          rankVerifiedBy: verifierName,
          rankVerifiedAt: nowIso,
          rankRequest: {
            ...(advSnap.data().rankRequest || {}),
            targetRank,
            status: 'approved',
            verifiedBy: verifierName,
            verifiedAt: nowIso,
            reviewNote: note,
          },
          _serverSyncedAt: FieldValue.serverTimestamp(),
        },
        { merge: true }
      );
      await db.collection('leaderboard').doc(targetUser.id).set(
        {
          guildRank: targetRank,
          reputation: FieldValue.increment(15),
          updatedAt: nowIso,
          _serverSyncedAt: FieldValue.serverTimestamp(),
        },
        { merge: true }
      );
      await publishBotLog(
        interaction.client,
        'Guild Rank Verified (/guild promote)',
        `<@${interaction.user.id}> memverifikasi promosi <@${targetUser.id}> ke **Rank ${targetRank}**.\nCatatan: *${note}*`
      );
      await interaction.editReply(
        `<@${targetUser.id}> resmi diverifikasi oleh **${verifierName}** naik menjadi **Rank ${targetRank}** (+15 Reputasi)!`
      );
      return;
    }

    if (sub === 'status') {
      const targetUser = interaction.options.getUser('member') || interaction.user;
      await interaction.deferReply();
      const [advSnap, lbSnap, viewerLbSnap] = await Promise.all([
        db.collection('adventurers').doc(targetUser.id).get(),
        db.collection('leaderboard').doc(targetUser.id).get(),
        db.collection('leaderboard').doc(interaction.user.id).get(),
      ]);
      const adv = advSnap.exists ? advSnap.data() : null;
      const lb = lbSnap.exists ? lbSnap.data() : {};
      const viewerRep = viewerLbSnap.exists ? viewerLbSnap.data().reputation ?? 0 : 0;
      const viewerIsBad = viewerRep <= -50;
      const rep = lb.reputation ?? 0;

      let accessLine;
      if (viewerIsBad) {
        accessLine = rep <= -50 ? 'Obsidian Dark Veil & Shadow Contracts Aktif' : 'Hanya Jalur Gelap yang Terlihat';
      } else {
        accessLine = rep <= -50 ? 'Terhalang Status Judgement Dewan' : rep >= 200 ? 'Sanctum Special & Stipend Aktif' : rep >= 50 ? 'Trusted Daily Stipend Aktif' : 'Reguler / Standar';
      }

      const embed = new EmbedBuilder()
        .setColor(rep <= -200 ? 0x992b3b : 0x48c78e)
        .setTitle(`Adventurer Card | ${lb.displayName || targetUser.username}`)
        .addFields(
          { name: 'Ras & Class', value: adv ? `${adv.guildRace || 'Okheman'} · ${adv.guildClass}` : 'Belum Terdaftar (/guild register)', inline: true },
          { name: 'Verified Rank', value: adv ? `Rank ${adv.guildRank || 'F'}` : '-', inline: true },
          { name: 'Coins', value: `${(lb.coins ?? 250).toLocaleString()} Coins`, inline: true },
          { name: 'Reputation', value: getBotReputationLabel(rep), inline: true },
          { name: 'Quests Selesai', value: String(adv?.questsCompleted || 0), inline: true },
          { name: 'Akses Jalur', value: accessLine, inline: true }
        );

      applyEmbedSiteMeta(embed, null, { pagePath: 'guild' });
      await interaction.editReply({ embeds: [embed] });
      return;
    }
  }

  // ---------------- /reputation (View, Commend, Judge) ----------------
  if (commandName === 'reputation') {
    const sub = interaction.options.getSubcommand();
    if (sub === 'view') {
      const targetUser = interaction.options.getUser('member') || interaction.user;
      await interaction.deferReply({ ephemeral: true });
      const [lbSnap, viewerSnap] = await Promise.all([
        db.collection('leaderboard').doc(targetUser.id).get(),
        db.collection('leaderboard').doc(interaction.user.id).get(),
      ]);
      const rep = lbSnap.exists ? lbSnap.data().reputation ?? 0 : 0;
      const viewerRep = viewerSnap.exists ? viewerSnap.data().reputation ?? 0 : 0;
      const viewerIsBad = viewerRep <= -50;

      const accessMsg = viewerIsBad
        ? `• Jalur Obsidian Dark Veil: ${rep <= -50 ? 'Terbuka (Shadow & Black Market)' : 'Target tidak di jalur gelap'}`
        : `• Jalur Sanctum: ${rep >= 50 ? 'Terbuka (Stipend / Celestial)' : rep <= -50 ? 'Terhalang Status Judgement Dewan' : 'Terkunci (Butuh +50 Rep)'}`;

      await interaction.editReply({
        content: `Reputasi **${targetUser.username}**: **${getBotReputationLabel(rep)}**.\n${accessMsg}`,
      });
      return;
    }

    if (!isGodMember(interaction.member, cfg.roles)) {
      await interaction.reply({ content: 'Hanya GOD Order yang dapat mengubah Reputasi atau menjatuhkan Judgement.', ephemeral: true });
      return;
    }

    await interaction.deferReply();
    const targetUser = interaction.options.getUser('member', true);
    const mag = Math.max(1, Math.min(500, interaction.options.getInteger('amount', true)));
    const reason = interaction.options.getString('reason', true);
    const isJudge = sub === 'judge';
    const delta = isJudge ? -mag : mag;

    const targetMember = interaction.guild ? await interaction.guild.members.fetch(targetUser.id).catch(() => null) : null;
    const lbRef = db.collection('leaderboard').doc(targetUser.id);
    let nextRep = 0;

    await db.runTransaction(async (tx) => {
      const snap = await tx.get(lbRef);
      const cur = snap.exists ? snap.data() : {};
      nextRep = Math.max(-1000, Math.min(1000, (cur.reputation ?? 0) + delta));
      tx.set(
        lbRef,
        {
          discordId: targetUser.id,
          username: targetUser.username,
          displayName: targetMember?.displayName || targetUser.globalName || targetUser.username,
          avatar: getMemberAvatarUrl(targetMember, targetUser),
          tier: targetMember ? resolveGodTierFromMember(targetMember, cfg.roles) : cur.tier || 'Mortal',
          reputation: nextRep,
          updatedAt: new Date().toISOString(),
          _serverSyncedAt: FieldValue.serverTimestamp(),
        },
        { merge: true }
      );
    });

    const logId = `replog-${Date.now()}`;
    await db.collection('reputationLogs').doc(logId).set({
      id: logId,
      targetId: targetUser.id,
      targetName: targetMember?.displayName || targetUser.username,
      targetUsername: targetUser.username,
      delta,
      mode: isJudge ? 'judge' : 'commend',
      reason,
      actorName: interaction.member.displayName || interaction.user.username,
      actorTier: resolveGodTierFromMember(interaction.member, cfg.roles),
      createdAt: new Date().toISOString(),
      _serverSyncedAt: FieldValue.serverTimestamp(),
    });

    await publishBotLog(
      interaction.client,
      isJudge ? 'Council Judgement (/reputation judge)' : 'Council Commendation (/reputation commend)',
      `<@${interaction.user.id}> menerapkan **${delta >= 0 ? `+${delta}` : delta} Rep** kepada <@${targetUser.id}>\nAlasan: *${reason}*`
    );

    await interaction.editReply(
      `${isJudge ? 'Judgement dijatuhkan' : 'Penghargaan diberikan'} pada **${targetUser.username}** (${delta >= 0 ? `+${delta}` : delta} Rep → **${getBotReputationLabel(nextRep)}**).`
    );
  }
}
