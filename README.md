# Himig Karaoke

**Zero-Docker, local-first karaoke system** for browsers, phones, and budget Android TV boxes (including **TV98 Android 13** and older Android TVs).

Guests scan a QR code or enter a 5-character room code to browse, preview, queue, and control karaoke directly from their phone browser—**no app install required**.

## Live Hosted Browser Mode (GitHub Pages)

- **URL:** `https://kurixutian.github.io/himig-karaoke/`
- Zero install, zero server needed: hosts/guests connect peer-to-peer over WebRTC (PeerJS + Google STUN ICE servers) with session persistence across refreshes, owner-based permissions, and a host-only **Party Mode** toggle.
- Uses the official **YouTube IFrame Player API (`YT.Player`)** behind a custom auto-hiding **Himig Playback HUD** (play/pause, `−10s/+10s`, scrubber, restart, mute/volume, fullscreen, error auto-skip, truthful tempo steps).
- Supports **Material You palettes** (`Sage`, `Sky`, `Lavender`, `Sand`) plus **Pure AMOLED Black (`#000000`)**.
- Per-device **Valid-Play Gate** & **3×-play auto-cache** (`userProfile v2`): reserves and skips never inflate `Songs sung`, `On Repeat`, or `Cached`; local files reaching 3 valid plays (or pinned) save into IndexedDB LRU storage for offline replay.
- **No post-song scoring.** Live Google Meet–style floating reactions with `1500ms` cooldown.

## Three Operating Modes

- **Hosted Browser / P2P (`web/` on GitHub Pages):** Zero-install WebRTC P2P room with parallel Piped search (60s failing-instance circuit breaker), vocal-key chips (`Male Key`, `Female Key`, `Lower Key`, `Duet`), and local file playback.
- **Zero-dependency Node.js LAN Host (`server/`):** Pure Node built-ins (no Docker, no native addons). Serves `web/dist`, HTTP `Range` (`206`/`416`) streaming, SSE (`GET /api/events`) + REST API, `yt-dlp` search/pre-resolve/LRU cache (`POST /api/cache/:videoId` auto-cache hook), and optional `ffmpeg` (`-c:v copy` + `librubberband`) live pitch shift & multiplex L/R vocal toggle.
- **Universal Android APK (`android/`):** Sideloaded Kotlin app (`minSdk 21`, `targetSdk 36`) sharing the exact same SSE + REST contract with Material You Sage dark theme, `eth > wlan > ap` LAN priority, site-local IPv4 guard, `DATA_SYNC` foreground service, mDNS `_himig-ktv._tcp.`, Media3/ExoPlayer `SurfaceView`, native `PlaybackParameters` pitch shift, fair-rotation queue interleaving, `1500ms` reaction cooldown, `416` byte-range compliance, and USB/MicroSD-aware offline LRU cache management.

## Quick Start (Local Node.js Host)

```bash
npm install
npm run build
npm start
```

Open:
- **TV Display:** `http://127.0.0.1:8555/tv` (auto-pairs as Admin on host)
- **Phone Remote:** Scan the QR code on `/tv`, or visit `http://<host-ip>:8555/remote`
- **Touch Player:** `http://<host-ip>:8555/player`

### Optional Environment Variables

| Variable | Default | Purpose |
| --- | --- | --- |
| `PORT` | `8555` | Server port (ephemeral fallback if busy) |
| `BIND_IP` | auto (`eth > wlan > ap`) | Preferred site-local IPv4 for QR URL |
| `MEDIA_DIR` | `./media` | Local MP4/MKV/WebM/MP3/M4A/FLAC folder |
| `CACHE_DIR` | `./cache` | YouTube offline LRU cache folder |
| `DATA_DIR` | `./data` | Persistent `library-index.json` |
| `ADMIN_PIN` | unset | Optional Admin PIN for remote phone admin unlock |
| `PARTY_MODE` | `false` | Let all paired guests pause/skip/reorder |
| `CACHE_POLICY` | `on_demand` | `off` \| `on_demand` \| `auto` |
| `MAX_CACHE_MB` | `2048` | LRU cache size limit (MiB) |

## Verification

```bash
npm run typecheck
npm run build
npm test          # runs both Node server tests and web Vitest suite
```

## Android Build

```bash
cd android
./gradlew testDebugUnitTest assembleDebug
```

See [AGENTS.md](./AGENTS.md) and [android/README.md](./android/README.md) for architecture contracts and roadmap.
