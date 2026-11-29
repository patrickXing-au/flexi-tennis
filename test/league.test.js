import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  parseResult, parseCommand, applyCommand, standings, powerRanking, findPlayer, checkData, formatData, UserError,
} from '../docs/league.js';

const real = () => JSON.parse(fs.readFileSync(new URL('../docs/data.json', import.meta.url), 'utf8'));
const NOW = new Date('2026-11-30T09:00:00+11:00'); // 30 Nov, Sydney
const blank = (names = ['East', 'Eric W', 'Eric S', 'David', '王斯']) => ({
  league: 'Test', rules: { tourWin: 2, tourLoss: 1, fast4Win: 1, fast4Loss: 0 }, players: names.map((name) => ({ name })), matches: [],
});

test('seed data reproduces the 2026-11-29 standings image', () => {
  const d = real();
  assert.deepEqual(checkData(d), []);
  const t = Object.fromEntries(standings(d).map((r) => [r.name, r]));
  const row = (n) => [t[n].rank, t[n].played, `${t[n].wins}-${t[n].losses}`, t[n].tourPoints, t[n].fast4Points, t[n].totalPoints];
  assert.deepEqual(row('East'), [1, 8, '5-3', 13, 2, 15]);
  assert.deepEqual(row('Eric W'), [2, 12, '2-10', 12, 1, 13]);
  assert.deepEqual(row('Derek'), [3, 5, '5-0', 10, 0, 10]);
  assert.deepEqual(row('Frank').slice(0, 1), [4]);
  assert.deepEqual(row('MiCh.').slice(0, 1), [4]); // shared rank
  assert.equal(t.Inna.totalPoints, 0);
  assert.equal(standings(d).length, 24);
  const p = powerRanking(d);
  assert.deepEqual([p[0].name, p[0].power], ['Derek', 85.7]);
  assert.equal(p.find((r) => r.name === 'East').power, 60);
});

test('parseResult understands the common ways of writing a result', () => {
  const today = '2026-11-30';
  const ok = (s) => { const r = parseResult(s, { today }); return [r.winner, r.loser, r.score, r.date]; };
  assert.deepEqual(ok('East beat Eric W 2-0'), ['East', 'Eric W', '2-0', today]);
  assert.deepEqual(ok('East beat Eric W 0-2'), ['East', 'Eric W', '2-0', today]); // verb wins, score flipped
  assert.deepEqual(ok('Eric W lost to East 0:2'), ['East', 'Eric W', '2-0', today]);
  assert.deepEqual(ok('East vs Eric W 1-2'), ['Eric W', 'East', '2-1', today]);
  assert.deepEqual(ok('East 2:0 Eric W'), ['East', 'Eric W', '2-0', today]);
  assert.deepEqual(ok('David 0：2 East'), ['East', 'David', '2-0', today]);
  assert.deepEqual(ok('East赢了Eric W 2:0'), ['East', 'Eric W', '2-0', today]);
  assert.deepEqual(ok('王斯输给Derek 0-2 昨天'), ['Derek', '王斯', '2-0', '2026-11-29']);
  assert.deepEqual(ok('Derek beat Frank 6-4 3-6 10-8 yesterday'), ['Derek', 'Frank', '6-4 3-6 10-8', '2026-11-29']);
  assert.deepEqual(ok('Derek beat Frank 2-1 on 2026-11-20'), ['Derek', 'Frank', '2-1', '2026-11-20']);
  assert.match(parseResult('East beat Eric W', { today }).error, /No score/);
  assert.match(parseResult('East vs Eric W 2-2', { today }).error, /tied/);
  assert.match(parseResult('East beat Eric W 2-0 2026-12-25', { today }).error, /future/);
});

test('parseCommand: slash, @bot suffix, Chinese keywords, bare result lines', () => {
  const p = (s) => parseCommand(s, { botUsername: 'FlexiBot' });
  assert.deepEqual(p('/tour East beat Eric W 2-0'), { cmd: 'tour', args: 'East beat Eric W 2-0' });
  assert.deepEqual(p('/tour@FlexiBot East beat Eric W 2-0'), { cmd: 'tour', args: 'East beat Eric W 2-0' });
  assert.deepEqual(p('@FlexiBot 正式 East赢了Eric W 2:0'), { cmd: 'tour', args: 'East赢了Eric W 2:0' });
  assert.deepEqual(p('快四East赢了David 4-2'), { cmd: 'fast4', args: 'East赢了David 4-2' });
  assert.deepEqual(p('/addplayer Zoe'), { cmd: 'addplayer', args: 'Zoe' });
  assert.deepEqual(p('/table'), { cmd: 'table', args: '' });
  assert.deepEqual(p('East 2:0 Eric W'), { cmd: 'tour', args: 'East 2:0 Eric W' });
  assert.equal(p('/tourney').cmd, 'unknown');
  assert.equal(p('hello there'), null);
});

