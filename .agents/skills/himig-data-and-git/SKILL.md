---
name: himig-data-and-git
description: User-data persistence and git hygiene rules for Himig Karaoke. Use for any localStorage/IndexedDB persistence, profile, Insights, or last-room work — and ALWAYS before staging or committing anything in this repository.
---

# Himig Data & Git

## 1. Update-safe user data

- User data — profile, local Insights, last-room metadata — lives **only in versioned localStorage keys** (e.g., `himig_ktv_user_profile_v2`, `himig_user_insights_v1`, last-room key), independent of Service Worker caches and room state.
- Schema changes mean a **new versioned key + a one-time migration guard** that reads the old key, validates, and writes forward. Never mutate a key's format in place.
- Code updates, Service Worker updates, and deploys must **never wipe user data**: no user data in SW-cached storage, room-scoped state, or unversioned keys.
- Validate on read: corrupted or old-schema values are discarded and rebuilt from defaults, never crash the app.

## 2. Git hygiene — never stage

- `web/.env.local` (secrets).
- `android/.kotlin/sessions/*.salive` and other compiler/session scratch artifacts.
- Unrelated files outside the current task/phase scope.
- **Stage explicitly by path** (`git add <path> ...`); never `git add -A` / `git add .`. Re-check `git status --short` immediately before committing.

## 3. Before every commit

Run all three and get them green — no committing on failures:

```bash
npm run typecheck
npm run build
npm test
```

For Android Mode B changes, additionally run `./gradlew testDebugUnitTest --no-daemon`.
