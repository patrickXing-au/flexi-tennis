// Cloudflare Worker: Telegram webhook for the Flexi Tennis admin bot.
// - Only members of the private admin group (ADMIN_CHAT_ID) can use it: in that group, or by DM while a member.
// - Read commands (/table /power /recent /help) are answered straight away from the current data.json.
// - Write commands (/tour /fast4 /undo /delete /addplayer) are dry-run here first (instant ⚠️ on mistakes),
//   then handed to the GitHub Action via repository_dispatch, which saves data.json and edits the "⏳" reply.
//
// Secrets: TELEGRAM_BOT_TOKEN, TELEGRAM_WEBHOOK_SECRET, GITHUB_TOKEN (fine-grained, this repo, Contents: read & write)
// Vars:    GITHUB_REPO ("owner/repo"), BOT_USERNAME (without @), ADMIN_CHAT_ID (the admin group's id, e.g. -1001234567890)
import { applyCommand, parseCommand, WRITE_COMMANDS, HELP, UserError } from '../docs/league.js';

const MEMBER = new Set(['creator', 'administrator', 'member']);
const memberCache = new Map(); // userId -> { ok, at }
const MEMBER_TTL = 5 * 60 * 1000;

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    if (request.method !== 'POST' || url.pathname !== '/telegram') return new Response('Flexi Tennis bot', { status: 200 });
    if (!env.TELEGRAM_WEBHOOK_SECRET || request.headers.get('x-telegram-bot-api-secret-token') !== env.TELEGRAM_WEBHOOK_SECRET) {
      return new Response('Unauthorized', { status: 401 });
    }
    let update;
    try { update = await request.json(); } catch { return new Response('ok'); }
    try {
      await handleUpdate(update, env);
    } catch (e) {
      console.error('handleUpdate failed', e?.stack ?? e);
    }
    return new Response('ok'); // always 200 so Telegram doesn't retry
  },
};

export async function handleUpdate(update, env) {
  const msg = update.message;
  if (!msg?.text || msg.from?.is_bot) return;
  const chat = msg.chat;
  const isPrivate = chat.type === 'private';
  const reply = (text) => tg(env, 'sendMessage', {
    chat_id: chat.id, text, disable_web_page_preview: true,
    ...(isPrivate ? {} : { reply_parameters: { message_id: msg.message_id, allow_sending_without_reply: true } }),
  });

  // Setup helper: until ADMIN_CHAT_ID is configured, /chatid tells you the id to use.
  if (!env.ADMIN_CHAT_ID) {
    console.log(`chat ${chat.id} (${chat.type} ${chat.title ?? ''}) from user ${msg.from?.id}`);
    if (/^\/chatid\b/.test(msg.text)) await reply(`This chat's id: ${chat.id}`);
    return;
  }

  // Access control: the admin group itself, or a DM from a current member of it. Everything else is ignored.
  if (!isPrivate && String(chat.id) !== String(env.ADMIN_CHAT_ID)) return;
  if (isPrivate && !(await isAdmin(env, msg.from.id))) {
    await reply('This bot is for Flexi Tennis league admins only.');
    return;
  }

  const parsed = parseCommand(msg.text, { botUsername: env.BOT_USERNAME });
  if (!parsed) {
    if (isPrivate) await reply(HELP);
    return; // in the group, ignore anything that isn't for the bot
  }
  const canonical = parsed.cmd === 'unknown' ? msg.text : `/${parsed.cmd} ${parsed.args}`.trim();
  const sender = [msg.from.first_name, msg.from.last_name].filter(Boolean).join(' ') || 'admin';

  let data;
  try {
    data = await loadData(env);
  } catch (e) {
    console.error('loadData', e);
    await reply('⚠️ Couldn\'t read the league data right now. Please try again in a minute.');
    return;
  }

  // Dry run: catches typos, unknown or ambiguous names, bad scores and duplicates instantly.
  let result;
  try {
    result = applyCommand(data, canonical, { sender });
  } catch (e) {
    await reply(e instanceof UserError ? `⚠️ ${e.message}` : '⚠️ Something went wrong. Please try again.');
    if (!(e instanceof UserError)) console.error('applyCommand', e);
    return;
  }
  if (!WRITE_COMMANDS.has(parsed.cmd) || !result.changed) {
    await reply(result.reply + (env.SITE_URL && ['table', 'power', 'recent'].includes(parsed.cmd) ? `\n${env.SITE_URL}` : ''));
    return;
  }

  const ack = await reply('⏳ Recording…');
  const ackMessageId = ack?.result?.message_id ?? null;
  const res = await fetch(`https://api.github.com/repos/${env.GITHUB_REPO}/dispatches`, {
    method: 'POST',
    headers: githubHeaders(env),
    body: JSON.stringify({ event_type: 'score', client_payload: { text: canonical, senderName: sender, chatId: chat.id, ackMessageId } }),
  });
  if (!res.ok) {
    console.error('dispatch failed', res.status, await res.text());
    const text = '⚠️ Couldn\'t send that to GitHub. Nothing was saved — please try again.';
    if (ackMessageId) await tg(env, 'editMessageText', { chat_id: chat.id, message_id: ackMessageId, text });
    else await reply(text);
  }
}

async function isAdmin(env, userId) {
  const hit = memberCache.get(userId);
  if (hit && Date.now() - hit.at < MEMBER_TTL) return hit.ok;
  const r = await tg(env, 'getChatMember', { chat_id: env.ADMIN_CHAT_ID, user_id: userId });
  const s = r?.result;
  const ok = !!r?.ok && (MEMBER.has(s?.status) || (s?.status === 'restricted' && s?.is_member === true));
  memberCache.set(userId, { ok, at: Date.now() });
  return ok;
}

/** Latest data.json straight from the repo (the contents API isn't cached like raw.githubusercontent.com). */
async function loadData(env) {
  const res = await fetch(`https://api.github.com/repos/${env.GITHUB_REPO}/contents/docs/data.json?ref=main`, {
    headers: { ...githubHeaders(env), accept: 'application/vnd.github.raw+json' },
  });
  if (!res.ok) throw new Error(`GitHub ${res.status}`);
  return res.json();
}

function githubHeaders(env) {
  return {
    authorization: `Bearer ${env.GITHUB_TOKEN}`,
    accept: 'application/vnd.github+json',
    'x-github-api-version': '2022-11-28',
    'user-agent': 'flexi-tennis-bot',
    'content-type': 'application/json',
  };
}

async function tg(env, method, body) {
  const res = await fetch(`https://api.telegram.org/bot${env.TELEGRAM_BOT_TOKEN}/${method}`, {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body),
  });
  const json = await res.json().catch(() => null);
  if (!json?.ok) console.error(`telegram ${method} failed`, json?.description);
  return json;
}

export const _test = { memberCache };
