// Validates docs/data.json and prints the computed tables. Exits 1 on problems (used by CI).
//   node scripts/check-data.js [path]
import fs from 'node:fs';
import { checkData, standings, powerRanking } from '../docs/league.js';
import { JSON_FILE, loadSchedule, checkScores } from './xmas.js';

const file = process.argv[2] ?? new URL('../docs/data.json', import.meta.url);
let data;
try {
  data = JSON.parse(fs.readFileSync(file, 'utf8'));
} catch (e) {
  console.error(`❌ data.json is not valid JSON: ${e.message}`);
  process.exit(1);
}
const problems = checkData(data);
if (problems.length) {
  console.error(`❌ ${problems.length} problem(s) in data.json:`);
  for (const p of problems) console.error(`  - ${p}`);
  process.exit(1);
}
console.log('✅ data.json is valid\n\n总积分榜');
for (const r of standings(data)) console.log(`${String(r.rank).padStart(2)}. ${r.name.padEnd(10)} ${r.wins}-${r.losses}  T${r.tourPoints} F${r.fast4Points} = ${r.totalPoints}`);
console.log('\n实力榜');
for (const r of powerRanking(data)) console.log(`${String(r.rank).padStart(2)}. ${r.name.padEnd(10)} ${r.power.toFixed(1)}`);

// Christmas event scores (docs/xmas-2026.json), checked only when checking the real repo files.
if (!process.argv[2] && fs.existsSync(JSON_FILE)) {
  let x;
  try {
    x = JSON.parse(fs.readFileSync(JSON_FILE, 'utf8'));
  } catch (e) {
    console.error(`❌ xmas-2026.json is not valid JSON: ${e.message}`);
    process.exit(1);
  }
  const xp = checkScores(x, loadSchedule());
  if (xp.length) {
    console.error(`❌ ${xp.length} problem(s) in xmas-2026.json:`);
    for (const p of xp) console.error(`  - ${p}`);
    process.exit(1);
  }
  console.log(`\n✅ xmas-2026.json is valid (${Object.keys(x.scores).length} score(s))`);
}
