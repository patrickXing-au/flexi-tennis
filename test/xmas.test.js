// Tests for the Christmas event score tool (scripts/xmas-score.js), run against a temporary copy of the repo.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { loadSchedule, parseCommand, checkScores } from '../scripts/xmas.js';

function sandbox() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'xmas-'));
  fs.cpSync(new URL('..', import.meta.url), dir, { recursive: true, filter: (s) => !/[/\\](\.git|node_modules)([/\\]|$)/.test(s) });
  fs.writeFileSync(path.join(dir, 'docs/xmas-2026.json'), JSON.stringify({ scores: {} }));
  const run = (...args) => {
    const r = spawnSync('node', ['scripts/xmas-score.js', ...args], { cwd: dir, encoding: 'utf8' });
    return { code: r.status, out: r.stdout, err: r.stderr };
  };
  const data = () => JSON.parse(fs.readFileSync(path.join(dir, 'docs/xmas-2026.json'), 'utf8'));
  return { run, data, done: () => fs.rmSync(dir, { recursive: true, force: true }) };
}

test('schedule has 28 uniquely keyed matches', () => {
  const s = loadSchedule();
  assert.equal(s.length, 28);
  assert.equal(new Set(s.map((m) => m.key)).size, 28);
  assert.deepEqual(s[1], { key: '18:00 C2', time: '18:00', court: 'C2', type: '男双', a: 'Frank / 空空', b: 'East / Mark' });
});

test('parses score commands', () => {
  const s = loadSchedule();
  assert.deepEqual(parseCommand('18:00 c2 2:1', s).a, 2);
  assert.equal(parseCommand('8:00 C2 2-1', s.map((m) => ({ ...m, key: m.key.replace('18:00', '08:00') }))).key, '08:00 C2');
  assert.equal(parseCommand('18:00 C2 clear', s).clear, true);
  assert.throws(() => parseCommand('18:00 C6 2-1', s), /no match at 18:00 C6/);
  assert.throws(() => parseCommand('Frank beat East', s), /can't read/);
});

test('records, changes and clears scores; totals follow the rules', () => {
  const x = sandbox();
  let r = x.run('18:00 C2 2-1', '18:30 C1 3-3');
  assert.equal(r.code, 0, r.err);
  assert.deepEqual(x.data().scores, { '18:00 C2': { a: 2, b: 1 }, '18:30 C1': { a: 3, b: 3 } });
  assert.match(r.out, /桃花岛 3 : 1 绝情谷 · net games 桃花岛 \+1 · 2\/28 played/);
  r = x.run('18:00 C2 1-4');
  assert.match(r.out, /Changed \(was 2:1\)/);
  assert.match(r.out, /桃花岛 1 : 3 绝情谷/);
  r = x.run('18:30 C1 clear');
  assert.deepEqual(x.data().scores, { '18:00 C2': { a: 1, b: 4 } });
  x.done();
});

test('dry run and bad commands save nothing', () => {
  const x = sandbox();
  assert.equal(x.run('--dry-run', '18:00 C2 2-1').code, 0);
  assert.deepEqual(x.data().scores, {});
  const r = x.run('18:00 C2 2-1', '23:00 C1 1-0');
  assert.equal(r.code, 1);
  assert.match(r.err, /⚠️ no match at 23:00 C1/);
  assert.deepEqual(x.data().scores, {});
  x.done();
});

test('checkScores rejects unknown matches and bad numbers', () => {
  const s = loadSchedule();
  assert.deepEqual(checkScores({ scores: { '18:00 C2': { a: 2, b: 1 } } }, s), []);
  assert.equal(checkScores({ scores: { '18:00 C9': { a: 2, b: 1 } } }, s).length, 1);
  assert.equal(checkScores({ scores: { '18:00 C2': { a: -1, b: 1 } } }, s).length, 1);
  assert.equal(checkScores({}, s).length, 1);
});
