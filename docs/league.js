// League logic shared by the web page, the Telegram Worker, the GitHub Action and the tests.
// Pure functions over the data.json object. No dependencies, runs in browsers, Node and Workers.

export const TIMEZONE = 'Australia/Sydney';
export const DEFAULT_RULES = { tourWin: 2, tourLoss: 1, fast4Win: 1, fast4Loss: 0 };

export class UserError extends Error {}

// ---------- dates ----------
/** 'YYYY-MM-DD' in the club time zone, for an instant (default now). */
export function localDate(at = new Date(), tz = TIMEZONE) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' }).format(at);
}
export function addDays(dateStr, days) {
  const [y, m, d] = dateStr.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
}
function validDate(s) {
  const [y, m, d] = s.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}

// ---------- scores ----------
const SET_RE = /(\d{1,2})\s*[-:：–—]\s*(\d{1,2})(?:\s*\(\s*\d{1,2}\s*\))?/g;
export const parseSets = (text) => [...String(text).matchAll(SET_RE)].map((m) => [Number(m[1]), Number(m[2])]);
export const formatSets = (sets) => sets.map(([a, b]) => `${a}-${b}`).join(' ');
const flip = (sets) => sets.map(([a, b]) => [b, a]);
function setWins(sets) {
  let a = 0; let b = 0;
  for (const [x, y] of sets) (x > y ? a++ : b++);
  return [a, b];
}
export function validateSets(sets) {
  if (!sets.length) return 'No score found. Example: East beat Eric W 2-0';
  if (sets.length > 5) return 'Too many sets (max 5).';
  for (const [a, b] of sets) {
    if (a === b) return `A set can't be tied (${a}-${b}).`;
    if (a > 30 || b > 30) return `That score looks wrong (${a}-${b}).`;
  }
  const [a, b] = setWins(sets);
  if (a === b) return 'Sets are level — who won? Add the deciding set (e.g. 10-8).';
  return null;
}

// ---------- result lines ----------
const WIN = /\s+(?:beat|beats|def\.?|defeats?|defeated|won against|d\.)\s+|\s*(?:赢了|赢|胜了|胜)\s*/i;
const LOSE = /\s+(?:lost to|loses to|lost against)\s+|\s*(?:输给了|输给|负于|输了)\s*/i;
const VS = /\s+(?:vs\.?|v\.?|versus)\s+|\s*(?:对阵|对)\s*/i;
const SCORE_AT = /\d{1,2}\s*[-:：–—]\s*\d{1,2}/;

/**
 * Parse a singles result line. Returns { winner, loser, score, date } or { error }.
 *   East beat Eric W 2-0 · Eric W lost to East 0-2 · East vs Eric W 2:0 · East 2:0 Eric W
 *   East赢了Eric W 2:0 · 王斯输给Derek 0-2 · … yesterday / 昨天 / 2026-11-28
 */
