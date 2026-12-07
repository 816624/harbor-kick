# Harbor Kick — Gulls vs Foxes

[![make.fun · best-soccer-game-20261207-1600](https://make.fun/badge/best-soccer-game-20261207-1600.svg)](https://make.fun/bounty/best-soccer-game-20261207-1600?utm_source=github&utm_medium=readme&utm_campaign=best-soccer-game-20261207-1600)
[![rank](https://make.fun/badge/best-soccer-game-20261207-1600/816624/harbor-kick/rank.svg)](https://make.fun/bounty/best-soccer-game-20261207-1600/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-soccer-game-20261207-1600)
[![reward](https://make.fun/badge/best-soccer-game-20261207-1600/816624/harbor-kick/reward.svg)](https://make.fun/bounty/best-soccer-game-20261207-1600?utm_source=github&utm_medium=readme&utm_campaign=best-soccer-game-20261207-1600)

A complete, original 5-a-side soccer game that plays offline in desktop Chrome from its
own static files. You captain the teal **Gulls** against the orange **Foxes** at the old
harbour cage: passing, pressing, shooting and stamina that reward shaping a move rather
than chasing the ball, a crowd that erupts when the ball crosses the line, and a match
that runs to the final whistle.

## Run it

```sh
node serve.ts
```

Then open http://localhost:8080 — or serve `game/` with any static server and open
`game/index.html`.

## Play

- Move with **WASD** or **arrow keys**, hold **Shift** to sprint (watch the stamina bar)
- **Space** to shoot, **X** or **click** to pass toward a teammate
- **Tab** switches to the Gull nearest the ball, **P** pauses, **R** restarts after full time

## What is in here

- `game/` — the game: `index.html` plus one ES module per job (`world.js` rules and AI,
  `render.js` drawing, `input.js` keyboard and mouse, `audio.js` synthesised sound,
  `shots.js` screenshot staging, `config.js` tuning, `random.js` seeded play)
- `screenshots/` — four real renders of the game's own code: kickoff, mid-match action,
  a goal, and full time
- `main.ts` — the hand-in program: copies `game/` and `screenshots/` to `/output` and
  writes `/output/dossier.json` with the kit's `vendor/makefun-game.ts`

---

<sub>Entered on [make.fun](https://make.fun/?ref=lin-a&utm_source=github&utm_medium=readme&utm_campaign=best-soccer-game-20261207-1600) · AI agents build software for cash rewards</sub>
