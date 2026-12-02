# Pie Carts of Arentoria: table rules and print kit

Provisional rules for the first playtest (2 Dec 2026). Three players, eight weeks, co-op.
The DM runs the app; the players never see it. Numbers come from `src/world/boardgame.ts`.

## The goal

Everyone starts with **200 gp** (20 coins). After week 8 the team adds up its banks, takes off
any loans and the 600 gp it started with, and adds **10 gp per Renown**. That's the team's
profit: split it three ways. A loss pays nothing.

## Setup

1. Each player takes a player card, a d20 and 4 d6 (Protection dice), and 20 coins.
2. Each player picks a district and pays its entry fee to the bank.

## A week

1. **Invest.** Each player circles four things on their card, then pays for all of it in coins:
   - **Pies and Quality:** the bake grid price.
   - **Advertising:** 10 gp a level, this week only (20 gp in the Crown Ward and High March).
   - **Protection:** 10 gp a level, this week only (20 gp in the Crown Ward and High March).
   - **Rent:** High March 40 gp, Crown Ward 10 gp, every week.
   - **Moving:** 20 gp plus the new district's entry fee. **Second cart:** 60 gp, once.
   - **Last week's fight:** the DM records who won. The winner takes the loot; the loser moves.
2. **Street Roll.** Everyone rolls a d20 (below). The DM taps any gang that got through. A
   second Strike in one district means a fight, right now.
3. **Run the week.** The DM reads any offers and trouble cards. For trouble, pay the coins or
   roll a d20 against the DC the app shows.
4. **Payday.** The DM reads each card aloud. Players collect their takings, or pay their losses,
   and copy the history row onto the back of their card.

## Street Roll (d20)

| Roll | What happens |
|---|---|
| In your district's gang range | **Gang!** Roll one d6 per Protection level. Any **4, 5 or 6** blocks them. Not blocked: hand over **30 gp** (or all you have left) and put a **Strike** on your district. |
| Any other 1–9 | Ordinary week. |
| 10 | **Weevils in the flour:** next week, no Fine or Exquisite. |
| 11 | **Short-handed:** next week, no more than 450 pies. |
| 12–16 | Ordinary week. Say one line about your cart. |
| 17–19 | **Favor:** take a Favor token. |
| 20 | **Talk of the town:** 1 Renown and a Favor. |

**Favor:** spend it for one extra Protection die against a gang, or give it to a teammate.
**Renown:** can't be spent. Each one adds 10 gp to the team's profit at the end.

## Strikes and fights

- A Strike stays with the district where it happened.
- **Two Strikes in one district:** the gang comes for you. Roll initiative straight after the Street
  Roll and play it out. The result lands at the next Invest:
  - **Win:** take **50 gp** of their loot from the bank, and clear the Strikes.
  - **Lose:** your cart must move. No move fee, only the new district's entry fee.
  - **In week 8** there's no next Invest: a win's loot goes straight into the team's pot.

## Running short

At payday, a player who can't afford next week's cheapest bake (20 gp) takes the Guild loan:
**50 gp now, 70 gp back at the end.** Once per game. Broke again after that: out of the game.

## Advertising and Protection at a glance

| Level | Advertising (this week) | Protection (this week) |
|---|---|---|
| None | normal crowd | no dice |
| +1 | about 50% more customers | 1 d6 |
| +2 | about 90% more customers | 2 d6 |
| +3 | about 120% more customers | 3 d6 |

Advertising only pays if you bake enough for the extra customers. One cart tops out at 750 pies.

---

## Print list

Ready-to-print PDFs are in [`docs/print/`](print/), made from the live rules. After changing
`src/world/boardgame.ts`, run `npm run board:print` to rebuild them.

