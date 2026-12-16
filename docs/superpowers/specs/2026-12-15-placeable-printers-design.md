# Placeable money printers and Power Cooler

Implements ADR-019 (Locked) on top of Placement Mode (#220, ADR-022). Part of #41.
**[call]** marks a choice made while writing this, not one the crew has already agreed.

## Why

Placement Mode works, but the Power Cooler is the only real placeable item. Players can't get one without a cheat, and it
boosts nothing. Printers are still abstract racks bought from the `[U]` menu, and they stop while you're in the Outskirts.
ADR-019 wants machines you can see working, collect from in person and risk losing.

## Goals

- Small, Medium and Huge printers you buy, place, watch, collect from, pick up and can lose.
- A Power Cooler that really boosts printers within 3 m.
- Placement that shows the item's real shape and respects its real size.

## Not included

- Starter furniture, the laptop store and Dead-Drop delivery (#41).
- Moving Boxes and Crates (#221), and running printers in a Tier 3 Hidden Room (#222).
- Balancing prices and output. ADR-019's numbers go in as written.
- Friends seeing your printers. Multiplayer doesn't sync items or careers today.
- New sounds. A printer hum would be a follow-up issue.

## What would make this a failure

- A player loses a printer or its cash to a reload, a save migration or a mistimed key press.
- Two records of the same printer that can disagree.

## Approaches considered

**How printers are stored**
- *Each placed item keeps its own state* (chosen): one record per printer.
- *Keep racks and draw a printer on top*: less code, but two records to keep in sync, and ADR-019 removes racks.

**Build order**
- *Working printers first* (Noah's pick): playable after PR 1. Placing uses the box ghost until PR 2.
- *Placement polish first*: feels finished sooner, but printers can't be bought until PR 2.
- *Small printer first*: smallest PR, but racks stay alongside it until PR 2.

## PR 1: working printers

**Items**

| Size | Price (Dirty) | Power | Daily Max | Approx. size (w × h × d) | Goes on |
|---|---|---|---|---|---|
| Small | $1,500 | 1 | $1,000 | 0.6 × 0.45 × 0.5 m | floor or workbench |
| Medium | $10,000 | 2 | $2,500 | 0.9 × 1.1 × 0.7 m | floor |
| Huge | $36,000 | 4 | $6,000 | 2.2 × 1.5 × 1.1 m | floor |

- The sizes in metres are **[call]**. All three look like 1980s office and print-shop machines.
- All three are Illicit Goods and bulk items, so they need a van or bigger.
- You can see the state on the machine **[call]**: the pile of bills in the tray grows with the stored cash. The status light
  is green when printing, amber when full or at its Daily Max, and red with no power.

**Buying [call]**
- Until the laptop store exists, printers are sold in the `[U]` menu, only while you're inside your own hideout.
- A bought printer goes into the Placeable Inventory.
- The Power Cooler isn't sold until PR 2, when it does something.

**Printing**
- A powered printer fills its Daily Max over one in-game day of play time, 360 s **[call]**. It prints wherever you are, even
  while the day clock is stopped, but not while the game is closed.
- It stops when today's count or its stored cash reaches the Daily Max. The count resets at day rollover. Stored cash doesn't.

**Power**
- The limit is the hideout tier's: 4 / 8 / 14.
- Printers get power in the order they were placed **[call]**. One that doesn't fit stays off and turns on by itself when
  power frees up.

**Using a printer**
- Looking at one within reach shows a card: name, state, "$600 / $1,000 today", cash waiting, `[E] Collect` and
  `[Hold E] Pick up`.
- While you look at a printer, `[E]` acts on it before any other hideout action. Collect fires when the key is released, and
  holding for 0.6 s **[call]** picks it up, so one press can't do both.
- Collected cash goes on you as Dirty Cash.
- A picked-up printer keeps its stored cash and today's count.
- Only the owner can collect or pick up.

**Alerts [call]**
- The burner phone has no text inbox, so "Daily Max reached" and "lost power" appear as messages in the event log, worded as
  phone texts.

**Keeping printers safe from bugs**
- The save forgets loose items today. A printer you own that is in your hands, in a trunk or on the ground returns to the
  Placeable Inventory on reload, with its cash **[call]**. A seized one doesn't.
- Today `[E]` anywhere in the hideout puts a held illicit item into Hidden Storage. For printers this only happens at the safe
  itself **[call]**. Elsewhere the prompt offers `[B]` to place it. Stored cash and today's count survive hiding.

**Risk**
- A Hideout Raid takes placed printers and the cash inside them.
- It also takes printers in the Placeable Inventory **[call]**. Otherwise stowing one would be free raid protection. Hidden
  Storage stays safe.
- A Bust takes a printer you're carrying or have in your trunk, under the existing rules.

**Removing the racks**
- The rack shop, rack models, rack simulation and power overload all go.
- On load, each old rack is refunded once at its full price, as Dirty Cash in the hideout stash. Uncollected printer cash is
  added, and uncollected Tech Crates are paid at their $9,500 value **[call]**.
- The Cyber Bench's supply of Tech Crates stops until #24, as ADR-019 accepts.

## PR 2: cooler and placement polish

- **Cooler:** sold for $3,200 Clean in the same menu. It draws 1 power and gives every printer within 3 m +25% Daily Max.
  Boosts don't stack, and an unpowered cooler gives none. The printer's card shows the boost.
- **Cooler power [call]:** coolers and printers share one placed-order queue for power.
- **Ghost:** the item's own model, tinted green or red, replaces the box.
- **Boost preview [call]:** printers inside the cooler's ring light up while you place it.
- **Spacing:** checks use each item's real footprint and rotation against walls, the desk, the bench, the safe and other
  items. Snap spots that don't fit the item are skipped.
- **Solid machines [call]:** you can't walk through Medium and Huge printers, and can't place one on top of yourself.
- **Choosing an item [call]:** the mouse wheel cycles through stored items in Placement Mode. `[B]` no longer always takes the
  first one.

## How we know it works

**Scenarios, PR 1**
- Buy, place, print to the Daily Max, collect, and print again after day rollover.
- Printing continues in the Outskirts.
- A printer over the limit stays off, then starts when power frees up.
- Tap collects and hold picks up, never both.
- Placed, stowed, carried and hidden printers all survive a reload with their cash.
- A raid takes placed and stowed printers but not hidden ones.
- An old save with racks is refunded exactly once.

**Scenarios, PR 2**
- The boost applies inside 3 m, not outside it, and doesn't stack.
- A Huge printer can't overlap a wall, the bench or another item, at any rotation.
- Cycling places the chosen item.

**Both PRs:** the four gates, before and after screenshots, and a blind review (AGENTS.md rules 7 and 8). Each PR should stay
near 400 changed lines. If PR 1 runs well past that, the rack removal and refund become their own PR.

## Left to the builder

Exact model details, card layout within the current HUD style, file boundaries, and how saved state is named.
