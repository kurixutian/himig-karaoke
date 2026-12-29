# Himig Karaoke

[![Open Himig Karaoke](https://img.shields.io/badge/Open_Himig_Karaoke-Launch_App-2f855a?style=for-the-badge)](https://kurixutian.github.io/himig-karaoke/)

> [!TIP]
> **Live Web App:** [https://kurixutian.github.io/himig-karaoke/](https://kurixutian.github.io/himig-karaoke/)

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

## License

Copyright © 2026 Kurixutian. All rights reserved. Proprietary software — no license is granted to copy, modify, host, run, or redistribute without prior written permission. See [LICENSE](./LICENSE) for details.
