# Lexflare — Product, UI/UX & Game Specification (`docs/SPEC.md`)

## 1. Product Vision

**"Open in 3 seconds, lock into flow, and burn academic English vocabulary into memory at maximum time efficiency."**

- **Target Audience**: Learners preparing for academic English study and exams (upper-intermediate to proficient, **Level B2–C2**) and any English learner seeking a fast, tactile, zero-clutter vocabulary studio.
- **Trademark-Free Terminology (UI rule)**: The UI never names a test brand (no "IELTS") and never shows exam score bands ("Band", `6.0` / `7.0` / `8.0`). Learners see **Academic English**, **Core Topics**, and **Level B2 / C1 / C2**. Internal data keys stay unchanged for backward compatibility (`band: 6 | 7 | 8` in `words.jsonl`, track id `ielts-topics`); the build gate rejects the brand name in any learner-facing data text (DATA_PIPELINE §4).
- **Core Experience Pillars**:
  1. **100% Stateless & Zero Friction**: No sign-up, no saved progress or completion marks, no high-score clutter, no import/export/reset UI, and zero loading spinners between cards or rounds.
  2. **Zero-Scroll Command Launcher**: Even with 3,000–5,000 words (30–50 sections), the home screen fits cleanly inside a single viewport (`100dvh`) with instant 1-click / `Enter` launch.
  3. **Addictive Game Feel**: Tight visual feedback, zero-latency procedural audio, and 5 distinct arcade modes targeting different memory pathways.

---

## 2. Content Organization

The master vocabulary (target: 3,000–5,000 words) is structured hierarchically:

- **Tracks**:
  - `academic-core`: High-frequency academic and foundational words.
  - `ielts-topics` (displayed as **Core Topics**; the id is a frozen data key): High-value social, policy, and academic topic words across core academic themes.
- **Sections**: **100 words per section** (e.g., `sec-001` through `sec-050`), ordered by level (B2 -> C1 -> C2; internal `band` 6 -> 7 -> 8), with enriched words first within each level, then frequency. Core 01 is therefore fully enriched, so every mode (including Chain Link, Paraphrase and Cloze) is playable from the first launch.
- **Units**: Each 100-word section is divided into **5 units of 20 words** (`unit: 1..5`) for quick 1–2 minute micro-sessions.
- **Cross-Cutting Scopes**: Study and Arcade modes support filtering by **Section/Unit**, **Level (`B2` / `C1` / `C2`)**, **Topic**, or **All Random**.

---

## 3. Study Modes

### 3.1 Flashcard Mode (Binary 2-Choice, Single-Session Mastery)

- **Controls (Strict 2-Choice)**:
  - **Flip Card**: `Space` / `Enter` / Tap card
  - **Known**: `ArrowRight` / `L` / Swipe Right / Right thumb button
  - **Unknown**: `ArrowLeft` / `H` / Swipe Left / Left thumb button
  - **Expand Details**: `D` / Detail button (opens drawer with nuanced explanation, academic paraphrases, collocations, and academic examples)
- **In-Session Retry Loop**:
  - Words marked **Unknown** queue into an immediate **Retry Round** at the end of the pass until 100% of the session is marked Known (session-only; resets cleanly on exit).
- **Session Options**: Direction (`EN -> JA` / `JA -> EN` / `EN -> Paraphrase`) and Order (Sequential / Shuffled).

### 3.2 Drill Mode (Flexible Quick Check)

- **Question Types**:
  1. **Meaning (4-Choice)**: English word -> short Japanese core meaning (same-POS / same-level distractors).
  2. **Paraphrase (4-Choice)**: English word -> academic synonym/paraphrase (automatically filters to `enriched` words).
  3. **Collocation / Cloze**: Fill the blank in an academic collocation or academic example sentence (automatically filters to `enriched` words).
- **Pacing**: Correct answers flash briefly and auto-advance (~400ms); incorrect answers show the right answer and advance on tap/key.

---

## 4. Arcade (Game) Modes

