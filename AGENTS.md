# Himig Karaoke — Agent & Developer Guide

**Himig Karaoke** is a standalone, zero-Docker, local-first karaoke system built as a separate repository from `Himig`. Do not modify the existing `Himig` repository from here.

## Monorepo Layout

```text
HimigKaraoke/
├── AGENTS.md                 # This guide
├── README.md                 # User & setup documentation
├── package.json              # npm workspaces (shared, server, web)
├── tsconfig.base.json        # Shared TypeScript compiler settings
├── shared/                   # Protocol contract, types, constants, validators
│   └── src/
│       ├── constants.ts      # Ports, alphabets, limits, error codes, SSE event names (1500ms reaction cooldown)
│       ├── types.ts          # Domain & Mode B extension types (no ScoreCard)
│       ├── api.ts            # REST request/response & SSE event union types
│       ├── queue.ts          # Round-robin fair-rotation interleaving
│       └── validators.ts     # Pure runtime validation & sanitization helpers
├── server/                   # Mode A: zero-dependency Node.js local LAN host
│   └── src/
│       ├── config.ts         # CLI/env configuration parsing
│       ├── network.ts        # LAN IPv4 selection (eth > wlan > ap) + client filter
│       ├── capabilities.ts   # yt-dlp / ffmpeg / librubberband detection
│       ├── sseHub.ts         # Server-Sent Events (GET /api/events) hub
│       ├── pairing.ts        # Room code, pairing token, rate limit, per-device auth
│       ├── library.ts        # Local media scanner & persistent JSON index
│       ├── youtube.ts        # yt-dlp search/resolve, Up Next pre-resolver, LRU cache
│       ├── mediaStream.ts    # HTTP Range, YouTube proxy, optional ffmpeg pitch shift
│       ├── roomState.ts      # Queue & single-active-player state machine
│       ├── httpHelpers.ts    # Request/response helpers & security headers
│       ├── router.ts         # /api/* dispatch + static SPA fallback for /remote,/tv,/player
│       └── routes/           # Modular route handlers (pairing, library, player)
├── web/                      # React + TypeScript + Vite (+ @vitejs/plugin-legacy) + Vitest
│   └── src/
│       ├── App.tsx           # Lazy-loaded route shell (Standalone vs Node LAN mode)
│       ├── adapters/         # Shared KaraokeTransport seam
│       ├── hooks/            # useStandaloneRoom, useStandalonePeers, useYouTubePlayer, useTheme, useFocusTrap, useLocalBlobs
│       ├── pages/            # LAN pages: RemotePage (/remote), TvPage (/tv), PlayerPage (/player)
│       ├── components/       # Modular UI (<250 lines target)
│       │   ├── player/       # CustomPlayerHud, EmbedErrorOverlay
│       │   ├── remote/       # StandaloneRemoteView, RemotePlaybackBar, RoomHostPanel, TuneSheet
│       │   ├── tv/           # StandaloneTvView, StandaloneStage, TvClock
│       │   └── shared/       # ConfirmDialog
│       ├── lib/              # p2pPeers (lazy PeerJS), webKaraoke, hostRoomActions, roomPersistence, webYoutube, youtubeApi, playTracker, offlineMediaCache, userProfile (v2), qr (lazy data URL)
│       │   └── __tests__/    # Vitest unit tests
│       └── styles/           # Modular GPU-light Material You + Pure AMOLED CSS
└── android/                  # Mode B: Kotlin APK (ServerSocket SSE + REST, Media3/ExoPlayer, OfflineCacheManager)
```

## Module Rules

- Keep every source file focused and single-responsibility (target under **250 lines**).
- Never merge HTTP routing, SSE broadcasting, pairing/auth, queue state, media scanning, or YouTube resolution into a single monolithic file.
- `server/` uses **Node.js built-ins only** (plus `@himig-karaoke/shared`) so `npm start` works natively across Linux, WSL, Termux, macOS, and Windows with zero native addon compilation.
- `web/` bundles offline-safe QR rendering (`qrcode` dynamically imported as data URL inside `<img>`, zero `dangerouslySetInnerHTML`) and dynamically splits `peerjs`, `jsqr`, and optional sheets/panels to keep initial entry chunks small on budget TVs.

## API & Realtime Contract

- **Realtime transport:** **Server-Sent Events (`GET /api/events`)** for server-to-client push (`room_state`, `playback_tick`, `reaction`, `notice`) paired with standard REST `POST`/`PATCH`/`DELETE` endpoints for mutations. **No post-song scoring / `score_card`.**
- **No raw WebSockets:** Mode A (Node) and Mode B (Kotlin zero-dependency `ServerSocket` APK) share this exact SSE + REST contract.
- **LAN binding & IP filter:**
  - Site-local IPv4 interface priority: **`eth` > `wlan` > `ap`**.
  - Default port: **`8555`**, fallback to ephemeral port (`0`) if busy.
  - Reject any non-site-local / non-loopback client IP (`isSiteLocalAddress || isLoopbackAddress`).