export function parseResult(input, { today = localDate() } = {}) {
  let text = String(input ?? '').replace(/\s+/g, ' ').trim();
  let date = today;
  const iso = text.match(/(?:\bon\s+)?(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/i);
  if (iso) {
    date = `${iso[1]}-${iso[2].padStart(2, '0')}-${iso[3].padStart(2, '0')}`;
    text = text.replace(iso[0], ' ');
  } else if (/\byesterday\b|昨天/i.test(text)) {
    date = addDays(today, -1);
    text = text.replace(/\byesterday\b|昨天/gi, ' ');
  } else {
    text = text.replace(/\btoday\b|今天/gi, ' ');
  }
  text = text.replace(/\s+/g, ' ').trim();
  if (!validDate(date)) return { error: `Invalid date ${date}.` };
  if (date > addDays(today, 1)) return { error: `Date ${date} is in the future.` };

  const at = text.search(SCORE_AT);
  if (at < 0) return { error: 'No score found. Example: East beat Eric W 2-0' };
  let before = text.slice(0, at).replace(/[,，:：]\s*$/, '').trim();
  let after = text.slice(at);
  let sets;
  let mode = null;
  let sides = null;

  // "East 2:0 Eric W": score between the names, read from the first player's side.
  const mid = text.match(/^(.+?)\s*(\d{1,2}\s*[-:：–—]\s*\d{1,2})\s*(.+)$/);
  if (mid && !WIN.test(before) && !LOSE.test(before) && !VS.test(before) && /[^\d\s\-:：–—()]/.test(mid[3])) {
    sides = [mid[1], mid[3]];
    sets = parseSets(mid[2]);
    mode = 'vs';
  } else {
    sets = parseSets(after);
    for (const [m, re] of [['win', WIN], ['lose', LOSE], ['vs', VS]]) {
      const idx = before.search(re);
      if (idx >= 0) {
        sides = [before.slice(0, idx), before.slice(idx + before.match(re)[0].length)];
        mode = m;
        break;
      }
    }
  }
  if (!sides) return { error: 'Say who played, e.g. "East beat Eric W 2-0" or "East 2:0 Eric W".' };
  const [a, b] = sides.map((s) => s.trim());
  if (!a || !b) return { error: 'Both players are needed.' };
  const err = validateSets(sets);
  if (err) return { error: err };

  const [w1, w2] = setWins(sets);
  let winner; let loser;
  if (mode === 'vs') {
    if (w1 > w2) { winner = a; loser = b; } else { winner = b; loser = a; sets = flip(sets); }
  } else {
    [winner, loser] = mode === 'win' ? [a, b] : [b, a];
    if (w2 > w1) sets = flip(sets); // the verb says who won; the score may be written either way round
  }
  return { winner, loser, score: formatSets(sets), date };
}

// ---------- players ----------
const norm = (s) => String(s ?? '').trim().toLowerCase().replace(/\s+/g, ' ');
const namesOf = (p) => [p.name, ...(p.aliases ?? [])].map(norm);

/** Exact name/alias → prefix → substring. Returns { player } or { error }. */
export function findPlayer(data, q) {
  const n = norm(q);
  if (!n) return { error: 'Empty player name.' };
  const all = data.players;
  const tiers = [
    all.filter((p) => namesOf(p).includes(n)),
    all.filter((p) => namesOf(p).some((x) => x.startsWith(n))),
    all.filter((p) => namesOf(p).some((x) => x.includes(n))),
  ];
  for (const t of tiers) {
    if (t.length === 1) return { player: t[0] };
    if (t.length > 1) return { error: `"${q}" matches ${t.map((p) => p.name).join(', ')} — please be more specific.` };
  }
  return { error: `I don't know a player called "${q}". Add them with /addplayer ${String(q).trim()}` };
}
function mustFind(data, q) {
  const r = findPlayer(data, q);
  if (r.error) throw new UserError(r.error);
  return r.player;
}

// ---------- tables ----------
export const activeMatches = (data) => data.matches.filter((m) => !m.deleted);
export function pointsFor(rules, format, won) {
  const r = { ...DEFAULT_RULES, ...rules };
  if (format === 'tour') return won ? r.tourWin : r.tourLoss;
  return won ? r.fast4Win : r.fast4Loss;
}
function shareRanks(rows, key) {
  rows.forEach((r, i) => (r.rank = i && r[key] === rows[i - 1][key] ? rows[i - 1].rank : i + 1));
  return rows;
}

/** 总积分榜: total = Tour points + Fast4 points. Only Tour matches count towards played / W-L. */
export function standings(data) {
  const rows = new Map(data.players.map((p) => {
    const b = p.baseline ?? {};
    return [p.name, { name: p.name, played: b.played ?? 0, wins: b.wins ?? 0, losses: b.losses ?? 0, tourPoints: b.tourPoints ?? 0, fast4Points: b.fast4Points ?? 0 }];
  }));
  for (const m of activeMatches(data)) {
    for (const [name, won] of [[m.winner, true], [m.loser, false]]) {
      const r = rows.get(name);
      if (!r) continue;
      if (m.format === 'tour') {
        r.played++;
        won ? r.wins++ : r.losses++;
        r.tourPoints += pointsFor(data.rules, 'tour', won);
      } else {
        r.fast4Points += pointsFor(data.rules, 'fast4', won);
      }
    }
  }
  const out = [...rows.values()].map((r) => ({ ...r, totalPoints: r.tourPoints + r.fast4Points, power: powerIndex(r) }));
  out.sort((a, b) => b.totalPoints - a.totalPoints || b.power - a.power || a.name.localeCompare(b.name));
  return shareRanks(out, 'totalPoints');
}

/** 实力指数 = (Tour wins + 1) ÷ (Tour played + 2) × 100, one decimal. */
export const powerIndex = (r) => Math.round(((r.wins + 1) / (r.played + 2)) * 1000) / 10;

/** 实力榜: players with at least one Tour match. */
export function powerRanking(data) {
  const out = standings(data).filter((r) => r.played > 0).map(({ rank, ...r }) => r);
  out.sort((a, b) => b.power - a.power || b.wins - a.wins || a.name.localeCompare(b.name));
  return shareRanks(out, 'power');
}

export function describeMatch(m) {
  const tag = m.format === 'tour' ? `Tour${m.tourNo ? ` #${m.tourNo}` : ''}` : 'Fast4';
  return `#${m.id} ${tag} · ${m.winner} def. ${m.loser} ${m.score}`;
}

// ---------- validation ----------
/** Returns a list of problems with a data object (empty when valid). */
export function checkData(data) {
  const errs = [];
  if (!Array.isArray(data?.players) || !Array.isArray(data?.matches)) return ['data.json needs "players" and "matches" arrays.'];
  const seen = new Set();
  for (const p of data.players) {
    for (const n of namesOf(p)) {
      if (seen.has(n)) errs.push(`Duplicate player name/alias "${n}".`);
      seen.add(n);
    }
    const b = p.baseline;
    if (b && (b.wins ?? 0) + (b.losses ?? 0) !== (b.played ?? 0)) errs.push(`${p.name}: baseline played ≠ wins + losses.`);
  }
  const names = new Set(data.players.map((p) => p.name));
  const ids = new Set();
  for (const m of data.matches) {
    const where = `match #${m.id}`;
    if (!Number.isInteger(m.id) || ids.has(m.id)) errs.push(`${where}: id must be a unique integer.`);
    ids.add(m.id);
    if (!['tour', 'fast4'].includes(m.format)) errs.push(`${where}: format must be "tour" or "fast4".`);
    for (const n of [m.winner, m.loser]) if (!names.has(n)) errs.push(`${where}: unknown player "${n}".`);
    if (m.winner === m.loser) errs.push(`${where}: winner and loser are the same.`);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(m.date ?? '') || !validDate(m.date)) errs.push(`${where}: invalid date "${m.date}".`);
    const sets = parseSets(m.score ?? '');
    const e = validateSets(sets);
    if (e) errs.push(`${where}: ${e}`);
    else if (setWins(sets)[0] < setWins(sets)[1]) errs.push(`${where}: score must be from the winner's side.`);
  }
  return errs;
}

