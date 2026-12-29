---
name: himig-frosted-ui
description: Strict, enforceable Obsidian Editorial Matte design system for Himig Karaoke. Use when building, restyling, reviewing, or auditing any web UI — pages, components, modals, sheets, miniplayers, player HUDs, layouts, CSS tokens, typography, or anything affecting the Vite bundle size.
---

# Himig Frosted UI — Obsidian Editorial Matte Design System

Binding UI/UX design system for all `web/` work in Himig Karaoke. Aesthetic target: **native Obsidian Editorial Matte music app** (quiet charcoal surfaces, crisp typography, restrained Studio Mint accent, effortless to scan at arm's length on a phone or 10 feet away on a TV).

---

## 1. Visual Direction (Obsidian Editorial Matte)

### Brand Logo Rule (Non-Negotiable)
- **Always render the official `icon-192.png` brand mark** (`<img src={`${import.meta.env.BASE_URL}icon-192.png`} alt="Himig Karaoke" />`) inside `.brand-mark` in the header, onboarding modal, and TV lobby.
- **Never** replace the user's logo with a generic SVG waveform or placeholder glyph.

### Typography
- Use clean sans-serif **Manrope / Inter** (`'Manrope', 'Inter', system-ui, -apple-system, sans-serif`) with deliberate scale contrast across display headings, titles, metadata, and captions.
- Apply **tight negative tracking** on display titles and section headings (`-0.02em` to `-0.03em`).
- Use uppercase **micro-labels** (`11px`, `0.08em` tracking, muted opacity) sparingly for true section eyebrows and room metadata.
- Use `font-variant-numeric: tabular-nums` on **every** clock, timer, playback duration, room code, play count, queue index, and stat metric so digits never jitter.

### Color & Surface System (3 Neutral Obsidian Tiers)
1. **Tier 0 — Deep Canvas:** neutral obsidian `#09090b` (Pure AMOLED mode `#000000`) with `color-scheme: dark` set on `:root` so native scrollbars and form controls match.
2. **Tier 1 — Elevated Matte Surface:** solid charcoal `#121216` for resting panels, bento stats, modals, and sheets. Use translucent matte frosted glass `rgba(20, 20, 24, 0.78)` with centralized `backdrop-filter: blur(16px)` (+ `-webkit-` prefix) **ONLY** on sticky headers, bottom dock, dropdowns, overlays, and sheets/modals (`maxBF <= 4`, **`0` inside scrolling lists**).
3. **Tier 2 — Stepped Interactive Surface:** `#1a1a20` / `#23232b` for inputs, tonal buttons, segmented controls, and hover/active states.
- **TV / legacy fallback:** always provide `@supports not ((backdrop-filter: blur(1px)) or (-webkit-backdrop-filter: blur(1px)))` mapping frosted surfaces to opaque `#121216` with the same layout and borders.
- **Borders:** ultra-subtle `1px` hairlines (`rgba(255, 255, 255, 0.06–0.08)`) — never chunky grey boxes.
- **Text hierarchy:** `#f5f5f7` primary, `#9898a2` secondary, `#63636e` muted.
- **Accent discipline:** default theme **Obsidian** uses Studio Mint `#6ee7b7` **sparingly** (single primary CTA per view, active tab underline, active toggle switch, subtle progress sweep). Alternate themes (`Sage`, `Sky`, `Lavender`, `Sand`) share the exact same neutral charcoal matte surfaces and swap only accent tokens.
- **Never:**
  - **No muddy olive-green canvas** and no random single bright-green stat tile.
  - **No box-itis / card-inside-card nesting:** no outer bordered wrapper cards around Home/Search/Queue song lists; let edge-to-edge hairline rows carry the layout.
  - **No liquid glass, chunky double focus rings, or animated glow loops:** static low-opacity atmospheric radial glow is allowed on the idle TV Lobby (zero animation / zero `backdrop-filter`, Cortex-A53 budget TV discipline).

### Input & Control Discipline
- **Never leave raw unstyled browser inputs.** Every `<input>`, `<select>`, and `<textarea>` explicitly inherits dark recessed surface (`#0d0d11`), `1px` hairline border, `10px` radius, `color`, `caret-color`, and matching control height.
- Use GPU-composited native `.toggle-switch` controls (`transform: translateX(...)`) for boolean preferences (Party Mode, Allow Multiple Reserves, Pure AMOLED Black).
- Keep the search field unified: recessed borderless-feeling dark input container with a calm neutral internal **Search** button (never a loud competing bright-green pill).

---

## 2. Strict Layout, Anti-Overlap & 120Hz Rules

### Header & Chrome Budget
- Maximum **3 compact header bands** above the mobile song feed; keep the first song visible well above the fold on `390×844`.
- Single clean sticky frosted top bar (Brand logo + room status + compact Scan/Stage actions), inline singer identity row, crisp underline tab navigation, and single horizontally scrollable filter chip row with subtle edge fade.

### Zero Collisions & Snug Components
- **Player HUD:** flex-wrap-safe top bar (`env(safe-area-inset-top)`) + floating Obsidian bottom controls capsule (`env(safe-area-inset-bottom)`), keeping `>= 40–44px` tap targets. Always keep room code, **Songs**, and **Controls** reachable on `EmbedErrorOverlay`.
- **Reactions:** keep emoji reactions in their own unified matte capsule strip — never crammed onto the singer-name row.
- **Miniplayer Dock:** edge-to-edge frosted Obsidian dock with crisp thumbnail, 2-line title/singer, subtle `2.5px` bottom luminous mint progress sweep (`transform: scaleX(...)`), and max 2 primary mobile controls (`Play/Pause` + `Next`).
- **Badges & Toasts:** snug `width: fit-content` status pills; compact single-line `pointer-events: none` toast pills above the miniplayer.

### 120Hz GPU Compositing Rules
- Animate **only** `transform`, `opacity`, and `background-color`/`border-color` — **zero** `transition: width`, `height`, `top`, `left`, `margin`, or `padding`.
- All progress fills (`RemotePlaybackBar`, summary card, Now Playing sheet, Queue spotlight) use `transform-origin: left center` + `transform: scaleX(...)`.
- Add `contain: layout style;` on scrolling `.song-row` items.

---

## 3. Bundle Budget

- Keep the **main Vite entry chunk under 500 kB** — verify `npm run build` output after every UI change.
- Lazy-load heavy dependencies (`qrcode`, `jsqr`) and dynamically import secondary routes, sheets, and modals.
- Keep source files modular, single-responsibility, and target **< 250 lines**.

---

## 4. Required Visual Self-Audit Checklist

Before declaring **any** UI task finished, verify across `390×844` mobile, `1024×768` tablet, `1440×900` desktop, and `1920×1080` TV:

- [ ] **Official logo preserved:** `icon-192.png` inside `.brand-mark` (never replaced with SVG placeholder).
- [ ] **Obsidian Matte palette & restrained accent:** `#09090b` canvas (`#000000` AMOLED), neutral charcoal surfaces, max 1 solid accent CTA per view, uniform bento tiles.
- [ ] **Zero box-itis:** edge-to-edge hairline rows in Home/Search/Queue; no card-inside-card double borders.
- [ ] **120Hz smoothness:** `maxBF <= 4`, `0` `backdrop-filter` in scrolling lists, `0` non-composited transitions, `@supports not` opaque fallbacks intact.
- [ ] **Zero overflow, collisions, or errors:** `scrollWidth <= innerWidth`, zero overlapping controls/HUD text, zero console/page errors, modern main entry `< 500 kB`.
