# Himig Karaoke — Agent Guide

Zero-Docker, local-first karaoke monorepo: `shared/` (protocol & validators), `server/` (zero-dependency Node LAN host), `web/` (React + Vite + Firebase RTDB room sync, hosted on GitHub Pages), `android/` (Kotlin Mode B). Firebase Realtime Database Spark Plan (`asia-southeast1`) powers web room sync.

## Authoritative Plan

- **Master upgrade roadmap ("plan.md"):** `/storage/emulated/0/Download/Himig Karaoke Upgrade Plan.md` — 5 phases (Foundation & room governance → Frosted glass UI → Host stage & player → Guest experience & reactions → Search & discovery). Execute **one phase per session**; phase scope, acceptance criteria, and the post-phase commit/push workflow live there.

## Mandatory Skills

Read the relevant skill before touching that area of the code. They are binding for both Codex and OpenCode.

| Skill | Applies when |
| --- | --- |
| [`.agents/skills/himig-rtdb-safety/SKILL.md`](.agents/skills/himig-rtdb-safety/SKILL.md) | Any Firebase RTDB read/write, snapshot handling, listener, timer, or `onDisconnect` / sync logic |
| [`.agents/skills/himig-frosted-ui/SKILL.md`](.agents/skills/himig-frosted-ui/SKILL.md) | **Mandatory design system** for any UI work in `web/`: matte frosted glass tiers, typography, anti-overlap HUD/miniplayer/badge/toast rules, styled inputs, mobile/desktop self-audit checklist, and bundle budget |
| [`.agents/skills/himig-data-and-git/SKILL.md`](.agents/skills/himig-data-and-git/SKILL.md) | Any localStorage/IndexedDB persistence work — and **always** before any commit |

## Hard Rules

- `server/` uses Node.js built-ins only (plus `@himig-karaoke/shared`).
- Realtime is **SSE (`GET /api/events`) + REST** for Mode A/B; no raw WebSockets, no post-song scoring.
- Single active player; HTTP `Range` must return `206` / `416` correctly.
- Keep every source file single-responsibility, target **< 250 lines**; never merge routing, SSE, auth/pairing, queue state, media scanning, or YouTube resolution into one file.
- Budget TV discipline for `/tv` (Cortex-A53 class hardware): minimal DOM churn during playback, isolated clock, legacy ES5 build enabled.
- Never modify the separate `Himig` repository from here.

## Verification

Run before finishing or committing any change (see `himig-data-and-git` skill):

```bash
npm run typecheck
npm run build
npm test
```

For Android Mode B changes: `./gradlew testDebugUnitTest --no-daemon`.