// ---------- bot commands ----------
const COMMANDS = {
  tour: ['tour', '正式', '常规赛'], fast4: ['fast4', 'f4', '快四'], undo: ['undo', '撤销', '撤回'],
  delete: ['delete', 'del', '删除'], addplayer: ['addplayer', 'add', '添加', '加人'],
  table: ['table', 'league', 'standings', '积分', '积分榜', '总积分'], power: ['power', '实力', '实力榜'],
  recent: ['recent', 'latest', '最近', '战况'], help: ['help', 'start', '帮助'],
};
export const WRITE_COMMANDS = new Set(['tour', 'fast4', 'undo', 'delete', 'addplayer']);
const ALIAS = Object.entries(COMMANDS).flatMap(([k, vs]) => vs.map((v) => [v, k])).sort((a, b) => b[0].length - a[0].length);
const looksLikeResult = (t) => SCORE_AT.test(t) && /[a-z一-鿿]/i.test(t);

/**
 * Work out which command a message is. Returns { cmd, args } or null.
 * Handles "/tour@FlexiBot …", a leading "@FlexiBot", Chinese keywords without a slash or space ("正式East赢了…"),
 * and a bare result line (treated as /tour).
 */
export function parseCommand(text, { botUsername = '' } = {}) {
  let t = String(text ?? '').trim();
  if (botUsername) t = t.replace(new RegExp(`^@${botUsername}\\b`, 'i'), '').trim();
  t = t.replace(/^[/／]\s*/, '/');
  const slash = t.startsWith('/');
  const body = slash ? t.slice(1) : t;
  for (const [alias, cmd] of ALIAS) {
    const head = body.slice(0, alias.length);
    if (head.toLowerCase() !== alias) continue;
    const rest = body.slice(alias.length);
    const cjk = /[一-鿿]/.test(alias);
    const m = rest.match(/^@\w+/); // "/tour@FlexiBot"
    const after = m ? rest.slice(m[0].length) : rest;
    if (!cjk && after && !/^\s/.test(after)) continue; // "tourney" is not "tour"
    return { cmd, args: after.trim() };
  }
  if (slash) return { cmd: 'unknown', args: body };
  if (looksLikeResult(t)) return { cmd: 'tour', args: t };
  return null;
}

