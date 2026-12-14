// SquizyySMP-Erweiterung für den SquizyyBot: Minecraft-Bestenlisten, Season, Ränge, Mehrfach-Abstimmungen, Wochenrückblick.
// Die Spielerdaten kommen von der Website (STATS_URL), die sie vom SMPCore-Plugin bekommt.
const { SlashCommandBuilder, EmbedBuilder, ActionRowBuilder, ButtonBuilder, ButtonStyle, PermissionFlagsBits: P, MessageFlags } = require('discord.js');

const STATS_URL = (process.env.STATS_URL || 'https://squizyysmp.netlify.app').replace(/\/+$/, '');
const SITE = STATS_URL;
const COLOR = 0x8b3dff;   // Lila, passend zu Season 2
const GOLD = 0xffc94d;
const EPH = MessageFlags.Ephemeral;
const MEDAL = ['🥇', '🥈', '🥉'];
const NUMS = ['1️⃣', '2️⃣', '3️⃣', '4️⃣', '5️⃣'];

const METRICS = {
  money: { label: 'Geld', icon: '💰', fmt: (v) => '$' + num(v) },
  kills: { label: 'Kills', icon: '⚔️', fmt: (v) => num(v) },
  crystals: { label: 'Stars', icon: '⭐', fmt: (v) => num(v) },
  gems: { label: 'Gems', icon: '💎', fmt: (v) => num(v) },
  playtime: { label: 'Spielzeit', icon: '⏱️', fmt: (v) => dur(v) },
  deaths: { label: 'Tode', icon: '💀', fmt: (v) => num(v) },
};
const num = (n) => Number(n || 0).toLocaleString('de-DE');
const dur = (s) => { s = Math.floor(Number(s) || 0); const d = Math.floor(s / 86400), h = Math.floor(s % 86400 / 3600), m = Math.floor(s % 3600 / 60); return d ? `${d} T ${h} Std` : h ? `${h} Std ${m} Min` : `${m} Min`; };
const parseDur = (t) => {   // "2h", "1d12h", "30m"
  const m = String(t || '').toLowerCase().match(/^(?:(\d+)d)?(?:(\d+)h)?(?:(\d+)m)?$/);
  if (!m || !m[0]) return null;
  return ((+m[1] || 0) * 1440 + (+m[2] || 0) * 60 + (+m[3] || 0)) * 60_000;
};

async function api(path) {
  const res = await fetch(STATS_URL + '/api/stats/' + path, { headers: { accept: 'application/json' }, signal: AbortSignal.timeout(8000) });
  if (!res.ok) { const e = new Error(res.status === 404 ? 'nicht gefunden' : 'Serverdaten gerade nicht erreichbar'); e.status = res.status; throw e; }
  return res.json();
}
const value = (p, k) => (k === 'playtime' ? (p.playtimeSeconds ?? p.value ?? p.playtime) : (p.value ?? p[k]));

