---
name: himig-frosted-ui
description: Matte frosted-glass UI standards for Himig Karaoke. Use when building, restyling, or reviewing any web UI — pages, components, modals, sheets, layouts, CSS tokens, typography, or anything affecting the Vite bundle size.
---

# Himig Frosted UI

## 1. Matte frosted glass ONLY

- **Surfaces:** translucent dark **matte** panels (e.g., `rgba(18, 18, 22, 0.6)` range) over a solid dark base. Never pure glossy black, never bright glass.
- **Blur:** `backdrop-filter: blur(12px–18px)` (plus the `-webkit-` prefixed form), centralized in shared CSS tokens — no ad-hoc per-component blur values.
- **Fallback:** always ship a solid dark fallback for low-end TV browsers that lack `backdrop-filter` support (`@supports not (backdrop-filter: blur(1px))` → opaque dark surface, same layout).
- **Borders:** crisp `1px` low-opacity borders (e.g., `rgba(255, 255, 255, 0.08)`) to define panel edges.
- **Typography:** Manrope or Inter clean sans-serif with a consistent type scale; no condensed/display mixes.

## 2. Never

- **No liquid glass:** no glossy specular highlights, refraction, displacement, or distortion effects.
- **No cluttered gradients:** no multi-color gradient washes, neon glows, or animated shadows/glow loops.
- **No heavy continuous animation during video playback** (budget TV discipline — Cortex-A53 class boxes); prefer opacity/transform-only micro-transitions.

## 3. Bundle budget

- Keep the **main Vite entry chunk under 500 kB** — check `npm run build` output every time UI work lands.
- Lazy-load heavy dependencies (`peerjs`, `qrcode`, `jsqr`) and dynamically import routes/sheets; keep source files modular, single-responsibility, and under 250 lines.
- No new runtime dependency without a size justification against this budget.