test('record, points reply, duplicate, undo, delete', () => {
  let d = blank();
  let r = applyCommand(d, '/tour East beat Eric W 2-0', { sender: 'Pat', now: NOW });
  assert.ok(r.changed);
  assert.match(r.reply, /Recorded #1 Tour #1 · East def\. Eric W 2-0/);
  assert.match(r.reply, /East \+2 \(2\) · Eric W \+1 \(1\)/);
  assert.equal(d.matches.length, 0, 'input is not mutated');
  d = r.data;
  assert.equal(d.matches[0].by, 'Pat');

  assert.throws(() => applyCommand(d, '/tour East 2:0 Eric W', { now: NOW }), /recorded already/);
  d = applyCommand(d, '/fast4 David beat East 4-2', { now: NOW }).data;
  const t = Object.fromEntries(standings(d).map((x) => [x.name, x]));
  assert.deepEqual([t.East.played, t.East.fast4Points, t.David.played, t.David.fast4Points], [1, 0, 0, 1]); // Fast4 isn't a Tour match

  r = applyCommand(d, '/undo', { now: NOW });
  assert.match(r.reply, /Removed #2 Fast4/);
  d = r.data;
  assert.equal(d.matches.find((m) => m.id === 2).deleted, true);
  d = applyCommand(d, '/tour David beat East 2-1', { now: NOW }).data;
  assert.equal(d.matches.at(-1).id, 3);
  assert.equal(d.matches.at(-1).tourNo, 2);
  d = applyCommand(d, '/delete 1', { now: NOW }).data;
  assert.equal(standings(d).find((x) => x.name === 'Eric W').played, 0);
  assert.throws(() => applyCommand(d, '/delete 1', { now: NOW }), /not found/);
  assert.deepEqual(checkData(d), []);
});

test('undo refuses matches older than 48h', () => {
  const d = applyCommand(blank(), '/tour East beat David 2-0', { now: NOW }).data;
  assert.throws(() => applyCommand(d, '/undo', { now: new Date(NOW.getTime() + 49 * 36e5) }), /older than 48h/);
});

test('names: ambiguous, unknown, add player', () => {
  const d = blank();
  assert.match(findPlayer(d, 'Eric').error, /Eric W, Eric S/);
  assert.equal(findPlayer(d, 'eric w').player.name, 'Eric W');
  assert.equal(findPlayer(d, '王').player.name, '王斯');
  assert.throws(() => applyCommand(d, '/tour Eric beat David 2-0', { now: NOW }), /more specific/);
  assert.throws(() => applyCommand(d, '/tour Zoe beat David 2-0', { now: NOW }), /\/addplayer Zoe/);
  const r = applyCommand(d, '/addplayer Zoe', { now: NOW });
  assert.equal(r.data.players.at(-1).name, 'Zoe');
  assert.throws(() => applyCommand(r.data, '/addplayer zoe', { now: NOW }), /already exists/);
  assert.ok(applyCommand(r.data, '/tour Zoe beat David 2-0', { now: NOW }).changed);
});

test('read commands do not change data; errors are UserErrors', () => {
  const d = real();
  for (const c of ['/table', '/power', '/recent', '/help']) assert.equal(applyCommand(d, c, { now: NOW }).changed, false);
  assert.match(applyCommand(d, '/table', { now: NOW }).reply, /1\. East 15/);
  assert.throws(() => applyCommand(d, '/nope', { now: NOW }), UserError);
});

test('checkData catches bad hand edits; formatData round-trips', () => {
  const d = real();
  assert.equal(JSON.stringify(JSON.parse(formatData(d))), JSON.stringify(d));
  const bad = structuredClone(d);
  bad.matches.push({ id: 1, date: '2026-13-01', format: 'pro', winner: 'Nobody', loser: 'East', score: '0-2' });
  const errs = checkData(bad).join('\n');
  for (const re of [/unique/, /invalid date/, /format/, /unknown player "Nobody"/, /winner's side/]) assert.match(errs, re);
});