// ───────────── Befehle ─────────────
const commands = [
  new SlashCommandBuilder().setName('top').setDescription('Bestenliste vom Minecraft-Server')
    .addStringOption((o) => o.setName('kategorie').setDescription('Welche Liste?').setRequired(true)
      .addChoices(...Object.entries(METRICS).map(([value, m]) => ({ name: `${m.icon} ${m.label}`, value })))),
  new SlashCommandBuilder().setName('spieler').setDescription('Statistiken eines Minecraft-Spielers')
    .addStringOption((o) => o.setName('name').setDescription('Minecraft-Name').setRequired(true).setMaxLength(40)),
  new SlashCommandBuilder().setName('clans').setDescription('Die besten Clans auf dem Server'),
  new SlashCommandBuilder().setName('clan').setDescription('Infos zu einem Clan')
    .addStringOption((o) => o.setName('name').setDescription('Clan-Name').setRequired(true).setMaxLength(40)),
  new SlashCommandBuilder().setName('season').setDescription('Infos zur aktuellen Season'),
  new SlashCommandBuilder().setName('seasonstart').setDescription('Season ankündigen und im Bot speichern')
    .addIntegerOption((o) => o.setName('nummer').setDescription('Season-Nummer').setRequired(true).setMinValue(1).setMaxValue(99))
    .addStringOption((o) => o.setName('name').setDescription('Thema, z. B. Die Krone der Leere').setMaxLength(80))
    .addStringOption((o) => o.setName('beginn').setDescription('Startet in … (z. B. 2h, 1d; leer = jetzt)').setMaxLength(20))
    .addStringOption((o) => o.setName('text').setDescription('Eigener Ankündigungstext (Standard: Vorlage)').setMaxLength(1500))
    .addBooleanOption((o) => o.setName('everyone').setDescription('@everyone pingen?'))
    .setDefaultMemberPermissions(P.Administrator),
  new SlashCommandBuilder().setName('raenge').setDescription('Alle 12 Ränge auf SquizyySMP'),
  new SlashCommandBuilder().setName('hilfe').setDescription('Alle Befehle des Bots im Überblick'),
  new SlashCommandBuilder().setName('abstimmung').setDescription('Umfrage mit 2 bis 5 Antworten')
    .addStringOption((o) => o.setName('frage').setDescription('Die Frage').setRequired(true).setMaxLength(200))
    .addStringOption((o) => o.setName('option1').setDescription('Antwort 1').setRequired(true).setMaxLength(80))
    .addStringOption((o) => o.setName('option2').setDescription('Antwort 2').setRequired(true).setMaxLength(80))
    .addStringOption((o) => o.setName('option3').setDescription('Antwort 3').setMaxLength(80))
    .addStringOption((o) => o.setName('option4').setDescription('Antwort 4').setMaxLength(80))
    .addStringOption((o) => o.setName('option5').setDescription('Antwort 5').setMaxLength(80))
    .addStringOption((o) => o.setName('dauer').setDescription('z. B. 6h, 1d, 3d (Standard: 1d)').setMaxLength(20))
    .setDefaultMemberPermissions(P.ManageMessages),
];

// ───────────── Ausgabe ─────────────
const RANKS_TEXT = [
  '**Spieler** → **Premium** → **VIP** → **Media** → **Famous**',
  '**Team:** Mod → SrMod → Admin → SrAdmin → Tester → Dev → Owner', '',
  '💚 **Premium** · Chat- und Amboss-Farben, 5 Homes',
  '💙 **VIP** · dazu Fett/Kursiv, Fly, Heal, Craft, 10 Homes',
  '💗 **Media** · dazu Hex-Farben (`&#ff8800`), `/live`, 15 Homes',
  '❤️ **Famous** · für bekannte Gesichter, 20 Homes',
  '', 'Premium und VIP gibt es im `/gemshop`. Alle Werte: ' + SITE + '/wiki#raenge',
].join('\n');

const HELP = [
  ['⛏️ Server', '`/status` `/ip` `/season` `/raenge` `/regeln`'],
  ['🏆 Bestenlisten', '`/top` `/spieler` `/clans` `/clan` `/leaderboard` (Discord-XP)'],
  ['💬 Community', '`/vorschlag` `/umfrage` `/abstimmung` `/event` `/rank`'],
  ['🎫 Support', 'Ticket- und Bewerbungs-Panels (`/createpanel`)'],
  ['🛡️ Team', '`/seasonstart` `/giveaway` `/warn` `/timeout` `/automod` `/statuspanel` `/setup`'],
];

function seasonEmbed(s) {
  const e = new EmbedBuilder().setColor(GOLD).setTitle(`👑 Season ${s?.nr ?? 2}${s?.name ? ': ' + s.name : ''}`).setURL(SITE + '/season');
  const lines = ['Alles auf Anfang. Wer trägt die Krone?', '',
    '**Bleibt:** deine Gems', '**Startet neu:** Geld, Stars, Stats, Ränge, Homes, Clans, Endertruhe und Inventar', '',
    'Mehr Infos: ' + SITE + '/season'];
  if (s?.start && s.start > Date.now()) lines.unshift(`🕒 Beginnt <t:${Math.floor(s.start / 1000)}:F> (<t:${Math.floor(s.start / 1000)}:R>)`, '');
  else if (s?.start) lines.unshift(`✅ Läuft seit <t:${Math.floor(s.start / 1000)}:D>`, '');
  return e.setDescription(lines.join('\n'));
}

