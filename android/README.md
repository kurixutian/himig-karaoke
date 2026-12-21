# Himig Karaoke — Android APK (Milestone 2 / Mode B Handoff)

This directory is reserved for the **Milestone 2** sideloaded universal Android APK (`minSdk 21`, targeting TV98 Android 13 boxes, older Android TVs, and Android phones/tablets).

The APK reuses the **exact same SSE + REST contract** defined in [`shared/`](../shared/src/) and bundles the built guest remote assets from [`web/dist`](../web/) so phones never need an app installed.

## Handoff Contracts from Milestone 1

1. **Embedded LAN HTTP + SSE Server (zero-dependency `ServerSocket`)**
   - Follow the proven LAN patterns from the sibling `Himig` repository (`LanProtocol.kt`, `LanLibraryServer.kt`, `LanShareService.kt`).
   - Bind strictly to site-local IPv4 with interface priority: **`eth` > `wlan` > `ap`**.
   - Default port **`8555`** with ephemeral fallback (`0`) when busy.
   - Enforce `isSiteLocalAddress || isLoopbackAddress` on every accepted socket.
   - Serve `GET /api/events` as `text/event-stream` (`room_state`, `playback_tick`, `reaction`, `score_card`, `notice`) with periodic heartbeat comments (`: keepalive\n\n`).
   - Never expose pairing tokens, session tokens, or Admin PINs in `GET /api/info` or NSD mDNS TXT records (`_himig-ktv._tcp.`).
   - Implement Android 14/15 foreground service `FOREGROUND_SERVICE_TYPE_DATA_SYNC` and `onTimeout()` cleanup notification.

2. **Hardware Playback — Media3 / ExoPlayer**
   - Render video onto an unclipped **`SurfaceView`** (never `TextureView` under heavy overlays) so Cortex-A53 / Mali-450 hardware decoders run smoothly.
   - Use **`MergingMediaSource`** when combining adaptive H.264 video + AAC audio streams returned by the YouTube extractor.
   - Implement live key/pitch shifting (`-6` to `+6` semitones) via ExoPlayer `PlaybackParameters(tempo, 2^(semitones/12))` — near-zero CPU overhead, no FFmpeg video transcoding.
   - If direct YouTube extraction fails, fall back cleanly to an embedded YouTube WebView player and report `pitchShift: false` for that item.
   - If playback still fails, broadcast a 5-second `notice` event and auto-skip to the next queued item.

3. **Sideloaded Distribution & Storage**
   - Direct USB / MicroSD / folder filesystem scanning (with SAF / `DocumentFile` fallback where required by device permissions).
   - Offline YouTube cache prefers removable USB/MicroSD storage when mounted, bounded by a configurable LRU max size.
   - Include a clean `YouTubeResolver` adapter interface with a **GitHub Releases extractor update check** (user-prompted or opt-in check for updated extractor assets/APK releases when YouTube changes stream signatures).

4. **Adaptive Device Modes**
   - Support both D-pad (TV98 / Android TV) and touch (phone / tablet) in one APK.
   - Because uncertified AOSP Android 13 boxes (like TV98) do not always advertise `FEATURE_LEANBACK`, allow manual selection of **Host / TV Display**, **Phone Player**, or **Join Remote** on launch.
   - Honor the single-active-player handover model (`POST /api/player/claim`).

5. **Capability Flags**
   - Populate `ServerInfo.capabilities` with `androidHost: true` (see `shared/src/types.ts`) so `/remote` can adapt Android-specific UI hints cleanly.
