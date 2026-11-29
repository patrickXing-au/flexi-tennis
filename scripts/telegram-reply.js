// Sends the result of a bot command back to Telegram: edits the "⏳ Recording…" message, or sends a new one.
// Env: TELEGRAM_BOT_TOKEN, PAYLOAD ({ chatId, ackMessageId }), REPLY_FILE (defaults to $RUNNER_TEMP/reply.txt).
import fs from 'node:fs';
import path from 'node:path';

const { TELEGRAM_BOT_TOKEN: token, RUNNER_TEMP: tmp } = process.env;
const payload = JSON.parse(process.env.PAYLOAD ?? '{}');
const file = process.env.REPLY_FILE ?? path.join(tmp ?? '.', 'reply.txt');
const text = fs.existsSync(file) && fs.readFileSync(file, 'utf8').trim() ? fs.readFileSync(file, 'utf8').trim() : '⚠️ Something went wrong saving that. Please try again.';

if (!token || !payload.chatId) {
  console.log(`(no Telegram target) ${text}`);
} else {
  const call = (method, body) => fetch(`https://api.telegram.org/bot${token}/${method}`, {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body),
  }).then((r) => r.json());
  let res = payload.ackMessageId
    ? await call('editMessageText', { chat_id: payload.chatId, message_id: payload.ackMessageId, text, disable_web_page_preview: true })
    : { ok: false };
  if (!res.ok) res = await call('sendMessage', { chat_id: payload.chatId, text, disable_web_page_preview: true });
  if (!res.ok) { console.error('Telegram error', res.description); process.exitCode = 1; }
}