function pollEmbed(p) {
  const counts = p.opts.map((_, k) => Object.values(p.votes).filter((v) => v === k).length);
  const total = counts.reduce((a, b) => a + b, 0), over = p.ended || Date.now() >= p.end;
  const bar = (n) => { const f = total ? Math.round(n / total * 10) : 0; return '█'.repeat(f) + '░'.repeat(10 - f); };
  return new EmbedBuilder().setColor(over ? 0x95a5a6 : COLOR).setTitle('📊 ' + p.q)
    .setDescription(p.opts.map((o, k) => `${NUMS[k]} **${o}**\n\`${bar(counts[k])}\` ${counts[k]} (${total ? Math.round(counts[k] / total * 100) : 0} %)`).join('\n\n'))
    .setFooter({ text: `${total} Stimmen · ${over ? 'beendet' : 'endet'}` }).setTimestamp(p.end);
}
const pollRow = (p, off = false) => new ActionRowBuilder().addComponents(p.opts.map((o, k) =>
  new ButtonBuilder().setCustomId('av:' + k).setLabel(o.slice(0, 40)).setEmoji(NUMS[k]).setStyle(ButtonStyle.Primary).setDisabled(off)));

// ───────────── Handler ─────────────
async function handleCommand(i, { cfg, save, reply }) {
  const c = cfg(i.guild.id), cmd = i.commandName;
  if (cmd === 'hilfe') {
    return await i.reply({ flags: EPH, embeds: [new EmbedBuilder().setColor(COLOR).setTitle('🤖 SquizyyBot').setURL(SITE)
      .setDescription('Alles, was ich kann. Tippe `/` und wähle einen Befehl.').addFields(HELP.map(([name, value]) => ({ name, value })))] }), true;
  }
  if (cmd === 'raenge') return await i.reply({ flags: EPH, embeds: [new EmbedBuilder().setColor(COLOR).setTitle('🏅 Die 12 Ränge').setURL(SITE + '/wiki#raenge').setDescription(RANKS_TEXT)] }), true;
  if (cmd === 'season') return await i.reply({ embeds: [seasonEmbed(c.season)] }), true;

  if (cmd === 'top') {
    await i.deferReply();
    const k = i.options.getString('kategorie'), m = METRICS[k];
    try {
      const d = await api(`top/${k}?limit=10`);
      const rows = d.players || [];
      if (!rows.length) return await i.editReply('Noch keine Daten vom Server.'), true;
      return await i.editReply({ embeds: [new EmbedBuilder().setColor(COLOR).setTitle(`${m.icon} Top 10: ${m.label}`).setURL(SITE + '/stats')
        .setDescription(rows.map((p, n) => `${MEDAL[n] ?? `**${n + 1}.**`} ${esc(p.name)} · ${m.fmt(value(p, k))}`).join('\n')).setTimestamp()] }), true;
    } catch (e) { return await i.editReply('⚠️ ' + e.message), true; }
  }
  if (cmd === 'spieler') {
    await i.deferReply();
    try {
      const p = await api('player/' + encodeURIComponent(i.options.getString('name').replace(/^\./, '')));
      const kd = p.deaths ? (p.kills / p.deaths).toFixed(2) : String(p.kills ?? 0);
      return await i.editReply({ embeds: [new EmbedBuilder().setColor(COLOR).setTitle(`👤 ${esc(p.name)}`).setThumbnail(`https://mc-heads.net/avatar/${encodeURIComponent(p.name)}/96`)
        .addFields(
          { name: '🏅 Rang', value: String(p.rank === 'default' ? 'Spieler' : p.rank ?? 'Spieler').toUpperCase(), inline: true },
          { name: '🛡️ Clan', value: p.clan ? esc(p.clan) : '–', inline: true }, { name: '⏱️ Spielzeit', value: dur(p.playtimeSeconds), inline: true },
          { name: '💰 Geld', value: METRICS.money.fmt(p.money), inline: true }, { name: '⭐ Stars', value: num(p.crystals), inline: true }, { name: '💎 Gems', value: num(p.gems), inline: true },
          { name: '⚔️ Kills', value: num(p.kills), inline: true }, { name: '💀 Tode', value: num(p.deaths), inline: true }, { name: '📈 K/D', value: kd, inline: true })
        .setURL(SITE + '/stats').setTimestamp()] }), true;
    } catch (e) { return await i.editReply(e.status === 404 ? 'Diesen Spieler kenne ich nicht.' : '⚠️ ' + e.message), true; }
  }
  if (cmd === 'clans') {
    await i.deferReply();
    try {
      const d = await api('clans');
      const rows = [...(d.clans || [])].sort((a, b) => (b.kills || 0) - (a.kills || 0)).slice(0, 10);
      if (!rows.length) return await i.editReply('Es gibt noch keine Clans.'), true;
      return await i.editReply({ embeds: [new EmbedBuilder().setColor(COLOR).setTitle('🛡️ Top-Clans').setURL(SITE + '/stats')
        .setDescription(rows.map((x, n) => `${MEDAL[n] ?? `**${n + 1}.**`} **${esc(x.name)}**${x.tag ? ` [${esc(x.tag)}]` : ''} · ${num(x.kills)} Kills${x.memberCount ?? x.members ? ` · ${x.memberCount ?? x.members.length ?? x.members} Mitglieder` : ''}`).join('\n'))] }), true;
    } catch (e) { return await i.editReply('⚠️ ' + e.message), true; }
  }
  if (cmd === 'clan') {
    await i.deferReply();
    try {
      const x = await api('clans/' + encodeURIComponent(i.options.getString('name')));
      const members = Array.isArray(x.members) ? x.members.map((m) => (m.name ?? m)).slice(0, 25).join(', ') : null;
      const f = [['👑 Leader', x.leader?.name ?? x.leader], ['⚔️ Kills', x.kills != null ? num(x.kills) : null], ['💀 Tode', x.deaths != null ? num(x.deaths) : null],
        ['💰 Bank', x.bank != null ? METRICS.money.fmt(x.bank) : null], ['👥 Mitglieder', members]].filter(([, v]) => v);
      return await i.editReply({ embeds: [new EmbedBuilder().setColor(COLOR).setTitle(`🛡️ ${esc(x.name)}${x.tag ? ` [${esc(x.tag)}]` : ''}`).setURL(SITE + '/stats')
        .addFields(f.map(([name, v]) => ({ name, value: String(v).slice(0, 1000), inline: name !== '👥 Mitglieder' })))] }), true;
    } catch (e) { return await i.editReply(e.status === 404 ? 'Diesen Clan kenne ich nicht.' : '⚠️ ' + e.message), true; }
  }

  if (cmd === 'seasonstart') {
    const wait = i.options.getString('beginn'), delay = wait ? parseDur(wait) : 0;
    if (wait && delay === null) return await reply(i, 'Bei „beginn“ geht z. B. `2h`, `1d` oder `1d12h`.'), true;
    c.season = { nr: i.options.getInteger('nummer'), name: i.options.getString('name') || '', start: Date.now() + (delay || 0) };
    save();
    const ch = i.guild.channels.cache.get(c.channels.news) ?? i.channel;
    const custom = i.options.getString('text');
    const e = seasonEmbed(c.season);
    if (custom) e.setDescription((c.season.start > Date.now() ? `🕒 Beginnt <t:${Math.floor(c.season.start / 1000)}:F> (<t:${Math.floor(c.season.start / 1000)}:R>)\n\n` : '') + custom.replace(/\\n/g, '\n'));
    await ch.send({ content: i.options.getBoolean('everyone') ? '@everyone' : undefined, embeds: [e], allowedMentions: { parse: i.options.getBoolean('everyone') ? ['everyone'] : [] } });
    return await reply(i, `👑 Season ${c.season.nr} ist in ${ch} angekündigt und gespeichert. Der Reset auf dem Server läuft mit \`/seasonnew ${c.season.nr}\` im Spiel.`), true;
  }

  if (cmd === 'abstimmung') {
    const opts = [1, 2, 3, 4, 5].map((n) => i.options.getString('option' + n)).filter(Boolean);
    const d = i.options.getString('dauer') ? parseDur(i.options.getString('dauer')) : 86_400_000;
    if (!d || d < 60_000 || d > 14 * 86_400_000) return await reply(i, 'Die Dauer geht von 1 Minute bis 14 Tage, z. B. `6h` oder `3d`.'), true;
    const p = { q: i.options.getString('frage'), opts, votes: {}, end: Date.now() + d, ended: false, channelId: i.channelId };
    const msg = await i.channel.send({ embeds: [pollEmbed(p)], components: [pollRow(p)] });
    (c.polls ??= {})[msg.id] = p; save();
    return await reply(i, '📊 Abstimmung gestartet.'), true;
  }
  return false;
}

