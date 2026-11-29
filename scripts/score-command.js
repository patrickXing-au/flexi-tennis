// Command-line tool for updating docs/data.json. This is how admins (and their AI agents) record results.
//
//   npm run cmd -- "/tour East beat Eric W 2-0"
//   npm run cmd -- "/tour Derek beat Frank 2-1 yesterday" "/fast4 Amy beat Bob 4-2"   # several in one go
//   npm run cmd -- --dry-run "/tour Derek beat Frank 2-0"                                # preview, writes nothing
//   npm run cmd -- "/table"          # also /power, /recent, /help (read-only)
//   printf '/tour …\n/fast4 …\n' | npm run cmd -- -                                     # commands from stdin
//
// Options: --dry-run  preview only · --by "Name"  who is recording (default: git user.name)
// All commands in one run are applied together: if any fails, nothing is written.
// Exit codes: 0 ok · 1 a command was rejected (message starts with ⚠️) · 2 unexpected error.
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';
import { applyCommand, checkData, formatData, standings, HELP, UserError } from '../docs/league.js';

const FILE = new URL('../docs/data.json', import.meta.url);

function gitUser() {
  try { return execFileSync('git', ['config', 'user.name'], { encoding: 'utf8' }).trim(); } catch { return ''; }
}

function parseArgs(argv) {
  const opts = { dryRun: false, by: '', commands: [] };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--dry-run' || a === '-n') opts.dryRun = true;
    else if (a === '--by') opts.by = argv[++i] ?? '';
    else if (a === '-') opts.commands.push(...fs.readFileSync(0, 'utf8').split(/\r?\n/));
    else opts.commands.push(...a.split(/\r?\n/));
  }
  opts.commands = opts.commands.map((c) => c.trim()).filter((c) => c && !c.startsWith('#'));
  opts.by = (opts.by || gitUser() || 'admin').replace(/[\r\n]+/g, ' ').trim().slice(0, 40);
  return opts;
}

function main() {
  const opts = parseArgs(process.argv.slice(2));
  if (!opts.commands.length) {
    console.log(HELP);
    return 0;
  }
  const original = JSON.parse(fs.readFileSync(FILE, 'utf8'));
  let data = original;
  const summaries = [];
  for (const cmd of opts.commands) {
    try {
      const r = applyCommand(data, cmd, { sender: opts.by });
      console.log(`${r.reply}\n`);
      if (r.changed) {
        data = r.data;
        summaries.push(r.summary);
      }
    } catch (e) {
      if (!(e instanceof UserError)) throw e;
      console.error(`⚠️ ${e.message}\n   in: ${cmd}`);
      if (summaries.length || opts.commands.length > 1) console.error('Nothing was saved (all commands in a run are saved together, or not at all).');
      return 1;
    }
  }
  if (!summaries.length) return 0;

  const problems = checkData(data);
  if (problems.length) {
    console.error(`⚠️ Not saved — the result would break data.json:\n  - ${problems.join('\n  - ')}`);
    return 1;
  }
  if (opts.dryRun) {
    console.log(`(dry run — nothing written. ${summaries.length} change(s) would be saved.)`);
  } else {
    fs.writeFileSync(FILE, formatData(data));
    console.log(`Saved docs/data.json (${summaries.length} change(s)).`);
  }
  console.log('\nTop of the table now:');
  for (const r of standings(data).slice(0, 8)) console.log(`  ${r.rank}. ${r.name} ${r.totalPoints} pts (${r.wins}-${r.losses})`);
  const subject = summaries.length === 1 ? summaries[0] : `${summaries.length} results: ${summaries.map((s) => s.replace(/ \(by .*\)$/, '')).join('; ')}`;
  console.log(`\nSuggested commit message:\n  ${subject.slice(0, 200)}`);
  return 0;
}

try {
  process.exitCode = main();
} catch (e) {
  console.error('Unexpected error:', e?.stack ?? e);
  process.exitCode = 2;
}
