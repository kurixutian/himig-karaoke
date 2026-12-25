---
name: himig-frosted-ui
description: Strict, enforceable matte frosted-glass UI/UX Design System for Himig Karaoke. Use when building, restyling, reviewing, or auditing any web UI — pages, components, modals, sheets, miniplayers, player HUDs, layouts, CSS tokens, typography, or anything affecting the Vite bundle size.
---

# Himig Frosted UI — Design System Skill

Binding UI/UX design system for all `web/` work in Himig Karaoke. Aesthetic target: **native matte frosted-glass music app** (quiet, crisp, effortless to scan at arm's length on a phone or 10 feet away on a TV).

---

## 1. Visual Direction (Matte Frosted Glass — Native Music App Feel)

### Typography
- Use clean sans-serif **Manrope / Inter** (`'Manrope', 'Inter', system-ui, -apple-system, sans-serif`) with consistent size hierarchy across headings, titles, metadata, and captions; never mix condensed/display faces.
- Apply **tight negative tracking** on display titles and section headings (e.g., `-0.02em` to `-0.03em`).
- Use `font-variant-numeric: tabular-nums` on **every** clock, timer, playback duration, room code, play count, and stat metric so digits never jitter.

### Surfaces & Elevation (3 Clean Matte Tiers)
1. **Tier 0 — Deep Canvas:** solid dark base (`#0f1411` / `#000000` AMOLED) with `color-scheme: dark` set on `:root` / `html` so native scrollbars, inputs, and form controls match the dark surface.
2. **Tier 1 — Frosted Glass Surface:** translucent dark matte panel (`rgba(18, 20, 24, 0.72–0.78)`) with centralized `backdrop-filter: blur(14px–18px)` (+ `-webkit-` prefix) via CSS tokens — never ad-hoc per-component blur values.
3. **Tier 2 — Elevated Interactive Control:** subtle stepped fill (`rgba(255, 255, 255, 0.06–0.10)` or `--surface-2`/`--surface-3`) for pills, buttons, active tabs, and inputs.
- **TV/legacy fallback:** always provide `@supports not ((backdrop-filter: blur(1px)) or (-webkit-backdrop-filter: blur(1px)))` mapping frosted surfaces to a solid dark opaque panel (`#17191d`) with the same layout and borders.
- **Borders:** thin, seamless `1px` low-opacity borders (`rgba(255, 255, 255, 0.08)`).
- **Never:**
  - **No liquid glass:** no specular highlights, glossy glare, refraction, displacement, or distortion effects.
  - **No chunky double focus rings:** use a single crisp `:focus-visible` ring (never `:focus` on initial modal mount that draws a loud box before keyboard navigation).
  - **No heavy boxy card-inside-card nesting:** do not nest bordered `.card` containers inside other bordered `.card` containers; separate sections with spacing or single `1px` hairlines.
  - **No cluttered gradients or neon glow loops:** keep the ambient stage glow subtle, static/low-opacity, and toggleable; zero heavy continuous animations during video playback (Cortex-A53 budget TV discipline).

### Color & Input Discipline
- Keep the accent **sage/mint** (and user-selected Material theme accent) subtle and intentional — **max 1 primary solid CTA per view**. Secondary actions use tonal, surface, or ghost pills.
- **Never leave raw unstyled browser inputs.** Every `<input type="text|number|search|password">`, `<select>`, and `<textarea>` must explicitly inherit dark matte surface, border, radius, padding, `color`, `caret-color`, and matching control height.

---

## 2. Strict Layout & Anti-Overlap Rules

### Header & Chrome Budget
- On mobile Home/Search (`390px`), collapse or streamline secondary chrome so the **first song result is visible well above the fold**.
- Maximum **3 compact header bands** above the song feed (Brand/Room header, Tabs/Search, Filter chips). Combine or horizontally scroll filter chips into a **single clean row** with hidden scrollbar and subtle edge fade.

### Zero Collisions on Player HUD
- **Top bar:** use a **2-row or flex-wrap-safe structure** with `env(safe-area-inset-top)` padding — Row 1: compact room/action pills; Row 2: truncated song title + artist — so buttons **never** collide with or cover text at any width.
- **Bottom controls:** sit inside a dedicated dark gradient scrim above YouTube's native chrome with `env(safe-area-inset-bottom)` padding, aligned baseline/center spacing, `>=40–44px` tap targets, and zero icon bleed.

### No Crushed Labels
- **Never** cram the user name/avatar pill and all 6 reaction buttons onto the same narrow mobile row.
- Put emoji reactions in their **own horizontal strip** or inside the **expandable Now Playing sheet** so the singer's name stays readable and never truncates to 4 characters.

### Compact Miniplayer
- On mobile, limit the bottom miniplayer bar to: **Thumbnail + 2-line Title/Artist + max 2 primary controls (`Play/Pause` + `Next`)**.
- Move secondary controls (`Tune` / `Restart` / volume / share / reactions) into the **expanded Now Playing sheet** so track titles stay legible.

### Snug Badges & Non-Blocking Toasts
- Status badges (`Reserved`, `Played`, `Pinned`, `Offline`) must be compact pills using `width: fit-content` and `display: inline-flex; align-items: center;` — never full-width stretched bars.
- Toast notifications must be **compact single-line pills** anchored cleanly at the **top** or **right above the miniplayer** with `pointer-events: none` — never giant multi-line cards blocking the middle of the song list.

### Every Interactive Action Must Look Interactive
- Paired actions (e.g., **Export / Merge / Replace** JSON), modal footer buttons, `<label class="button">` file pickers, and adjacent inputs must share **matching height, border radius, font weight, padding, and matte surface tokens** so every clickable element clearly reads as interactive.

---

## 3. Bundle Budget

- Keep the **main Vite entry chunk under 500 kB** — verify `npm run build` output after every UI change.
- Lazy-load heavy dependencies (`peerjs`, `qrcode`, `jsqr`) and dynamically import secondary routes, sheets, and modals.
- Keep source files modular, single-responsibility, and target **< 250 lines**.
- No new runtime dependency without a size justification against the 500 kB budget.

---

## 4. Required Visual Self-Audit Checklist

Before declaring **any** UI task finished, check every item below (via code inspection and, when Chromium is available, headless screenshots in `$TMPDIR` at `390×844` mobile and `1440×900` desktop):

- [ ] **No unstyled inputs:** all `text`, `number`, `search`, `password`, and `select` elements use dark matte tokens + `color-scheme: dark`.
- [ ] **No double-outline focus rings on initial load:** modals/sheets do not display loud rings before keyboard navigation; only crisp single `:focus-visible` outlines.
- [ ] **No card-inside-card double borders:** clean 3-tier matte elevation without nested bordered boxes.
- [ ] **No text collisions or crushed labels:** Player HUD top/bottom bars, quick strip, and miniplayer leave titles/names fully readable with zero overlap.
- [ ] **Snug badges & compact single-line toasts:** no stretched badges; toasts never block the middle of the song list.
- [ ] **390px mobile + 1440px desktop spacing:** balanced single-column mobile (first song above the fold, max 3 header bands, compact 2-button miniplayer) and balanced multi-column widescreen (`>=900px` 2-col, `>=1280px` 3-col), zero horizontal overflow (`scrollWidth <= innerWidth`).
- [ ] **Interactive parity:** paired actions and modal buttons share matching height, radius, and matte surface styling; max 1 primary accent CTA per view.
- [ ] **Bundle & fallback check:** `npm run build` keeps main entry `< 500 kB`; `@supports not` dark opaque fallback present for all new frosted surfaces.
