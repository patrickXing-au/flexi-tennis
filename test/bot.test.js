// Worker + score-command tests with fake Telegram / GitHub. No network.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import worker, { handleUpdate, _test } from '../worker/telegram.js';

const DATA = fs.readFileSync(new URL('../docs/data.json', import.meta.url), 'utf8');
const ENV = {
  TELEGRAM_BOT_TOKEN: 'tg-token', TELEGRAM_WEBHOOK_SECRET: 'hook-secret', GITHUB_TOKEN: 'gh-token',
  GITHUB_REPO: 'owner/flexi-tennis', BOT_USERNAME: 'FlexiBot', ADMIN_CHAT_ID: '-100777', SITE_URL: 'https://example.test/',
};
const GROUP = { id: -100777, type: 'supergroup', title: 'Admins' };
const msg = (text, { chat = GROUP, from = { id: 42, first_name: 'Pat' } } = {}) => ({ update_id: 1, message: { message_id: 10, text, chat, from } });

/** Installs a fake fetch; returns the list of calls. */
function fakeFetch({ member = 'member', dispatchOk = true } = {}) {
  const calls = [];
  globalThis.fetch = async (url, init = {}) => {
    const body = init.body ? JSON.parse(init.body) : null;
    calls.push({ url: String(url), body, headers: init.headers });
    const json = (o, status = 200) => new Response(JSON.stringify(o), { status, headers: { 'content-type': 'application/json' } });
    if (String(url).includes('/contents/docs/data.json')) return new Response(DATA, { status: 200 });
    if (String(url).endsWith('/dispatches')) return new Response(null, { status: dispatchOk ? 204 : 403 });
    if (String(url).includes('/getChatMember')) return json({ ok: true, result: { status: member } });
    if (String(url).includes('api.telegram.org')) return json({ ok: true, result: { message_id: 99 } });
    return json({}, 404);
  };
  return calls;
}
const sent = (calls) => calls.filter((c) => c.url.includes('/sendMessage')).map((c) => c.body.text);
const dispatched = (calls) => calls.filter((c) => c.url.endsWith('/dispatches')).map((c) => c.body);

test('webhook rejects a wrong secret and ignores non-POST', async () => {
  fakeFetch();
  const req = (secret) => new Request('https://w.test/telegram', { method: 'POST', headers: { 'x-telegram-bot-api-secret-token': secret }, body: JSON.stringify(msg('/table')) });
  assert.equal((await worker.fetch(req('nope'), ENV)).status, 401);
  assert.equal((await worker.fetch(req('hook-secret'), ENV)).status, 200);
  assert.equal((await worker.fetch(new Request('https://w.test/'), ENV)).status, 200);
});

test('read command in the admin group replies with the table, no dispatch', async () => {
  const calls = fakeFetch();
  await handleUpdate(msg('/table@FlexiBot'), ENV);
  assert.match(sent(calls)[0], /1\. East 15/);
  assert.match(sent(calls)[0], /example\.test/);
  assert.equal(dispatched(calls).length, 0);
});

test('write command: acks then dispatches a canonical command', async () => {
  const calls = fakeFetch();
  await handleUpdate(msg('@FlexiBot 正式 Derek赢了Frank 2:0'), ENV);
  assert.deepEqual(sent(calls), ['⏳ Recording…']);
  const [d] = dispatched(calls);
  assert.equal(d.event_type, 'score');
  assert.deepEqual(d.client_payload, { text: '/tour Derek赢了Frank 2:0', senderName: 'Pat', chatId: -100777, ackMessageId: 99 });
  assert.equal(calls.find((c) => c.url.endsWith('/dispatches')).headers.authorization, 'Bearer gh-token');
});

test('mistakes are caught by the dry run and never dispatched', async () => {
  const calls = fakeFetch();
  await handleUpdate(msg('/tour Eric beat Derek 2-0'), ENV);
  await handleUpdate(msg('/tour Zoe beat Derek 2-0'), ENV);
  await handleUpdate(msg('/tour Derek beat Frank'), ENV);
  const out = sent(calls);
  assert.match(out[0], /⚠️ "Eric" matches Eric W, Eric S/);
  assert.match(out[1], /⚠️ .*\/addplayer Zoe/);
  assert.match(out[2], /⚠️ No score/);
  assert.equal(dispatched(calls).length, 0);
});

test('other groups are ignored; ordinary group chat is ignored', async () => {
  const calls = fakeFetch();
  await handleUpdate(msg('/table', { chat: { id: -100999, type: 'group' } }), ENV);
  await handleUpdate(msg('see you at 6pm'), ENV);
  assert.equal(calls.length, 0);
});

test('DMs: members allowed (cached), non-members refused', async () => {
  _test.memberCache.clear();
  const dm = (id) => ({ chat: { id, type: 'private' }, from: { id, first_name: 'X' } });
  let calls = fakeFetch({ member: 'left' });
  await handleUpdate(msg('/table', dm(7)), ENV);
  assert.match(sent(calls)[0], /admins only/);

  calls = fakeFetch({ member: 'administrator' });
  await handleUpdate(msg('Derek 2:0 Frank', dm(8)), ENV); // bare result line in a DM = /tour
  assert.equal(dispatched(calls)[0].client_payload.text, '/tour Derek 2:0 Frank');
  await handleUpdate(msg('/power', dm(8)), ENV);
  assert.equal(calls.filter((c) => c.url.includes('getChatMember')).length, 1, 'membership is cached');
});

test('dispatch failure tells the admin nothing was saved', async () => {
  const calls = fakeFetch({ dispatchOk: false });
  await handleUpdate(msg('/tour Derek beat Frank 2-0'), ENV);
  const edit = calls.find((c) => c.url.includes('/editMessageText'));
  assert.match(edit.body.text, /Nothing was saved/);
});

test('before ADMIN_CHAT_ID is set, only /chatid answers', async () => {
  const calls = fakeFetch();
  await handleUpdate(msg('/table'), { ...ENV, ADMIN_CHAT_ID: '' });
  await handleUpdate(msg('/chatid'), { ...ENV, ADMIN_CHAT_ID: '' });
  assert.deepEqual(sent(calls), ['This chat\'s id: -100777']);
});

test('score-command.js saves data.json and writes Action outputs', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'flexi-'));
  fs.cpSync(new URL('..', import.meta.url), dir, { recursive: true, filter: (s) => !s.includes('.git') && !s.includes('node_modules') });
  const run = (text) => execFileSync('node', ['scripts/score-command.js'], {
    cwd: dir, env: { ...process.env, PAYLOAD: JSON.stringify({ text, senderName: 'Pat\nEvil' }), RUNNER_TEMP: dir },
  }).toString();
  run('/tour Derek beat Frank 2-0');
  const read = (f) => fs.readFileSync(path.join(dir, f), 'utf8');
  assert.equal(read('changed'), 'true');
  assert.match(read('reply.txt'), /✅ Recorded #3 Tour #28/);
  assert.match(read('commit-msg.txt'), /^Tour #28 · Derek def\. Frank 2-0 \(by Pat Evil\)/);
  const saved = JSON.parse(read('docs/data.json'));
  assert.equal(saved.matches.at(-1).winner, 'Derek');

  run('/tour Nobody beat Frank 2-0');
  assert.equal(read('changed'), 'false');
  assert.match(read('reply.txt'), /⚠️/);
  fs.rmSync(dir, { recursive: true, force: true });
});