- **Pairing, Auth & Permissions:**
  - Rotating 5-char unambiguous room code + cryptographic pairing token generated on launch.
  - LAN QR URL: `http://<host-ip>:<port>/remote?code=<roomCode>&t=<pairingToken>` (P2P QR URL omits `t`).
  - `/remote` exchanges the code/token via `POST /api/pair` for a **per-device session token** stored in `localStorage` and immediately cleans query params via `history.replaceState`.
  - `POST /api/pair` is rate-limited per IP; `POST /api/reaction` enforces a `1500ms` per-client cooldown (`429 RATE_LIMITED`).
  - Never expose pairing tokens, session tokens, or Admin PINs in `GET /api/info` or mDNS TXT records.
  - Host/localhost is always Admin. Guests control only their own queued items unless **Party Mode** is enabled or they unlock via `POST /api/admin/unlock`.
- **Hosted Browser P2P Mode:**
  - Uses PeerJS with Google STUN ICE servers, `sessionStorage` + 6h `localStorage` room persistence, host reclaim (`unavailable-id` fallback), remote exponential backoff reconnect, and `sanitizeStateForBroadcast` stripping `blob:` URLs.
  - Uses `YT.Player` IFrame API (`controls: 0`, `iv_load_policy: 3`, `fs: 0`, `disablekb: 1`) + managed `<video>` behind `CustomPlayerHud`.
  - `userProfile v2` (`himig_ktv_user_profile_v2`) separates `reserveCount` from `validPlayCount` (gated via `ValidPlayTracker`). At 3 valid plays (or manual Pin), tracks enter `Cached`; local files persist into IndexedDB LRU (`himig_ktv_media_cache_v1`), and Node LAN hosts call `POST /api/cache/:videoId`.
- **Single Active Player Handover & Media Streaming:**
  - Only one `/tv` or `/player` screen holds active playback at a time; others stay in Standby.
  - HTTP `Range` returns `206 Partial Content` for valid ranges and **`416 Range Not Satisfiable`** for invalid/out-of-bounds ranges in both Node and Android modes.

## Budget TV Discipline (`/tv`)

- Target hardware: Cortex-A53 / Mali-450 / 2 GB RAM Android TV boxes and older TV browsers.
- Material You Sage dark + optional **Pure AMOLED Black (`#000000`)** (`data-amoled="true"`).
- **Forbidden everywhere:** `backdrop-filter`, heavy CSS blur, continuous glow/shadow animations, unnecessary DOM churn during video playback (clock isolated in `TvClock.tsx`).
- `@vitejs/plugin-legacy` is enabled for ES5 compatibility on older TV WebViews/browsers.

## Verification

Run before finishing any change:

```bash
npm run typecheck
npm run build
npm test          # Node server tests (16+) + web Vitest suite
```

For Android Mode B changes, run `./gradlew testDebugUnitTest --no-daemon` (via `gradle-run` wrapper when available).

## Completed Phases

- **Phase 1:** P0 bug fixes, `ScoreCard` removal, `KaraokeTransport` seam, modular split, room persistence/STUN/permissions, parallel Piped search with 60s circuit breaker, Vitest setup.
- **Phase 2:** Custom auto-hiding Himig Playback HUD (`YT.Player` IFrame API + `<video>`), classified error auto-skip overlay, P2P play/pause/seek/restart/progress sync, truthful tempo steps.
- **Phase 3:** UI decluttering, collapsible host stage, 2-col desktop layout, `TuneSheet` bottom sheet, vocal-key search chips + unfiltered rescue, `Favorites` chip, `RoomHostPanel` grouping + Copy/Share, `ConfirmDialog`, Pure AMOLED toggle, `>=44px` touch targets, `useFocusTrap`, reduced motion.
- **Phase 4:** `ValidPlayTracker`, `userProfile v2` migration, 3×-play auto-cache + manual Pin, IndexedDB LRU local media cache, Node LAN auto-cache hook, valid-play-gated support prompt (10 valid plays, once/session).
- **Phase 5:** Dynamic code splitting (`peerjs`, `qrcode`, `jsqr`, lazy routes & sheets), zero `dangerouslySetInnerHTML` QR data URLs, `TvClock` isolation, `decoding="async"` thumbnails, Standalone `/tv` D-pad shortcuts, `clearAllLocalCacheKeys`, Android Mode B visual & protocol parity.
