# 🎾 Flexi Tennis Singles Tour

A static league page (总积分榜 overall standings, 实力榜 power ranking, results), hosted free on GitHub Pages.
All data is in one file: [`docs/data.json`](docs/data.json). The page computes every table from it in the browser.

## Updating results

### Edit on github.com (works now)

Open `docs/data.json` → ✏️ Edit → add one line at the end of `"matches"` (remember the comma on the line before) → Commit.

```json
{"id":3,"tourNo":28,"date":"2026-12-01","format":"tour","winner":"Derek","loser":"Frank","score":"2-0","by":"Pat"}
```

- `format`: `"tour"` (正式 / regular season) or `"fast4"` (快四). Fast4 matches have no `tourNo`.
- `score`: from the **winner's** side. Sets won (`"2-0"`) or games (`"6-4 6-3"`).
- `winner` / `loser`: must match a name in `"players"` exactly. Add a new player as `{"name":"Zoe"}`.
- To remove a match, add `"deleted":true` to it instead of deleting the line.

The page updates about a minute after the commit. A ❌ on the commit means `data.json` has a problem; the "Check data" run says what.

### Telegram bot (admins)

Members of the private admin group message the bot, and it updates `data.json` for them:

| Message | Does |
|---|---|
| `/tour East beat Eric W 2-0` (`正式`) | Record a Tour match (next Tour #, today's date) |
| `/fast4 Amy beat Bob 4-2` (`快四`) | Record a Fast4 match |
| also `East 2:0 Eric W`, `East赢了Eric W 2:0`, `… yesterday`, `… 2026-11-28` | |
| `/undo` (`撤销`) | Remove the last recorded match (within 48h) |
| `/delete 12` | Remove match #12 |
| `/addplayer Zoe` | Add a player |
| `/table` · `/power` · `/recent` | Show standings, power ranking, latest results |

In the group, Chinese keywords need an @mention: `@YourBot 正式 East赢了Eric W 2:0`. In a DM to the bot, a plain result line works.
Mistakes (unknown or ambiguous names, missing score, duplicates) get an instant ⚠️ and nothing is saved.

How it works: Telegram → Cloudflare Worker (`worker/telegram.js`, checks the sender is in the admin group) →
GitHub Action (`score-bot.yml`, saves `data.json`, replies in Telegram) → page redeploys (~1 min).

#### One-off setup

1. **Bot:** in Telegram, message @BotFather → `/newbot`. Keep the token private.
2. **Admin group:** create a private group, add the admins and the bot. In group settings, let only the owner add members.
3. **GitHub token:** github.com → Settings → Developer settings → Fine-grained tokens → Generate.
   Repository access: *Only select repositories* → `flexi-tennis`. Permissions: **Contents: Read and write**. Nothing else.
4. **Repo secret:** this repo → Settings → Secrets and variables → Actions → New secret `TELEGRAM_BOT_TOKEN` = the bot token.
5. **Worker** (free Cloudflare account):
   ```bash
   npx wrangler login
   npx wrangler secret put TELEGRAM_BOT_TOKEN       # the bot token
   npx wrangler secret put TELEGRAM_WEBHOOK_SECRET  # any long random string, e.g. from: openssl rand -hex 32
   npx wrangler secret put GITHUB_TOKEN             # the fine-grained token from step 3
   npx wrangler deploy                              # prints https://flexi-tennis-bot.<you>.workers.dev
   ```
6. **Connect Telegram** (in your own terminal, so the token stays private):
   ```bash
   TELEGRAM_BOT_TOKEN=… TELEGRAM_WEBHOOK_SECRET=… node scripts/telegram-setup.js https://flexi-tennis-bot.<you>.workers.dev
   ```
7. **Group id:** send `/chatid` in the admin group. Put the id in `wrangler.toml` as `ADMIN_CHAT_ID`, and the bot's
   username as `BOT_USERNAME`, then `npx wrangler deploy` again.
8. In @BotFather → `/setjoingroups` → Disable, so the bot can't be added to other groups.
9. **Test:** `/table` in the group, then `/tour` a test match, check the page, then `/undo`.

Adding or removing an admin = adding them to or removing them from the Telegram group. Logs: `npx wrangler tail`.

## Rules

- 常规赛 = Tour matches (only these count towards played and W-L).
- Tour points: win 2, loss 1. Fast4 points: win 1, loss 0. Configured in `data.json` → `rules`.
- 总积分 = Tour points + Fast4 points.
- 实力指数 = (Tour wins + 1) ÷ (Tour played + 2) × 100.
- Season totals from before this site are stored as each player's `baseline`.

## Development

```bash
npm test                    # node:test, no dependencies
node scripts/check-data.js  # validate data.json and print the tables
npm run serve               # http://localhost:8080
```

`docs/league.js` holds all the logic (parsing, tables, bot commands) and is shared by the page, the scripts and the bot.
`node scripts/score-command.js "/tour East beat Eric W 2-0"` applies a command to `data.json` locally.
