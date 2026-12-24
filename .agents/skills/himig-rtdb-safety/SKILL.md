---
name: himig-rtdb-safety
description: Firebase Realtime Database safety rules for Himig Karaoke. Use when writing or reviewing any RTDB read/write, snapshot normalization, room-state sync, listener, timer, or onDisconnect logic. Protects the Spark Plan and prevents corrupt room state.
---

# Himig RTDB Safety

Context: Firebase Realtime Database on the **Spark Plan** (`asia-southeast1`) with 100 simultaneous connections. Room payloads and write frequency are the two things that break it.

## 1. Never write `undefined` to RTDB

- RTDB rejects or corrupts payloads containing `undefined`. **Always run `stripUndefined()`** (from `@himig-karaoke/shared` validators) on the complete payload before every `set()`, `update()`, or `push()`.
- Never pass raw React state, hook return values, class instances, or DOM event objects directly to RTDB — build an explicit plain-object payload first.
- Prefer writing `null` explicitly (RTDB treats `null` as "delete this path") over omitting fields inconsistently.

## 2. Always normalize incoming snapshots

Firebase **strips empty arrays and `null` values** from stored data, so a snapshot can come back missing fields the app expects. Treat every incoming snapshot as untrusted:

- Run snapshots through the room-state normalizer before any component or reducer consumes them.
- `queue` **must always be an `Array`** — default to `[]` when missing or stripped by Firebase.
- `current` **must be `null` when missing** — never `undefined`, never a half-stripped object.
- Re-derive primitives with explicit defaults (`?? false`, `?? 0`, `?? ""`) instead of trusting presence.
- Never mutate the raw snapshot object; normalize into a new structure.

## 3. Protect Spark Plan limits

- **Event-based timestamp sync only.** Write progress on events (play, pause, seek, track change) as `{ startedAt, positionMs, isPlaying }` and let clients derive the ticking clock locally. **Never write to RTDB on a 1s / 1.5s interval loop** — that burns the connection quota and lags the room.
- Keep payloads small: text/IDs only. No base64 images, blobs, or user uploads in RTDB.
- **Clean up on teardown:** remove listeners (`off()`), clear intervals/timeouts, and cancel `onDisconnect()` hooks on component unmount, room exit, and host `stop()`.
- Keep `onDisconnect()` armed for presence keys so ghost guests never survive a dropped connection.
- One listener per concern per client; avoid re-subscribing on every render (subscribe in an effect keyed on stable IDs).
