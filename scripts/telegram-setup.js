// One-off Telegram setup: points the bot at the Worker and registers the command menu.
// Run in your own terminal so the token stays private:
//   TELEGRAM_BOT_TOKEN=123:abc TELEGRAM_WEBHOOK_SECRET=<same as the Worker secret> \
//     node scripts/telegram-setup.js https://flexi-tennis-bot.<you>.workers.dev
const { TELEGRAM_BOT_TOKEN: token, TELEGRAM_WEBHOOK_SECRET: secret } = process.env;
const worker = process.argv[2];
if (!token || !secret || !/^https:\/\//.test(worker ?? '')) {
  console.error('Usage: TELEGRAM_BOT_TOKEN=… TELEGRAM_WEBHOOK_SECRET=… node scripts/telegram-setup.js https://<worker>.workers.dev');
  process.exit(1);
}
const call = async (method, body = {}) => {
  const r = await (await fetch(`https://api.telegram.org/bot${token}/${method}`, {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body),
  })).json();
  if (!r.ok) throw new Error(`${method}: ${r.description}`);
  return r.result;
};
const me = await call('getMe');
console.log(`Bot: @${me.username}`);
await call('setWebhook', {
  url: `${worker.replace(/\/$/, '')}/telegram`, secret_token: secret,
  allowed_updates: ['message'], drop_pending_updates: true,
});
console.log('Webhook set.');
await call('setMyCommands', { commands: [
  { command: 'tour', description: 'Record a Tour match: /tour East beat Eric W 2-0' },
  { command: 'fast4', description: 'Record a Fast4 match: /fast4 Amy beat Bob 4-2' },
  { command: 'undo', description: 'Remove the last recorded match' },
  { command: 'delete', description: 'Remove a match by number: /delete 12' },
  { command: 'addplayer', description: 'Add a player: /addplayer Name' },
  { command: 'table', description: '总积分榜 overall standings' },
  { command: 'power', description: '实力榜 power ranking' },
  { command: 'recent', description: 'Latest results' },
  { command: 'help', description: 'How to use the bot' },
] });
console.log('Command menu set.');
const info = await call('getWebhookInfo');
console.log(`Webhook: ${info.url} · pending ${info.pending_update_count}${info.last_error_message ? ` · last error: ${info.last_error_message}` : ''}`);
console.log(`\nNext: set BOT_USERNAME = "${me.username}" in wrangler.toml and redeploy.`);