All 5 arcade modes share a unified, stateless **Arcade Engine** with user-configurable durations (`60s` / `120s` / `180s` / custom / `Endless 3 Lives`), combo multiplier (`x1.0` -> `x1.5` -> `x2.0` -> `x3.0`), **FEVER** state visuals (Signal Orange / Warm Amber glow), procedural Web Audio API SE (`synthSe`), and an instant post-run **3-Second Mistake Recap** with 1-click **"Retry Missed Words"** and **"Play Again"**.

### 4.1 Beat Drop (4-Lane Falling Sprint)

- **Mechanic**: A prompt word appears at the top while 4 answer blocks descend down 4 lanes (`requestAnimationFrame` + `dt`). Strike the matching block before it hits the bottom.
- **Variants**: `Meaning Drop`, `Paraphrase Rush`, `Reverse Drop`.
- **Controls**: PC `D`/`F`/`J`/`K` (or `1`–`4`) + wide mobile thumb tap pads. Combo speed scaling + `FAST BONUS`.

### 4.2 Type Rush (High-Speed Typing)

- **Mechanic**: Given a core Japanese meaning (plus POS badge and optional hint), type the exact target English word.
- **Controls**: Live per-character evaluation, **auto-submit on final character**, `Tab` letter hint, `Esc` skip, `altSpellings` (UK/US) acceptance, plus a mobile-friendly **Letter Tiles Mode** toggle.
- **Metrics**: In-session Score, **WPM**, **Accuracy %**, and **Max Combo**.

### 4.3 True / False Blitz (Ultra-Fast Binary ○/× Swipe)

- **Mechanic**: A single pair (`mitigate = 軽減する` or `mitigate ≈ alleviate`) flashes center-screen with a fast shrinking fuse timer (~2.0s, tightening smoothly with combo). Judge **True** (`→` / `L` / Swipe Right) or **False** (`←` / `H` / Swipe Left) before the fuse expires.
- **Why It Shines**: Zero time spent reading 4 options—achieves 50–80 reps per minute, shares Flashcard muscle memory, and feels electric on mobile thumb swipes.
- **Rules**: About half the cards are true. False cards borrow the gloss/paraphrase of an unrelated word from the same POS/level tier first, so they are plausible. Fuse = `2000ms − 30ms × combo` (floor `1100ms`); answering within the first 40% of the fuse earns `FAST BONUS`. A wrong call or expired fuse shakes the card, shows the true pairing for ~0.7s, then moves on. Pairs option (`pair`): `Meaning` (`=`), `Paraphrase` (`≈`, enriched only), `Mixed`.
- **Controls**: Swipe the card, tap the large `× False` / `○ True` thumb pads (they act on pointer-down), or use `←`/`H` and `→`/`L`.

### 4.4 Match Grid (Endless Pair-Clearing Puzzle)

- **Mechanic**: A 12-tile grid (`6 English` + `6 Meaning/Paraphrase` shuffled). Tap/click any matching pair to snap-clear both tiles with crisp haptic-like animation and SE; cleared slots **immediately refill** with fresh pairs (no board reset pauses).
- **Why It Shines**: Zero waiting between questions—players chain clears as fast as eyes and fingers allow. Ideal for touch and mouse play.
- **Rules**: The board never holds two related words (shared gloss or paraphrases) or two identical definitions, so every pair is unambiguous. A refill's definition may land on an existing definition's slot (which moves into the freed slot), so the two fresh tiles are not always side by side. Selecting two tiles of the same side just moves the selection. A mismatch shakes both tiles with a soft tick, breaks the combo and records the word, but never stops play. Clears within 1.5s of the previous clear earn `FAST BONUS`. Tiny scopes (e.g. a missed-word retry) are topped up with other loaded words. Pairs option (`pair`): `Meaning` or `Paraphrase` (enriched only).
- **Controls**: Tap/click, or `Q W E R` / `A S D F` / `Z X C V` for the 4×3 desktop board (3 columns on phones).

### 4.5 Chain Link (Academic Paraphrase & Collocation Orbit)

