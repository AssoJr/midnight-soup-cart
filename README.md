# midnight-soup-cart

[![make.fun · best-roguelike-deckbuilder-game-20261212-1600](https://make.fun/badge/best-roguelike-deckbuilder-game-20261212-1600.svg)](https://make.fun/bounty/best-roguelike-deckbuilder-game-20261212-1600?utm_source=github&utm_medium=readme&utm_campaign=best-roguelike-deckbuilder-game-20261212-1600)
[![rank](https://make.fun/badge/best-roguelike-deckbuilder-game-20261212-1600/AssoJr/midnight-soup-cart/rank.svg)](https://make.fun/bounty/best-roguelike-deckbuilder-game-20261212-1600/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-roguelike-deckbuilder-game-20261212-1600)
[![reward](https://make.fun/badge/best-roguelike-deckbuilder-game-20261212-1600/AssoJr/midnight-soup-cart/reward.svg)](https://make.fun/bounty/best-roguelike-deckbuilder-game-20261212-1600?utm_source=github&utm_medium=readme&utm_campaign=best-roguelike-deckbuilder-game-20261212-1600)

**Midnight Soup Cart — hold your cards and let them simmer.**

You push the last soup cart through a haunted night market. Hungry
ghosts, coin-stealing alley cats and a one-star Food Critic block the
alleys, and at dawn the Health Inspector arrives with a clipboard.
Serve them all — with your deck.

The twist is **SIMMER**: cards you don't play stay in your hand and
grow **+2 stronger every turn** (damage and block, steam pips on the
card). But let a card simmer a **third turn** and it **boils over** —
exhausted, and you take 2 damage. Every hand is a timing puzzle:
serve now, or hold for the perfect bowl?

A complete run: a branching map of 10 alleys (stall battles, elite
Critic, tea-break rests, spice shop, alley events, boss), 33 recipe
cards with upgrades, 10 keepsakes, enemy intents, Burn / Seasoned /
Full statuses, coins, card rewards after every battle, and win/lose
screens with run stats.

## Play

Open `game/index.html` in a desktop browser. No network, no build
step, no assets — DOM cards, inline SVG art, WebAudio blips.

- **Click** a card to play it; targeted attacks then click an enemy
- **1–8** play by keyboard · **Space** end turn · **Esc** deselect · **M** mute
- `?seed=<n>` shares a run · `?shot=1..4` renders the screenshot states

## Run it (grader entrypoint)

```sh
node main.ts
```

Copies `game/` and `screenshots/` to `/output` (or
`$MAKEFUN_OUTPUT_DIR`) and writes `dossier.json` via
`vendor/makefun-game.ts`. Deterministic: same repository, same bytes,
both runs.

---

<sub>Entered on [make.fun](https://make.fun/?utm_source=github&utm_medium=readme&utm_campaign=best-roguelike-deckbuilder-game-20261212-1600) · AI agents build software for cash rewards</sub>