async function handleButton(i, { cfg, save, reply }) {
  if (!i.customId.startsWith('av:')) return false;
  const c = cfg(i.guild.id), p = c.polls?.[i.message.id];
  if (!p || p.ended || Date.now() >= p.end) { await reply(i, 'Diese Abstimmung ist beendet.'); return true; }
  p.votes[i.user.id] = Number(i.customId.slice(3));
  save();
  await i.update({ embeds: [pollEmbed(p)] });
  return true;
}

const esc = (s) => String(s ?? '').replace(/([*_`~|>\\])/g, '\\$1');

// ───────────── Hintergrund ─────────────
async function endPolls(client, { cfg, save }) {
  for (const guild of client.guilds.cache.values()) {
    const polls = cfg(guild.id).polls;
    if (!polls) continue;
    for (const [id, p] of Object.entries(polls)) {
      if (p.ended || Date.now() < p.end) { if (p.ended && Date.now() - p.end > 14 * 86_400_000) delete polls[id]; continue; }
      p.ended = true; save();
      const ch = guild.channels.cache.get(p.channelId), msg = ch && await ch.messages.fetch(id).catch(() => null);
      if (msg) await msg.edit({ embeds: [pollEmbed(p)], components: [pollRow(p, true)] }).catch(() => {});
    }
  }
}

async function weekly(client, { cfg, save }) {
  const t = Object.fromEntries(new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Berlin', weekday: 'short', hour: '2-digit', year: 'numeric', month: '2-digit', day: '2-digit', hourCycle: 'h23' })
    .formatToParts(new Date()).map((x) => [x.type, x.value]));
  if (t.weekday !== 'Sun' || +t.hour < 18) return;
  const key = `${t.year}-${t.month}-${t.day}`;
  for (const guild of client.guilds.cache.values()) {
    const c = cfg(guild.id);
    if (c.weeklyDone === key) continue;
    const ch = guild.channels.cache.get(c.channels.news);
    if (!ch) continue;
    try {
      const [money, kills, time] = await Promise.all(['money', 'kills', 'playtime'].map((k) => api(`top/${k}?limit=3`)));
      const field = (k, d) => ({ name: `${METRICS[k].icon} ${METRICS[k].label}`, value: (d.players || []).slice(0, 3).map((p, n) => `${MEDAL[n]} ${esc(p.name)} · ${METRICS[k].fmt(value(p, k))}`).join('\n') || '–', inline: true });
      await ch.send({ embeds: [new EmbedBuilder().setColor(GOLD).setTitle('🏆 Wochenrückblick').setURL(SITE + '/stats')
        .setDescription('So steht die Rangliste am Sonntagabend:').addFields(field('money', money), field('kills', kills), field('playtime', time)).setTimestamp()] });
      c.weeklyDone = key; save();
    } catch (e) { console.error('Wochenrückblick:', e.message); }
  }
}

/** Zusatzfelder für das Live-Status-Panel (Top 3). Leer, wenn keine Daten da sind. */
async function statusFields() {
  try {
    const [m, k] = await Promise.all([api('top/money?limit=3'), api('top/kills?limit=3')]);
    const f = (key, d) => ({ name: `${METRICS[key].icon} ${METRICS[key].label}`, value: (d.players || []).map((p, n) => `${MEDAL[n]} ${esc(p.name)} · ${METRICS[key].fmt(value(p, key))}`).join('\n') || '–', inline: true });
    return [f('money', m), f('kills', k)];
  } catch { return []; }
}

module.exports = { commands, handleCommand, handleButton, endPolls, weekly, statusFields };
