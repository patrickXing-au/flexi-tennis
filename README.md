# 🎾 Flexi Tennis Singles Tour

A static league page (总积分榜 overall standings, 实力榜 power ranking, results), hosted free on GitHub Pages.
All data is in one file: [`docs/data.json`](docs/data.json). The page computes every table from it in the browser.

## Updating results

### With your AI agent (recommended)

League admins are collaborators on this repo. One-time setup:

1. Accept the collaborator invite (ask the repo owner to add your GitHub username).
2. Install `git` and Node 20+, then `git clone https://github.com/patrickXing-au/flexi-tennis` and `cd flexi-tennis`.
3. `npm run setup` (enables a check that blocks committing a broken data file).
4. Open the folder in your AI agent (Claude Code, Codex, Cursor, Copilot, …). It follows [`AGENTS.md`](AGENTS.md).

Then just tell it what happened, e.g.:

- "Tour today: East beat Eric W 2-0"
- "Fast4 yesterday, Amy beat Bob 4-2"
- "Record the results in this screenshot" (it will read them back to you before saving)
- "Undo the last match" · "Delete match 12" · "Add a new player called Zoe"
- "What's the table now?"

The agent records results with `npm run cmd`, checks the data, commits and pushes. The page updates about a minute later.

### By hand

```bash
npm run cmd -- "/tour East beat Eric W 2-0"     # then: git commit -am "…" && git push
npm run cmd                                     # lists all commands
```

Or edit `docs/data.json` on github.com → ✏️ → add a line at the end of `"matches"` (mind the comma) → Commit:

```json
{"id":3,"tourNo":28,"date":"2026-12-01","format":"tour","winner":"Derek","loser":"Frank","score":"2-0","by":"Pat"}
```

- `format`: `"tour"` (正式) or `"fast4"` (快四, no `tourNo`). `score`: winner's side, sets (`"2-0"`) or games (`"6-4 6-3"`).
- `winner` / `loser` must match a name in `"players"` exactly. New player: `{"name":"Zoe"}`.
- To remove a match, add `"deleted":true` instead of deleting the line.

Every push is checked; a ❌ on the commit means `data.json` has a problem (the "Check and deploy" run says what),
and the live page keeps showing the last good version until it's fixed.

## Rules

- 常规赛 = Tour matches (only these count towards played and W-L).
- Tour points: win 2, loss 1. Fast4 points: win 1, loss 0. Configured in `data.json` → `rules`.
- 总积分 = Tour points + Fast4 points.
- 实力指数 = (Tour wins + 1) ÷ (Tour played + 2) × 100.
- Season totals from before this site are stored as each player's `baseline`.

## Development

```bash
npm test        # node:test, no dependencies
npm run check   # validate data.json and print the tables
npm run serve   # http://localhost:8080
```

`docs/league.js` holds all the logic (parsing, tables, commands, validation), shared by the page, `scripts/score-command.js`
and the tests. `.github/workflows/site.yml` checks every push and deploys `docs/` to Pages from `main`.
