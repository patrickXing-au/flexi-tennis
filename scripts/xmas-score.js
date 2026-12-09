// Records scores for the Christmas team event in docs/xmas-2026.json (shared by everyone who opens the page).
//   npm run xmas -- "18:00 C2 2-1"                 # 桃花岛 2 games, 绝情谷 1 game
//   npm run xmas -- "18:00 C2 2-1" "18:30 C1 3-3"  # several at once: all saved, or none if any fails
//   npm run xmas -- "18:00 C2 clear"               # remove a score
//   npm run xmas -- --dry-run "18:00 C2 2-1"       # preview, writes nothing
//   npm run xmas -- list                           # all matches and scores
// Exit codes: 0 = done, 1 = rejected (nothing saved).
import fs from 'node:fs';
import { JSON_FILE, TEAMS, loadSchedule, parseCommand, checkScores, describe, totals } from './xmas.js';

const args = process.argv.slice(2);
const dry = args.includes('--dry-run');
const cmds = args.filter((a) => a !== '--dry-run').flatMap((a) => a.split('\n')).map((a) => a.trim()).filter(Boolean);

const schedule = loadSchedule();
const data = fs.existsSync(JSON_FILE) ? JSON.parse(fs.readFileSync(JSON_FILE, 'utf8')) : { scores: {} };
data.scores ??= {};

const board = () => {
  const t = totals(data, schedule);
  return `${TEAMS.a} ${t.pa} : ${t.pb} ${TEAMS.b} · net games ${TEAMS.a} ${t.net > 0 ? '+' : ''}${t.net} · ${t.done}/${t.total} played`;
};

if (!cmds.length || (cmds.length === 1 && cmds[0] === 'list')) {
  if (!cmds.length) console.log('Usage: npm run xmas -- "18:00 C2 2-1"   (桃花岛 games first)\n');
  for (const m of schedule) console.log(describe(m, data.scores[m.key]));
  console.log('\n' + board());
  process.exit(0);
}

const lines = [];
try {
  for (const c of cmds) {
    const r = parseCommand(c, schedule);
    if (r.clear) {
      if (!data.scores[r.key]) throw new Error(`${r.key} has no score to clear`);
      delete data.scores[r.key];
      lines.push(`Cleared ${r.key} ${r.match.type} · ${r.match.a} vs ${r.match.b}`);
    } else {
      const was = data.scores[r.key];
      data.scores[r.key] = { a: r.a, b: r.b };
      lines.push(`${was ? `Changed (was ${was.a}:${was.b}) ` : ''}${describe(r.match, data.scores[r.key])}`);
    }
  }
} catch (e) {
  console.error(`⚠️ ${e.message}\nNothing saved.`);
  process.exit(1);
}

const problems = checkScores(data, schedule);
if (problems.length) {
  console.error(`⚠️ ${problems.join('\n⚠️ ')}\nNothing saved.`);
  process.exit(1);
}

// Keep scores in schedule order so diffs stay readable.
const ordered = {};
for (const m of schedule) if (data.scores[m.key]) ordered[m.key] = data.scores[m.key];
data.scores = ordered;

for (const l of lines) console.log(`✅ ${l}`);
console.log('\n' + board());
if (dry) {
  console.log('\n(dry run — nothing saved)');
} else {
  fs.writeFileSync(JSON_FILE, JSON.stringify(data, null, 2) + '\n');
  console.log(`\nSaved docs/xmas-2026.json\nSuggested commit message:\n  Xmas: ${lines.join('; ')}`);
}
