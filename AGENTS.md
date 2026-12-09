# Instructions for AI agents

This repo is the **Flexi Tennis Singles Tour** league page. Admins ask you (their AI agent) to record results,
correct mistakes, or answer questions about the table. All data is in `docs/data.json`; the page
(`docs/index.html`) computes everything from it and is deployed to GitHub Pages on every push to `main`.

## Golden rules

1. **Start with `git pull --rebase`.** Other admins update the same file.
2. **Change data only through the command tool** (`npm run cmd -- …`). Do not hand-edit `docs/data.json` unless the
   admin explicitly asks for something the tool can't do (e.g. correcting a player's `baseline`).
3. **Never guess names.** Use the exact names from `docs/data.json` → `players`. If the tool says a name is unknown or
   ambiguous, ask the admin. Only `/addplayer` when the admin confirms it's a new person.
4. **Confirm before saving anything you inferred** — results read from a screenshot, a list, or vague wording.
   Show the commands you plan to run (use `--dry-run`) and wait for a yes.
5. **Check, then commit and push** (see below). Never commit anything but `docs/data.json` for a results update.

## Recording results

```bash
npm run cmd -- "/tour East beat Eric W 2-0"              # Tour (正式, regular season) match, today
npm run cmd -- "/fast4 Amy beat Bob 4-2 yesterday"       # Fast4 (快四) match, backdated
npm run cmd -- "/tour Derek beat Frank 2-1 2026-11-28"   # specific date (YYYY-MM-DD)
npm run cmd -- --dry-run "/tour …" "/tour …"             # preview several; writes nothing
npm run cmd -- "/tour …" "/fast4 …"                      # several in one run: all saved, or none if any fails
npm run cmd -- "/undo"                                   # remove the most recent match (within 48h)
npm run cmd -- "/delete 12"                              # remove match #12
npm run cmd -- "/addplayer Zoe"                          # add a new player
npm run cmd -- "/table"   "/power"   "/recent"           # read-only: standings, power ranking, latest results
```

- **Format:** `tour` = 正式 / Tour / regular-season match. `fast4` = 快四 / Fast4. If the admin doesn't say, ask.
- **Score:** sets won (`2-0`, `2:1`) or games (`6-4 6-3`). Write it from the winner's side; "A beat B" decides the winner.
  `A 2:0 B`, `A vs B 2-1`, `B lost to A 0-2`, `A赢了B 2:0`, `B输给A` also work.
- **Dates** are in Sydney time. Default is today; add `yesterday` or `YYYY-MM-DD`.
- The tool assigns match `id`s and Tour numbers (`tourNo`), computes points, rejects duplicates, and keeps the file format.
- **Exit codes:** 0 = done; 1 = rejected (message starts with ⚠️, nothing saved) — fix the command or ask the admin; 2 = bug.
- Deleting never removes lines: matches get `"deleted": true`, so history is kept.

## Points (for answering questions)

- 常规赛 = Tour matches only (they count towards played and W-L).
- Tour: win 2, loss 1. Fast4: win 1, loss 0 (`rules` in `data.json`).
- 总积分 = Tour points + Fast4 points. 实力指数 = (Tour wins + 1) ÷ (Tour played + 2) × 100.
- Each player's `baseline` = season totals from before this site existed (imported from the 2026-11-29 standings image).
  Don't change baselines unless the admin asks.

## Check, commit, push

```bash
npm run check      # validates data.json and prints the tables — must pass
npm test           # must pass
git add docs/data.json
git commit -m "<the 'Suggested commit message' printed by npm run cmd>"
git push
```

- If `git push` is rejected because someone else pushed first:
  `git fetch origin && git reset --hard origin/main`, **re-run the same `npm run cmd` commands**, check, commit, push.
  (Don't try to merge `data.json` by hand.)
- After pushing, tell the admin what changed (the tool's ✅ lines and the new top of the table) and that the page
  https://patrickxing-au.github.io/flexi-tennis/ updates in about a minute.
- One-time per clone (optional but recommended): `npm run setup` enables a pre-commit hook that blocks an invalid `data.json` or `xmas-2026.json`.

## Don't

- Don't edit `docs/index.html`, `docs/league.js`, scripts or workflows during a results update. Code changes only when the
  admin asks for them, with `npm test` passing.
- Don't commit secrets, `.env` files, or personal details beyond player names.
- Don't force-push to `main`.

## Christmas team event (2026-12-12)

The event page is `docs/xmas-2026.html` (schedule) and its scores are in `docs/xmas-2026.json`, shared by everyone
who opens the page (it refreshes every minute). Change scores only with the tool:

```bash
npm run xmas -- "18:00 C2 2-1"                 # 桃花岛 (red, listed first) 2 games, 绝情谷 (blue) 1 game
npm run xmas -- "18:00 C2 2-1" "18:30 C1 3-3"  # several at once
npm run xmas -- "18:00 C2 clear"               # remove a score
npm run xmas -- --dry-run "…"                  # preview
npm run xmas -- list                           # all 28 matches, scores and team totals
```

- A match is named by round time + court (`18:00 C2`), as on the page. Scores are games, **桃花岛 first**.
  If the admin names players instead, find the match with `list` and write the score from 桃花岛's side.
- Admins can tap a match on the page, type the games and copy a ready-made line such as
  `圣诞赛比分 18:00 C2 2-1（桃花岛在前）` to send to you. That line is already in 桃花岛-first order.
- If it's unclear which team won (e.g. just "2:1" with no names), ask before saving.
- Then `npm run check`, `npm test`, `git add docs/xmas-2026.json`, commit with the suggested message, push (same rules
  as above, including the rejected-push recovery: reset to `origin/main` and re-run the same `npm run xmas` commands).