export const HELP = `🎾 Flexi Tennis bot (admins)
/tour East beat Eric W 2-0 – record a Tour match (正式)
/fast4 Amy beat Bob 4-2 – record a Fast4 match (快四)
   also: "East 2:0 Eric W", "East赢了Eric W 2:0", add "yesterday" or 2026-11-28
/undo – remove the last recorded match (撤销)
/delete 12 – remove match #12 (删除)
/addplayer Name – add a player (添加)
/table – 总积分榜 · /power – 实力榜 · /recent – latest results`;

function tableText(data, limit = 25) {
  const rows = standings(data).filter((r) => r.totalPoints > 0 || r.played > 0).slice(0, limit);
  if (!rows.length) return 'No results yet.';
  return ['🏆 总积分榜 (Tour + Fast4)', ...rows.map((r) => `${r.rank}. ${r.name} ${r.totalPoints} · ${r.wins}-${r.losses} (T${r.tourPoints} F${r.fast4Points})`)].join('\n');
}
function powerText(data, limit = 15) {
  const rows = powerRanking(data).slice(0, limit);
  if (!rows.length) return 'No Tour matches yet.';
  return ['💪 实力榜 (W+1)/(played+2)×100', ...rows.map((r) => `${r.rank}. ${r.name} ${r.power.toFixed(1)} · ${r.wins}-${r.losses}`)].join('\n');
}
function recentText(data, limit = 8) {
  const ms = activeMatches(data).slice().sort((a, b) => b.date.localeCompare(a.date) || b.id - a.id).slice(0, limit);
  return ms.length ? ['🕒 Latest results', ...ms.map((m) => `${m.date.slice(5)} ${describeMatch(m)}`)].join('\n') : 'No results yet.';
}

/**
 * Run one bot command against the data. Never mutates the input.
 * @returns {{ data: object, changed: boolean, reply: string, summary?: string }}
 * Throws UserError for problems the sender should see.
 */
