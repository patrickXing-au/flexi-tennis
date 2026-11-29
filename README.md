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

### Telegram bot (coming next)

League admins will message a Telegram bot (`/tour East beat Eric W 2-0`) and it will update `data.json` for them. See the plan.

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

`docs/league.js` holds all the logic (parsing, tables, bot commands) and is shared by the page, the scripts and (later) the bot.
