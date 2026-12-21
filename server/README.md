# Harbor Heat '86 — Crew Server Scaffold (`#25`, `#227`)

Standalone authoritative room scaffold for small-crew persistent sessions (<8 friends total, 2–3 online at once, ADR-001 / ADR-022).

## Modules
- `server/types.ts` — Schema v2 `CrewRoomSave`, `ClientMessage`, and `ServerMessage` contracts.
- `server/validators.ts` — Crew-code normalization and strict runtime validation for all untrusted client messages.
- `server/diskStore.ts` — Atomic JSON disk persistence (`DiskSaveStore`) + in-memory test double (`MemorySaveStore`).
- `server/crewRoom.ts` — `CrewRoom` implementing the Colyseus lifecycle (`onCreate`, `onJoin`, `onMessage`, `onLeave`, `onDispose`), 8-bay persistent ownership, and offline Hideout reservation (`#227`).

## Wiring Plan (Queue 1 #6)
When the client replaces `src/game/net/roomSync.ts`, mount `CrewRoom` inside a Colyseus `Room` wrapper (or lightweight Node WebSocket server) forwarding `onCreate` / `onJoin` / `onMessage` / `onLeave` / `onDispose` directly into `CrewRoom`.