export function applyCommand(data, text, { sender = 'admin', now = new Date(), botUsername = '' } = {}) {
  const parsed = parseCommand(text, { botUsername });
  if (!parsed) return { data, changed: false, reply: HELP };
  const { cmd, args } = parsed;
  const today = localDate(now);
  const next = structuredClone(data);
  const nowIso = now.toISOString();
  const totals = () => new Map(standings(next).map((r) => [r.name, r.totalPoints]));

  switch (cmd) {
    case 'help': return { data, changed: false, reply: HELP };
    case 'table': return { data, changed: false, reply: tableText(data) };
    case 'power': return { data, changed: false, reply: powerText(data) };
    case 'recent': return { data, changed: false, reply: recentText(data) };
    case 'unknown': throw new UserError(`Unknown command /${args.split(/\s/)[0]}. Send /help.`);

    case 'tour':
    case 'fast4': {
      if (!args) throw new UserError(`Usage: /${cmd} East beat Eric W 2-0`);
      const r = parseResult(args, { today });
      if (r.error) throw new UserError(r.error);
      const winner = mustFind(next, r.winner).name;
      const loser = mustFind(next, r.loser).name;
      if (winner === loser) throw new UserError('Winner and loser are the same player.');
      const recentCutoff = new Date(now.getTime() - 2 * 36e5).toISOString();
      const dup = activeMatches(next).find((m) => m.format === cmd && m.winner === winner && m.loser === loser
        && m.score === r.score && m.date === r.date && (m.addedAt ?? '') >= recentCutoff);
      if (dup) throw new UserError(`That looks like #${dup.id}, recorded already. Not adding it again.`);
      const id = Math.max(0, ...next.matches.map((m) => m.id)) + 1;
      const match = { id, date: r.date, format: cmd, winner, loser, score: r.score, by: sender, addedAt: nowIso };
      if (cmd === 'tour') match.tourNo = Math.max(0, ...activeMatches(next).map((m) => m.tourNo ?? 0)) + 1;
      next.matches.push(match);
      const t = totals();
      const pts = (n, won) => `${n} +${pointsFor(next.rules, cmd, won)} (${t.get(n)})`;
      return {
        data: next, changed: true,
        summary: `${describeMatch(match).replace(/^#\d+ /, '')} (by ${sender})`,
        reply: [`✅ Recorded ${describeMatch(match)}`, `${pts(winner, true)} · ${pts(loser, false)}`,
          ...(r.date !== today ? [`Date: ${r.date}`] : []), 'Page updates in ~1 min. Wrong? /undo'].join('\n'),
      };
    }

    case 'undo': {
      const cutoff = new Date(now.getTime() - 48 * 36e5).toISOString();
      const last = next.matches.filter((m) => !m.deleted).sort((a, b) => b.id - a.id)[0];
      if (!last) throw new UserError('There are no matches to undo.');
      if ((last.addedAt ?? '') < cutoff) throw new UserError(`The last match (#${last.id}) is older than 48h — use /delete ${last.id} if you're sure.`);
      Object.assign(last, { deleted: true, deletedBy: sender, deletedAt: nowIso });
      return { data: next, changed: true, summary: `Undo ${describeMatch(last)} (by ${sender})`, reply: `↩️ Removed ${describeMatch(last)}. Tables updated.` };
    }

    case 'delete': {
      const id = Number(args.replace('#', '').trim());
      if (!Number.isInteger(id) || id <= 0) throw new UserError('Usage: /delete 12');
      const m = next.matches.find((x) => x.id === id);
      if (!m || m.deleted) throw new UserError(`Match #${id} not found.`);
      Object.assign(m, { deleted: true, deletedBy: sender, deletedAt: nowIso });
      return { data: next, changed: true, summary: `Delete ${describeMatch(m)} (by ${sender})`, reply: `🗑️ Deleted ${describeMatch(m)}.` };
    }

    case 'addplayer': {
      const name = args.replace(/\s+/g, ' ').trim();
      if (!name || name.length > 40) throw new UserError('Usage: /addplayer Name (1–40 characters)');
      if (SCORE_AT.test(name)) throw new UserError('A player name can\'t contain a score.');
      const clash = next.players.find((p) => namesOf(p).includes(norm(name)));
      if (clash) throw new UserError(`"${name}" already exists (${clash.name}).`);
      next.players.push({ name });
      return { data: next, changed: true, summary: `Add player ${name} (by ${sender})`, reply: `➕ Added ${name}.` };
    }
    default:
      return { data, changed: false, reply: HELP };
  }
}

/** Serialise data.json with one player / match per line, so hand edits and git diffs stay readable. */
export function formatData(data) {
  const { players, matches, ...head } = data;
  const top = JSON.stringify(head, null, 2).slice(0, -2); // drop closing "\n}"
  const list = (xs) => (xs.length ? `[\n${xs.map((x) => `    ${JSON.stringify(x)}`).join(',\n')}\n  ]` : '[]');
  return `${top},\n  "players": ${list(players)},\n  "matches": ${list(matches)}\n}\n`;
}
