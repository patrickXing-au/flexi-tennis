// Tests for scripts/score-command.js, run against a temporary copy of the repo.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';

function sandbox() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'flexi-'));
  fs.cpSync(new URL('..', import.meta.url), dir, { recursive: true, filter: (s) => !/[/\\](\.git|node_modules)([/\\]|$)/.test(s) });
  const run = (...args) => {
    const r = spawnSync('node', ['scripts/score-command.js', '--by', 'Pat', ...args], { cwd: dir, encoding: 'utf8' });
    return { code: r.status, out: r.stdout, err: r.stderr };
  };
  const data = () => JSON.parse(fs.readFileSync(path.join(dir, 'docs/data.json'), 'utf8'));
  const raw = () => fs.readFileSync(path.join(dir, 'docs/data.json'), 'utf8');
  return { dir, run, data, raw, done: () => fs.rmSync(dir, { recursive: true, force: true }) };
}

test('records a match, prints table and commit message', () => {
  const s = sandbox();
  const r = s.run('/tour Derek beat Frank 2-0');
  assert.equal(r.code, 0, r.err);
  assert.match(r.out, /✅ Recorded #3 Tour #28 · Derek def\. Frank 2-0/);
  assert.match(r.out, /Saved docs\/data\.json \(1 change/);
  assert.match(r.out, /Suggested commit message:\n {2}Tour #28 · Derek def\. Frank 2-0 \(by Pat\)/);
  const m = s.data().matches.at(-1);
  assert.deepEqual([m.winner, m.loser, m.score, m.by, m.tourNo], ['Derek', 'Frank', '2-0', 'Pat', 28]);
  s.done();
});

test('several commands in one run are saved together', () => {
  const s = sandbox();
  const r = s.run('/tour Derek beat Frank 2-0', '/fast4 Cathy beat John 4-2\n/addplayer Zoe');
  assert.equal(r.code, 0, r.err);
  assert.equal(s.data().matches.length, 4);
  assert.equal(s.data().players.at(-1).name, 'Zoe');
  assert.match(r.out, /3 results: /);
  s.done();
});

test('one bad command means nothing is written, exit code 1', () => {
  const s = sandbox();
  const before = s.raw();
  const r = s.run('/tour Derek beat Frank 2-0', '/tour Eric beat John 2-0');
  assert.equal(r.code, 1);
  assert.match(r.err, /⚠️ "Eric" matches Eric W, Eric S/);
  assert.match(r.err, /Nothing was saved/);
  assert.equal(s.raw(), before);
  s.done();
});

test('--dry-run previews without writing; read-only commands never write', () => {
  const s = sandbox();
  const before = s.raw();
  const r = s.run('--dry-run', '/tour Derek beat Frank 2-0');
  assert.equal(r.code, 0, r.err);
  assert.match(r.out, /dry run — nothing written/);
  assert.equal(s.raw(), before);
  const t = s.run('/table');
  assert.equal(t.code, 0);
  assert.match(t.out, /1\. East 15/);
  assert.equal(s.raw(), before);
  s.done();
});

test('no arguments prints help; unknown command fails', () => {
  const s = sandbox();
  assert.match(s.run().out, /npm run cmd/);
  const r = s.run('/scores');
  assert.equal(r.code, 1);
  assert.match(r.err, /Unknown command/);
  s.done();
});

test('pre-commit hook blocks an invalid data.json', () => {
  const s = sandbox();
  const git = (...a) => spawnSync('git', a, { cwd: s.dir, encoding: 'utf8' });
  git('init', '-q');
  git('config', 'user.email', 't@example.com');
  git('config', 'user.name', 'T');
  git('config', 'core.hooksPath', '.githooks');
  const d = s.data();
  d.matches.push({ id: 99, date: '2026-11-30', format: 'tour', winner: 'Nobody', loser: 'East', score: '2-0' });
  fs.writeFileSync(path.join(s.dir, 'docs/data.json'), JSON.stringify(d));
  git('add', '-A');
  const c = git('commit', '-q', '-m', 'bad');
  assert.notEqual(c.status, 0);
  assert.match(c.stdout + c.stderr, /Commit blocked/);
  s.done();
});