- **Mechanic**: A focus word sits at the center surrounded by orbiting candidate nodes (mix of valid academic paraphrases/collocations and distractors). Tap valid links in sequence to build a glowing chain; completing a word smoothly transitions the last linked word (or next target) to the center.
- **Graceful Scope**: Uses `enriched` entries with populated `paraphrases`/`collocations` (and clearly indicates availability if a selected scope has no enriched words yet).
- **Rules**: Six orbit nodes: three valid links (preferably two `≈ paraphrases` and one collocation partner such as `～ the impact of`) plus decoys taken from unrelated enriched words, in the same mix of kinds. Each valid tap scores and draws a Signal Orange link (Amber during FEVER). Clearing a word with no wrong tap earns `PERFECT` (counted like `FAST BONUS`). Two wrong taps break the chain: the missing links are outlined, then the next focus word arrives. The orbit drifts slowly; this is turned off under `prefers-reduced-motion`. Below `sm` (phones) the field is 3:4 portrait and the nodes sit on an ellipse's top and bottom arcs (±35°–145°, never level with the focus card), bobbing gently instead of rotating, so at 360px no node overlaps the focus word or leaves the screen.
- **Controls**: Tap a node, or press `1`–`6`.

---

## 5. UI & Design System (Wide Studio Layout, Zero Layout Shift)

### 5.1 Home Screen Architecture (Natural Scroll, Flagship Hero, Zero Vertical Bloat)

Designed to feel expansive, fluid, and flagship-grade on wide desktop monitors (`max-w-7xl`), using **natural document scrolling (`min-h-dvh` with sticky top bar and sticky bottom LaunchBar—never a rigid `h-dvh overflow-hidden` viewport trap)**, while keeping section lists bounded via pagination:

1. **Wide Sticky Top Bar (`max-w-7xl`, 56px)**:
   - Left: Custom minimalist **Lexflare** geometric SVG logo mark (Signal Orange) + wordmark.
   - Right: **Install App button** (native prompt via `beforeinstallprompt` when offered; otherwise a one-line, platform-specific install hint; hidden only when already running installed), **SE Mute toggle**, and **Dark/Light Theme toggle**—no search bar, no Settings modal, no Import/Export, no progress badges.
2. **Flagship Hero Section with Kinetic Ambient Flow**:
   - Generous, high-craft hero section framing the title (`Academic English` eyebrow, `Lexflare` / `Vocabulary Studio` display heading, concise tagline, and live corpus summary).
   - Backed by a **refined, futuristic flowing-line / undulating wave ambient graphic** in Signal Orange & Warm Amber (smooth GPU-composited SVG/Canvas kinetic contour ribbons with a subtle radial glow and soft bottom gradient fade into the workspace—strictly honoring `prefers-reduced-motion` and tuned for both dark and light modes).
3. **Rich Tactile Mode Showcase (Wrapping Grid)**:
   - Visually distinct **Mode Cards** grouped into **Core Study** (`Flashcard`, `Drill`) and **Arcade** (`Beat Drop`, `Type Rush`, `Blitz`, `Match Grid`, `Chain Link`), with crisp iconography, concise taglines, shortcut badges (`1`–`7`), and crisp Signal Orange active state.
   - Arcade cards use a spacious wrapping grid (`grid-cols-2 lg:grid-cols-3`) so cards stay well-proportioned and scale gracefully as new modes are added.
4. **Bounded, High-Craft Scope & Section Explorer (Zero Endless Scrolling, Zero Dead Ends)**:
   - Scope tabs (`Sections` | `Level` | `Topic` | `All Random`) + view-only filter pills (`All` / `Academic Core` / `Core Topics` / `✦ Enriched`).
   - **Level cards (`B2` / `C1` / `C2`)** use a 4-layer editorial layout: bold monospace level + tier label (`Core` / `Precision` / `Mastery`); a 1–2 line description of what the tier builds (shown from `lg` up, where cards are wide enough); three sample-word chips; and a hairline corpus-share bar above `XX% of corpus` and word/section counts (all computed from the manifest).
   - **All Random** shows the corpus at the same density: total words, summary pills (sections, enriched) and a `B2` / `C1` / `C2` level-mix bar with per-level share.
   - Every scope tab renders at exactly the same body height at every width (phones: one page of 2-column section cards; `sm`+: two rows of 5), so switching tabs never shifts the page.
   - **Paginated Wide Section Card Grid**: 4–5 column grid (`10` sections per page with instant range tabs `01–10`, `11–20`, ...) so cards stay rich and legible without endless vertical scrolling.
   - Each section card shows its number, title, track, level range badge (`B2–C2`), word count, an enriched indicator (✦), and a hairline level-mix bar. The page is derived from the selection; a range tab jumps to that page's first section, and arrow keys flow across pages.
   - Whenever an enriched-only mode/option (`Chain Link`, `Paraphrase`, `Cloze`) is selected on a section with `0` enriched words, show a **1-click `Jump to Enriched` button** alongside the notice so users never hit a dead end.
   - The sticky wide bottom **Launch Bar** (one fixed row from `sm`; on phones three fixed rows: full-width Unit pills, a swipeable row of mode-option pills, then summary + START) carries the selected section's inline `Unit: [All] [1] [2] [3] [4] [5]` pills, mode-specific option pills, a fixed-height scope/session summary, and a prominent **`START` (`Enter`)** button.
   - Session completion / results screens include a **`Next Unit →` / `Next Section →`** CTA (when launched on a Unit/Section scope) for uninterrupted back-to-back runs.