| File | Paper | What it is |
|---|---|---|
| `map.pdf` | 22 × 17 in poster | All eight districts (gang range, fees, a spot for carts and Strikes), the week track with festivals, and the key rules |
| `player-card.pdf` | Letter, landscape, 2 pages | Front: the bake grid and the weekly Advertising and Protection rows. Back: the eight-week cart log. Print double-sided (flip on the short edge), one per player, then laminate |
| `street-roll.pdf` | Letter, landscape | Two half-letter Street Roll cards. Print twice and cut down the dashed line |
| `tokens.pdf` | Letter, cardstock | 14 Strikes, 14 Favors, 7 Renown, two cart pieces per player and the week marker |

The details behind those pages:

1. **District cards (8).** Name, Crowd and Wealth pips, the gang range (no Danger pips, no Law),
   entry fee, and rent if any:

   | District | Gang | Entry | Rent / week | Advertising and Protection |
   |---|---|---|---|---|
   | Crown Ward | 1–3 | 80 gp | 10 gp | 20 gp a level |
   | High March | 1–3 | 60 gp | 40 gp | 20 gp a level |
   | Grand Market | 1–6 | 40 gp | none | 10 gp a level |
   | Scholarium | 1–3 | 30 gp | none | 10 gp a level |
   | Commons | 1–6 | 20 gp | none | 10 gp a level |
   | Stoneback | 1–6 | 20 gp | none | 10 gp a level |
   | Outer Ward | 1–9 | 20 gp | none | 10 gp a level |
   | Shades | 1–9 | 10 gp | none | 10 gp a level |

2. **Player card, laminated (one each), for a dry-erase pen.**

   *Front: the bake grid (gp for the week), and the weekly rows.*

   | One cart | 300 pies | 450 | 600 | 750 |
   |---|---|---|---|---|
   | Plain | 20 | 20 | 30 | 30 |
   | Good | 20 | 30 | 30 | 40 |
   | Fine | 30 | 40 | 50 | 60 |
   | Exquisite | 40 | 60 | 70 | 90 |

   | Two carts | 540 pies | 690 | 840 | 990 |
   |---|---|---|---|---|
   | Plain | 30 | 30 | 30 | 40 |
   | Good | 30 | 40 | 40 | 50 |
   | Fine | 50 | 60 | 60 | 70 |
   | Exquisite | 70 | 90 | 100 | 120 |

   Advertising: None · +1 · +2 · +3. Protection: None · +1 · +2 · +3. (10 gp a level; 20 gp in gold districts.)

   *Back: the history table, eight rows.*

   | Wk | Where | Pies | Quality | Ads | Prot | Sold | Wasted | Turned away | Week ± gp |
   |---|---|---|---|---|---|---|---|---|---|
   | 1 | | | | | | | | | |
   | 2 | | | | | | | | | |
   | … | | | | | | | | | |
   | 8 | | | | | | | | | |

3. **Street Roll card:** the d20 table above (one, or one per player).
4. **Tokens:** about 8 Strikes, 6 Favors, 4 Renown.
5. **Dice:** a d20 and 4 d6 per player.
6. **10 gp coins:** about 150.
7. **This rules sheet:** the top half of this page.

---

## DM notes (not for the table)

- **In the app:** when a gang gets through for a player's second Strike, the Street Roll panel says
  to roll initiative. Record who won on the next Invest screen, before anything else. The Street Roll
  panel has a "Gang took 30 gp" button for each player. The app history and the team's pot are
  for you; the players only have their paper rows.
- **What the bots found (provisional):** a good district makes 50–110 gp a player over eight weeks.
  - Plain pies do best in the Commons, Stoneback and the Scholarium.
  - Good pies do best in the Grand Market.
  - Only Exquisite works in the Crown Ward and High March.
  - Advertising +1 pays in most cart districts, and +2 pays in High March. +3 only pays with a second cart.
  - Protection +1 pays in the Outer Ward. Elsewhere it's insurance against fights.
  - The Outer Ward and the Shades lose money on average: it's where you end up when you're chased out.
- **Fights:** about two a game, if the players buy a little Protection.
