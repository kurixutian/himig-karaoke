# Himig Karaoke

**Zero-Docker, local-first karaoke system** for browsers, phones, and budget Android TV boxes (including **TV98 Android 13** and older Android TVs).

Guests on the same Wi-Fi scan a QR code or enter a 5-character room code to browse, queue, and control karaoke directly from their phone browser—**no app install required**.

## Highlights

- **Browser-first (`web/`):** React + TypeScript + Vite (`@vitejs/plugin-legacy` ES5 fallback) with three views:
  - `/remote` — Mobile remote with local + YouTube search (default toggleable `"karaoke"` chip), 5-digit songbook keypad, queue, reactions, history, and Admin controls.
  - `/tv` — GPU-light AMOLED dark 10-foot display (no blur/glow/`backdrop-filter`), QR code + room code + clock + Up Next + Wi-Fi/VPN hint, D-pad shortcuts, live stacked reactions, and post-song score cards.
  - `/player` — Phone/tablet standalone touch player with single-active-player handover.
- **Zero-dependency Node.js Host (`server/`):** Pure Node built-ins (no Docker, no native addons). Serves `web/dist`, HTTP `Range` media streaming, SSE (`GET /api/events`) + REST API, `yt-dlp` YouTube search/pre-resolve/LRU cache, and optional `ffmpeg` (`-c:v copy` + `librubberband`) live pitch shift & multiplex L/R vocal toggle.
- **Universal Android APK (`android/`):** Sideloaded Kotlin app (`minSdk 21`, `targetSdk 36`) mirroring the exact same SSE + REST contract with Himig Link–style LAN security (`eth > wlan > ap`, site-local IPv4 guard, `DATA_SYNC` foreground service + `onTimeout()`, mDNS `_himig-ktv._tcp.`), Media3/ExoPlayer on an unclipped `SurfaceView`, native `PlaybackParameters` pitch shift, USB/MicroSD scanning, offline ZXing QR code, YouTube WebView embed fallback, and opt-in GitHub Releases update checks.

## Quick Start (Browser / Node.js)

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
npm test
```

## Android Build

```bash
cd android
./gradlew testDebugUnitTest assembleDebug
```

See [AGENTS.md](./AGENTS.md) and [android/README.md](./android/README.md) for architecture contracts and roadmap.