5. **Minimal Studio Footer**:
   - Positioned cleanly below the workspace (never obscured by the sticky `LaunchBar`).
   - Left: **Lexflare** brand mark, concise tagline, and clean-room note (`Public Domain / CC0 · Stateless · Zero tracking`).
   - Right: Tactile **card-style GitHub link** (`https://github.com/rikuto-mikado`, `@rikuto-mikado`, GitHub icon, subtle arrow-up-right hover motion, `target="_blank" rel="noopener noreferrer"`).

### 5.2 Visual Identity, Zero-Jitter Craft & Ergonomics

- **Zero Layout Shift (CLS = 0) Standard**:
  - Clicking, hovering, or switching modes/scopes/sections must **never** cause borders, text, cards, or bars to jump or jitter.
  - Keep border widths constant across default/hover/active states (use `box-shadow` / inset `ring` instead of toggling `border` vs `border-2`).
  - Never toggle `font-weight` on hover/selection in ways that shift button widths; reserve fixed heights/slots for dynamic status notes and option bars; apply `scrollbar-gutter: stable` on root.
- **Color Palette (Zero Purple/Indigo)**:
  - **Primary Accent**: Signal Orange / Warm Amber (`#F97316` / `#FF6B2C`, hover `#FB923C`, secondary highlight `#F59E0B` / `#FBBF24`) paired with deep neutral charcoal/zinc dark surfaces (and crisp high-contrast light mode).
- **Typography**: `Inter` / `Plus Jakarta Sans` for English headwords, `JetBrains Mono` (`tabular-nums`) for timers/scores/typing, `Noto Sans JP` for Japanese.
- **Dual-Device Ergonomics**: Full PC keyboard control + mobile lower-third thumb-zone ergonomics; below `sm`, every tap target is ≥ 44px (segmented pills render 44px tall; small icon/text buttons get an invisible 44px hit area), `<Kbd>` hints are hidden, and short Japanese labels (`.ja-label`) wrap only between phrases (e.g. at `・`); strictly respect `prefers-reduced-motion`.

---

## 6. Stateless Architecture & URL Routing

