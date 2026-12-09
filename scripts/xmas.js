// Shared helpers for the Christmas team event (docs/xmas-2026.html + docs/xmas-2026.json).
// The schedule lives in the HTML page; the scores live in the JSON file, keyed "HH:MM Cn" (round time + court).
import fs from 'node:fs';

export const HTML = new URL('../docs/xmas-2026.html', import.meta.url);
export const JSON_FILE = new URL('../docs/xmas-2026.json', import.meta.url);
export const TEAMS = { a: '桃花岛', b: '绝情谷' };

const text = (s) => s.replace(/<br\s*\/?>/gi, ' / ').replace(/<[^>]+>/g, '').trim();

// Returns [{ key: '18:00 C2', time, court, type, a: 'Frank / 空空', b: 'East / Mark' }, ...] in page order.
export function parseSchedule(html) {
  const out = [];
  const rounds = html.split('<section class="round">').slice(1);
  for (const r of rounds) {
    const time = r.match(/<h3>(\d{1,2}:\d{2})<\/h3>/)?.[1];
    const re = /<div class="match"[^>]*><div class="meta">(C\d+) · ([^<]+)<\/div><div class="a">(.*?)<\/div><div class="vs">VS<\/div><div class="b">(.*?)<\/div><\/div>/g;
    for (const m of r.matchAll(re)) out.push({ key: `${time} ${m[1]}`, time, court: m[1], type: m[2].trim(), a: text(m[3]), b: text(m[4]) });
  }
  return out;
}

export const loadSchedule = (file = HTML) => parseSchedule(fs.readFileSync(file, 'utf8'));

const okGames = (n) => Number.isInteger(n) && n >= 0 && n <= 99;

// Returns a list of problems (empty = valid).
export function checkScores(data, schedule) {
  const problems = [];
  if (!data || typeof data !== 'object' || typeof data.scores !== 'object' || data.scores === null || Array.isArray(data.scores)) {
    return ['xmas-2026.json must be an object with a "scores" object'];
  }
  const keys = new Set(schedule.map((m) => m.key));
  for (const [k, v] of Object.entries(data.scores)) {
    if (!keys.has(k)) problems.push(`unknown match "${k}" (use "HH:MM Cn" from the page, e.g. "18:00 C2")`);
    if (!v || !okGames(v.a) || !okGames(v.b) || Object.keys(v).length !== 2) problems.push(`"${k}": score must be {"a": games, "b": games} with whole numbers 0–99`);
  }
  return problems;
}

// "18:00 C2 2-1" | "18:00 c2 2:1" | "18:00 C2 clear"  → { key, a, b } or { key, clear: true }
// The score is always written 桃花岛 (team a) first, as on the page.
export function parseCommand(cmd, schedule) {
  const m = cmd.trim().match(/^(\d{1,2}):(\d{2})\s+c(\d+)\s+(?:(\d{1,2})\s*[-:：]\s*(\d{1,2})|(clear|delete|清除))$/i);
  if (!m) throw new Error(`can't read "${cmd}". Use: "18:00 C2 2-1" (桃花岛 games first) or "18:00 C2 clear"`);
  const key = `${m[1].padStart(2, '0')}:${m[2]} C${Number(m[3])}`;
  const match = schedule.find((s) => s.key === key);
  if (!match) throw new Error(`no match at ${key}. Matches: ${schedule.map((s) => s.key).join(', ')}`);
  if (m[6]) return { key, match, clear: true };
  const a = Number(m[4]), b = Number(m[5]);
  return { key, match, a, b };
}

export function describe(match, s) {
  if (!s) return `${match.key} ${match.type} · ${match.a} vs ${match.b} · (no score)`;
  const res = s.a > s.b ? `${TEAMS.a} win` : s.b > s.a ? `${TEAMS.b} win` : 'draw';
  return `${match.key} ${match.type} · ${match.a} ${s.a}:${s.b} ${match.b} (${res})`;
}

export function totals(data, schedule) {
  let pa = 0, pb = 0, ga = 0, gb = 0, n = 0;
  for (const m of schedule) {
    const s = data.scores[m.key];
    if (!s) continue;
    n++; ga += s.a; gb += s.b;
    if (s.a > s.b) pa += 2; else if (s.b > s.a) pb += 2; else { pa++; pb++; }
  }
  return { pa, pb, net: ga - gb, done: n, total: schedule.length };
}
