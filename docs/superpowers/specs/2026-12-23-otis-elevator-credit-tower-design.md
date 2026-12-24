# OTIS Elevator and Harbor Credit Tower Interior

- **Status:** Approved 2026-12-23
- **Issues:** #240 (elevator), #241 (tower interiors; this is the first of six towers)

## Intent
Skyscrapers are solid blocks today. Give Harbor Credit Tower a playable lobby, top floor and roof, joined by a reusable elevator, and set the pattern for the other five towers (one PR each).

## Goals
- **Lobby (F1):** street doors, reception, turnstiles, directory board, elevator bank.
- **Top floor (F10):** a glass-walled executive floor inside the tower's existing crown (about 22 x 18 m), with an outdoor terrace around it on the main roof. The skyline outline stays the same.
- **Roof:** helipad on top of the crown, with a low wall around the edge.
- **Elevator:** walk in, pick a floor with [E]; the doors close, the floor counter runs for about 1.5 s, a chime sounds, the doors open. Carried items and bulk loot come along. Understated 1980s OTIS brass and steel.
- **Light use:** seats, a coffee machine, a rooftop telescope, a directory to read.
- **Lockdown:** at Heat 3+ the elevator won't go up. It always goes down (builder's call): Heat only drops 90 m or more from the crime, so a full stop could strand a player upstairs for good.

## Non-goals
- No emergency stairs (decided by the developer). Lockdown text must not tell players to use stairs that don't exist.
- No jobs, loot, heists, buying or income.
- F2-F9 are not playable.

## Constraints
- 165 fps on the High preset. Interior point lights go through the shared light pool.
- Works for each player separately in multiplayer; other players must not see a rider slide through floors.
- Tower data is authored through Site nodes (`elevator_f1`, `elevator_f10`, `elevator_roof`).

## Approaches
1. **Animated doors, then a move to the matching cab (chosen):** reliable with cargo and other players.
2. A physically moving cab: rejected in ADR-023, glitches with cargo and multiplayer.
3. Real stairs for the full 44 m: slow and mostly empty.

## Left to the builder
Room layouts, furniture, materials, how floors are chosen in the cab, and module boundaries.