- **Zero Saved Study State**: Do NOT store section progress, completion checkmarks, bookmarks, high scores, or ghosts. Do NOT include Settings modals or Import/Export/Reset controls.
- **Minimal UI Preferences Only**: Only `theme` (`dark` | `light`) and `soundEnabled` (`boolean`) may be persisted via tiny `localStorage` keys.
- **URL-Driven Direct Launch**: Encode mode, scope, and key options in URL hash/query params (e.g., `#/blitz?scope=sec-004&unit=2&sec=60`) so users can natively browser-bookmark any favorite drill or section without needing an in-app save system.
- **100% Offline PWA** (`vite-plugin-pwa`, `registerType: "autoUpdate"`, configured in `frontend/vite.config.ts`):
  - Web app manifest: `name` / `short_name` `Lexflare`, `display: standalone`, `theme_color` / `background_color` `#09090b` (dark charcoal), Signal Orange icons in `frontend/public/icons/` (`icon.svg`, `icon-192.png`, `icon-512.png`, maskable `icon-maskable.svg` / `icon-maskable-512.png`, and `apple-touch-icon.png` 180×180).
  - The Workbox precache holds the app shell (HTML/JS/CSS/SVG/PNG), the locally bundled `@fontsource` `.woff2` fonts, and **every** vocabulary chunk (`data/manifest.json` + `data/sections/*.json`), so every section and game works offline after the first visit. `?v=` cache-key params on chunk URLs are ignored for precache matching. A `CacheFirst` runtime route covers any future external font origin.
  - The service worker and the precache are the only browser storage besides the two UI pref keys. They hold static assets only, never study state.
  - **Install button** (`frontend/src/app/InstallButton.tsx`, logic in `frontend/src/services/install.ts`): Chromium captures `beforeinstallprompt` at startup and the header icon opens the native prompt. Every other browser (or Chromium before the event fires) gets a one-line popover: iOS "Tap Share → Add to Home Screen", macOS Safari "Choose File → Add to Dock", Android "Tap ⋮ → Add to Home screen", otherwise "Install from your browser menu" (each "… for offline use"; closes on outside tap or `Esc`). The button hides only when running installed (`display-mode: standalone` / `minimal-ui`, or iOS `navigator.standalone`; browser fullscreen does not count) or after `appinstalled`. It renders left of the Mute/Theme buttons, so showing it never moves them.

### 6.1 URL Contract

| Route        | Purpose                                                                                                                                                                                                        |
| :----------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `#/`         | Launcher. Its selection is mirrored into the query (`#/?mode=drill&scope=sec-004&unit=2&type=cloze`) via in-place `replaceState`, so it is bookmarkable and sessions return to it with everything re-selected. |
| `#/<mode>?…` | Direct launch. Modes: `flashcard`, `drill`, `beat-drop`, `type-rush`, `blitz`, `match-grid`, `chain-link`.                                                                                                     |

| Param   | Values (default first)                                                                                                                                       | Used by           |
| :------ | :----------------------------------------------------------------------------------------------------------------------------------------------------------- | :---------------- |
| `scope` | `sec-001`…, `level-b2` / `level-c1` / `level-c2`, `topic-<id>`, `all` (legacy `band-6` / `band-7` / `band-8` bookmarks are still read as the matching level) | all modes         |
| `unit`  | `1`–`5` (omit = whole section; only with a section scope)                                                                                                    | all modes         |
| `dir`   | `en-ja` / `ja-en` / `en-para`                                                                                                                                | Flashcard         |
| `order` | `sequential` / `shuffled` (`scope=all` always shuffles)                                                                                                      | Flashcard         |
| `type`  | `mixed` / `meaning` / `paraphrase` / `cloze`                                                                                                                 | Drill             |
| `n`     | `20` / `10` / `50` / `0` (= every word)                                                                                                                      | Drill             |
| `v`     | `meaning` / `paraphrase` / `reverse`                                                                                                                         | Beat Drop         |
| `hint`  | `paraphrase` / `cloze` / `none`                                                                                                                              | Type Rush         |
| `input` | `keyboard` / `tiles`                                                                                                                                         | Type Rush         |
| `pair`  | `meaning` / `paraphrase` / `mixed` (Blitz only)                                                                                                              | Blitz, Match Grid |
| `sec`   | `60` / `120` / `180` / custom `30`–`600` / `0` (= Endless, 3 lives)                                                                                          | Arcade modes      |

- Params equal to their default are omitted; unknown or malformed values fall back to defaults (an invalid `scope` falls back to the first section).
- Persisted keys: `wordbox:theme` (`dark` | `light`) and `wordbox:sound` (`on` | `off`) — plain strings, no JSON.

### 6.2 Keyboard Shortcuts

- **Launcher**: `1`–`7` mode · `←→↑↓` section (5 cards per row on desktop, 2 on phones; moves flow across pages; the focused card grid also supports `Home`/`End`) · `U` cycle unit · `Enter` START. Focused mode cards move with arrows too.
- **Results screens**: `N` Next Unit / Next Section (shown only for Section/Unit runs with a following scope; enriched-only modes skip ahead to the next scope that has enriched words).
- **Global**: `M` sound · `T` theme. (There is no search palette; the home screen stays launcher-only.)
