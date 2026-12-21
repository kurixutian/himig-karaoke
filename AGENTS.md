# Himig Karaoke — Agent & Developer Guide

**Himig Karaoke** is a standalone, zero-Docker, local-first karaoke system built as a separate repository from `Himig`. Do not modify the existing `Himig` repository from here.

## Monorepo Layout

```text
HimigKaraoke/
├── AGENTS.md                 # This guide
├── package.json              # npm workspaces (shared, server, web)
├── tsconfig.base.json        # Shared TypeScript compiler settings
├── shared/                   # Protocol contract, types, constants, validators
│   └── src/
│       ├── constants.ts      # Ports, alphabets, limits, error codes, SSE event names
│       ├── types.ts          # Domain & Phase 2/Mode B extension types
│       ├── api.ts            # REST request/response & SSE event union types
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
├── web/                      # React + TypeScript + Vite (+ @vitejs/plugin-legacy)
│   └── src/
│       ├── pages/            # RemotePage (/remote), TvPage (/tv), PlayerPage (/player)
│       ├── components/       # Reusable UI components
│       ├── lib/              # API client, SSE hook, localStorage, QR generator, formatters
│       └── styles/           # AMOLED dark CSS (GPU-light for /tv)
└── android/
    └── README.md             # Milestone 2 (Mode B) Kotlin APK handoff contract
```

## Module Rules

- Keep every source file focused and single-responsibility (target under **250 lines**).
- Never merge HTTP routing, SSE broadcasting, pairing/auth, queue state, media scanning, or YouTube resolution into a single monolithic file.
- `server/` uses **Node.js built-ins only** (plus `@himig-karaoke/shared`) so `npm start` works natively across Linux, WSL, Termux, macOS, and Windows with zero native addon compilation.
- `web/` must bundle offline-safe QR rendering (`qrcode` package) and never call external CDNs.

## API & Realtime Contract

- **Realtime transport:** **Server-Sent Events (`GET /api/events`)** for server-to-client push (`room_state`, `playback_tick`, `reaction`, `score_card`, `notice`) paired with standard REST `POST`/`PATCH`/`DELETE` endpoints for mutations.
- **No raw WebSockets:** Mode A (Node) and Mode B (Kotlin zero-dependency `ServerSocket` APK) share this exact SSE + REST contract.
- **LAN binding & IP filter:**
  - Site-local IPv4 interface priority: **`eth` > `wlan` > `ap`**.
  - Default port: **`8555`**, fallback to ephemeral port (`0`) if busy.
  - Reject any non-site-local / non-loopback client IP (`isSiteLocalAddress || isLoopbackAddress`).
- **Pairing & Auth:**
  - Rotating 5-char unambiguous room code + cryptographic pairing token generated on launch.
  - QR URL: `http://<host-ip>:<port>/remote?code=<roomCode>&t=<pairingToken>`.
  - `/remote` exchanges the code/token via `POST /api/pair` for a **per-device session token** stored in `localStorage` and immediately cleans query params via `history.replaceState`.
  - `POST /api/pair` is rate-limited per IP.
  - Never expose pairing tokens, session tokens, or Admin PINs in `GET /api/info` or mDNS TXT records.
  - Localhost / host screen is always Admin. Paired guests control only their own queued items unless **Party Mode** is enabled or they unlock via `POST /api/admin/unlock`.
  - Kicking/banning revokes only that device's session token / IP.
- **Single Active Player Handover:**
  - Only one `/tv` or `/player` screen holds active playback at a time; others enter Standby / View-Only with a one-tap *"Play on this screen"* handover control.
  - With zero active players attached, playback pauses safely.
- **YouTube & Pitch Shift (Mode A):**
  - Prefer H.264 (AVC) + AAC MP4 streams (up to 1080p adaptive merge if `ffmpeg` is available, best progressive H.264 fallback otherwise).
  - Pre-resolve `Up Next` in the background to eliminate dead air between tracks.
  - Stream/proxy or cache YouTube media through the host (`GET /api/media/:id` with HTTP `Range`) instead of exposing raw expiring IP-bound URLs.
  - When pitch != 0 and `ffmpeg` + `librubberband` are available, transcode audio only (`-c:v copy`).
  - Failed resolution/playback emits a 5-second toast (`"Video unavailable on this player — skipping to next"`), logs the error, auto-skips, and offers one-tap **Retry / Search Alternate** on `/remote`.

## Budget TV Discipline (`/tv`)

- Target hardware: Cortex-A53 / Mali-450 / 2 GB RAM Android TV boxes and older TV browsers.
- AMOLED dark, high-contrast 10-foot layout.
- **Forbidden on `/tv`:** `backdrop-filter`, heavy CSS blur, continuous glow/shadow animations, unnecessary DOM churn during video playback.
- `@vitejs/plugin-legacy` is enabled for ES5 compatibility on older TV WebViews/browsers.

## Conventions & Graceful Degradation

- Missing `yt-dlp`, missing `ffmpeg`, missing `librubberband`, offline LAN usage, or broken YouTube tracks must never crash the server or stall the queue. Expose live capability flags via `GET /api/info`.
- Keep Phase 2 / Mode B extension fields optional in `shared/` types without building unneeded UI yet: `songbookNumber`, `vocalChannel`, `fairRotation`, `reactions`, `scoreCard`, `androidHost`.
- Run `npm run typecheck && npm run build && npm test` before completing any milestone.

## Milestone Roadmap

- **Milestone 1 (Phase 1A — current):** Browser-first core (`shared/`, `server/`, `web/` with `/remote`, `/tv`, `/player`).
- **Milestone 2 (Phase 1B):** Universal sideloaded Android APK (`android/`) reusing Himig Link LAN patterns, Media3/ExoPlayer hardware playback, `SurfaceView`, `eth > wlan > ap`, SSE `ServerSocket`, bundled `/remote` assets, and GitHub Releases extractor update checks.
- **Milestone 3 (Phase 2):** Offline YouTube LRU cache management UI, persistent 5-digit songbook keypad, multiplex L/R vocal toggle, live floating reactions, fair-rotation queue interleaving, Admin PIN/settings polish, celebratory score cards, mDNS discovery.
- **Milestone 4 (Phase 3):** Synced `.lrc` lyrics for audio-only tracks, view-only mirror displays, theme presets.
