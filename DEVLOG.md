# Dev Log — 2.5D Virtual Office

> Updated on **2026-12-24 07:40:31 UTC** · Collaborator agents prepend new entries under **Pending** before pushing. Repo owner runs `make devlog` after merging to stamp commit hashes and move merged entries to **Merged on `main`**.

## Remote Branches

| Branch | Commit | Date | Latest Author | Ahead of `main` |
| --- | --- | --- | --- | --- |
| `adrian-dev` | `246e9ff` | 2026-12-24 | adrian.ong | 0 |
| `aryan-dev` | `cdda307` | 2026-12-23 | HARLEY NG HARL XHYUEN | 0 |
| `dev` | `a28f66b` | 2026-12-24 | HARLEY NG HARL XHYUEN | 0 |
| `main` | `a28f66b` | 2026-12-24 | HARLEY NG HARL XHYUEN | — |

## Pending (Not on `main` yet)

### Krusty Kash Lucky Roulette Table (v1.32.0)
2026-12-30 18:16 · `main` · **Harley** · `[SQL]`

- **Summary:**
  - Added a placeable 2D/2.5D Roulette Table to the Lounge catalog in Map Studio and default layouts so players can wager Krusty Kash.
  - Built an animated European single-zero roulette wheel modal with 2× outside bets, 3× dozens, 36× straight number/green bets, procedural casino sound effects, recent spin history, and session profit/loss.
  - Added and applied an atomic server-authoritative Supabase roulette RPC and wager ledger (`spin_krusty_roulette`, `krusty_kash_wagers`) with Local Demo Mode parity.
- **Supabase SQL touched:** `supabase/migrations/20261230113000_krusty_kash_roulette.sql`, `supabase/schema.sql`

### Golf cart 3rd-person free mouse-look orbit (v1.31.2)
2026-12-29 18:03 · `main` · **Harley**

- **Summary:**
  - Added 360° free mouse-look orbit while driving golf carts in 3rd-person view (pointer-lock or LMB/RMB drag) without changing driving controls.
  - Prevented left-clicking while driving near your ball from starting a swing and added smooth auto-recentering while driving.
- **Supabase SQL touched:** None

### Global FPS chat accessible everywhere (v1.31.1)
2026-12-29 17:58 · `main` · **Harley**

- **Summary:**
  - Extracted the translucent FPS chat overlay into a global component mounted above modals, Zen Mode, Map Studio, Duel Arena, and Golf Arena with a floating Chat toggle button in fullscreen modes.
  - Mapped `Enter` to open chat everywhere (and `T` in Golf so `Enter` swinging keeps working), exiting pointer lock automatically when opening chat.
  - Isolated Golf and Duel keyboard/mouse input while typing in chat so messages never trigger movement, shots, or attacks.
- **Supabase SQL touched:** None

### Multi-floor HQ, FPS chat, perf boost & PR #8 merge (v1.31.0)
2026-12-29 17:54 · `main` · **Harley & Aryan**

- **Summary:**
  - Merged PR #8 (multi-floor 1F-4F, gym props, arcade mini-games, companion pets, go-kart drift, and Golf fixes) while preserving Main HQ's stacked 2-floor atrium and enabling 1F-4F editing in Map Studio.
  - Fixed live Supabase/Demo cross-floor ghost teammates, lift floor-teleport/alignment, and empty left-column lowerFloor generation.
  - Moved the floor switcher to a vertical left-side nav bar and removed the bottom dock scrollbar.
  - Upgraded Enter chat into a translucent classic FPS chat console with history, added inline HUD shortcut keycaps, and mapped / to Quick Actions.
  - Optimized 2.5D rendering and HUD compositing with O(1) caches, viewport & hidden-1F culling, lighter glass blur, DPR cap, and pet early-out.
- **Supabase SQL touched:** None

### Fix golf swing lockout, focus relaunch bug, arc beads, and HUD overlap
2026-12-29 15:04 · `aryan-dev` · **Aryan**

- **Summary:**
  - Fixed holding left-click to swing not working without pointer lock, froze aim during backswing so releasing never jerks shots off-line, and added smooth right-click drag-to-look.
  - Isolated Golf keyboard input in capture phase (`Enter`/`NumpadEnter`/`Space`), blurred leftover button focus on mount and HUD clicks, cleared stuck input on window blur, and guarded duplicate `golf_start` events and solo rematch flashing.
  - Replaced oversized foreground trajectory spheres and the tall green beam with crisp distance-scaled beads strictly along the airborne arc, a separate dashed ground-roll line, a subtle bullseye target with a floating yardage/surface label, and a matching idle power preview tick.
  - Fixed the bottom-center action pill overlapping the `SWING POWER` card, tightened the bottom-right controls legend so it doesn't clip, and shifted the 1st-person hands/club right with longer sleeves so they sit cleanly off the HUD.
  - Fixed shared particle geometry disposal on divot bursts, tracked the hole intermission timeout for clean unmount, and allowed the >95% overpower speed bonus to apply in shot physics.
- **Supabase SQL touched:** None

### Interactive gym equipment, rep bars, Breath Pacer, and Arcade modal
2026-12-29 15:08 · `aryan-dev` · **Aryan**

- **Summary:**
  - Made all 6 gym props (`treadmill`, `bench_press`, `dumbbell_rack`, `pullup_rig`, `punching_bag`, `yoga_mat`) fully interactive with custom SFX (`gymThud`, `gymBell`), emotes, pet cheering, spark particles, and daily workout tracking.
  - Added a client-only floating workout rep progress bar above your character (`CARDIO`, `BENCH`, `CURLS`, `PULL-UPS`, `COMBO`, `BREATH`) showing your live daily rep count.
  - Connected `yoga_mat` to the guided 60s Breath Pacer and `arcade_cabinet` to the Pixel Snake Arcade modal.
- **Supabase SQL touched:** None

### Go-kart drift & mini-turbo, multi-karts, and Teedle-style golf aiming
2026-12-29 14:58 · `aryan-dev` · **Aryan**

- **Summary:**
  - Added arcade go-kart drifting (`Space` + `A`/`D` at speed) with rear tail-out slip angle, rear-wheel sparks (white → blue Tier 1 → gold Tier 2), and release mini-turbo boosts with sound and banner feedback.
  - Increased multiplayer go-kart spawning to 4–8 color-coded karts per hole, and pressing `H` spawns a brand-new kart if all existing karts are in use.
  - Upgraded Golf aiming to be unmistakable: 16 glowing animated 3D trajectory beads along the shot arc, double pulsing landing bullseye ring with vertical light beam color-coded by surface, and `[`/`]` fine-tune aim nudging.
  - Added Teedle-inspired shot risk/reward: shots past 95% power enter a red overpower scatter zone (+5% distance, slight scatter) while ≤95% stays dead-accurate, with live `carry · total yd` and landing surface badge on the power bar.
- **Supabase SQL touched:** None

### Separate-screen floors, companion pets restored, and Golf 3P buggy fixes
2026-12-29 14:48 · `aryan-dev` · **Aryan**

- **Summary:**
  - Replaced the stacked double-layer floor with separate full-screen floors (`FloorSwitcher`, `ElevatorModal`, working `elevator`, `stairs_up`, `stairs_down`, and interactive gym props) while filtering teammates per floor.
  - Restored the companion pet system across `AvatarEditorModal` (species picker, name input, color tints), `OfficeCanvas` (following + emote cheering), and both 2D and 2.5D office rendering.
  - Fixed Golf buggy camera to default to smooth 3rd-person chase view, hid the blocking 3D steering wheel in 1st-person view, and replaced the overlapping 2D wheel/power bar with a clean Cart HUD pill.
  - Improved Golf swing mechanics with a smooth triangle power ramp, an ideal pin-distance marker tick on the power bar, relative wind labels (`HEAD` / `TAIL` / `CROSS`), and auto-facing the ball on cart exit.
- **Supabase SQL touched:** None

### Doctor Doom hero skin & Doom Bolt weapon (v1.30.0)
2026-12-28 15:15 · `main` · **Harley** · `[SQL]`

- **Summary:**
  - Added Doctor Doom (`dr_doom`) as a procedural HD-2D avatar skin with emerald cloak/hood, steel iron mask, gold clasps, steel gauntlets, and emerald sleeves in 1P/3P Duel and Golf.
  - Added Doom Bolt (`doom_bolt`) emerald arcane projectile weapon with 2D/2.5D/3D visuals, 1P gauntlet blast animation, and procedural audio SFX.
  - Updated Supabase `set_user_skin` RPC via migration so owners can assign Doctor Doom live.
  - Updated patch notes to v1.30.0.
- **Supabase SQL touched:** `supabase/schema.sql`, `supabase/migrations/20261228151500_dr_doom_skin.sql`

### Golf 3D swing sync, free-walk alignment, and drivable 2-seater carts (v1.29.0)
2026-12-28 11:19 · `main` · **Harley**

- **Summary:**
  - Added 3D multiplayer golf club models, live synced backswing animation and nameplate power bar, plus downswing swoosh, follow-through, and divot/swing SFX.
  - Replaced locked address stance with always-on free walking so players walk up to their ball, align manually inside the strike ring, and swing freely (with optional R warp and distant ball beacon).
  - Added procedural 2-seater drivable golf carts with driver and shotgun passenger seats, synced horn, call-cart button, water/tree collisions, and 1st/3rd-person cart cameras.
  - Updated patch notes to v1.29.0.
- **Supabase SQL touched:** None

### Add companion pet color tints, floor invite links, and chat message copy
2026-12-28 09:46 · `aryan-dev` · **Aryan**

- **Summary:**
  - Added custom **Companion Pet Color Tints** (`Amber`, `Coral`, `Sky`, `Mint`, `Violet`, `Rose`, plus `Default` reset) inside `AvatarEditorModal`, baked with outline/eye preservation into LRU-cached 20×20 pixel sprites (`companionPetSprites.ts`) and rendered identically in 2D and 2.5D while omitting unset tints on the wire (`CompactPresenceWire` stays strictly 8 top-level keys).
  - Added **Quick-Copy Floor Invite Links** (`?floor=<id>`): booting with `?floor=floor-4` lands directly on that floor, switching floors quietly updates the URL via `history.replaceState` (without polluting Back history), and `FloorSwitcher` adds a compact icon-only copy-link button with checkmark confirmation and toast feedback.
  - Added a subtle hover/focus-reveal **Copy** icon button on every chat message inside `RightSidebar` for all users, with clipboard fallback handling and a 1.5s emerald checkmark confirmation.
  - Fixed a startup race where manually switching floors before the initial snapshot resolved could snap back to the initial `?floor=` query param.
- **Supabase SQL touched:** None

### Dynamic backend split, rooftop wind/crickets, 2P Ping-Pong, and workout rep bars
2026-12-28 05:02 · `aryan-dev` · **Aryan**

- **Summary:**
  - Switched `createBackend.ts` to async dynamic `import()` and decoupled shared helpers into `data-office` in `vite.config.ts`, so Local Demo users skip downloading `~272 kB` of Supabase code (`vendor-supabase` + `backend-supabase`) and `backend-supabase` has zero coupling to `backend-demo`.
  - Removed the unused `AdminLayoutPanel.tsx` JSX component after extracting all live catalog types, lists, and thumbnail helpers into `src/data/editorCatalog.ts`.
  - Added a 5th procedural ambient channel — **Rooftop Wind & Crickets** — reusing the cached pink noise buffer and transient sine chirps (plus **Rooftop Night** and **Stormy Deck** presets for a balanced `3×2` grid), and added **2P Local Pass-and-Play** (`EASY / NORMAL / PRO / 2P`, `W/S` vs `↑/↓`, split-table touch drag, `LOCAL 2P` badge leaving solo `BEST` intact) to **Ping-Pong**.
  - Added client-only floating **workout rep progress bars** above avatars on all 6 4F gym props (lifted cleanly above active emote glyphs and speech bubbles), plus polish/bug fixes across `DuelArena` (`aria-pressed` stays active on class when selecting a skin), `AvatarEditorModal` (prevent closing mid-save), `OfficeMinimap` & `RightSidebar` (`defaultFloorId` parity, hover tooltip reset, smart chat auto-scroll guarded against older message deletions, `/` timer cleanup), and `renderer.ts` (`customStatus` included in `placedTags`).
- **Supabase SQL touched:** None

### Add personal badges shelf, auto-lighting mode, and Arena/Studio polish
2026-12-28 00:17 · `aryan-dev` · **Aryan**

- **Summary:**
  - Added a local-only **Personal Badges Shelf** (`src/data/achievements.ts`) inside the `FOCUS → RITUALS` tab displaying a compact `4×2` trophy grid (`Focus`, `3d Streak`, `Hydrated`, `Gym Rat`, `Snake 5+`, `Darts 60+`, `Paddle`, `All-Rounder`) computed strictly from existing `localStorage` milestones with hover unlock hints.
  - Added **Auto-Lighting by Local Time** (`vo:lighting:v1`): cycling lighting in `MORE ▾` now includes `Auto · Day/Evening/Night`, automatically switching between Day (`07:00–17:59`), Evening (`18:00–20:59`), and Night (`21:00–06:59`) on a 60s timer only while `'auto'` is selected.
  - Polished **Duel Arena** and **Map Editor Studio**: added dark-glass chrome, narrow-viewport padding, capture-safe `Escape` guards, `aria-pressed` & `focus-visible` states, dynamic DPR resync inside the editor render loop, safe `onPointerCancel` drag restore, scrollable narrow-laptop header controls, and a `fixed` Layers popover that auto-closes cleanly on toolbar scroll or window resize.
  - Moved the first-time onboarding micro-tip cleanly below the `?` button (`top-14 left-3`) to stay clear of top-center banners and auto-dismisses on `E`, `1–7` emotes, or opening `?`.
- **Supabase SQL touched:** None

### Slim bundle chunks, add desk sticky bubbles, sky life, and fix emote/floor bugs
2026-12-28 00:07 · `aryan-dev` · **Aryan**

- **Summary:**
  - Slimmed the initial entry bundle from `470.95 kB` down to **`263.45 kB`** (`77.86 kB` gzip) and shared `engine-combat` (shrinking `DuelArena` to `43.67 kB`) with clean acyclic `manualChunks` in `vite.config.ts`.
  - Brought the office world to life in both 2D and 2.5D: added hoverable desk sticky note bubbles with pushpin and auto-contrast text (plus 2.5D desktop sticky squares), rooftop gliding birds/butterflies by day and shooting stars by night, missing 2.5D coffee machine glows and blinking station LEDs, pulsing arcade glows, held drink steam/fizz/shimmer effects, and beverage station interaction splash bursts.
  - Added a dismissible first-time onboarding micro-tip beside `?`, unified `ArcadeGameModal`, `PingPongModal`, and `DartboardModal` onto dark-glass chrome with capture-safe `Escape`, drag-safe backdrop close, `max-h` scrolling, and `aria-pressed` states, and added `aria-label`/`focus-visible` states on `MapControls` and `max-h` scrolling on `FocusPomodoroModal`.
  - Fixed real gameplay & parity bugs: direct `1–7` / numpad emotes with `e.repeat` guard and `recordSocialPing()`, active floor deletion arrival teleport, midnight rollover sync for Pomodoro & Daily Rituals, Supabase loading the newest 500 whiteboard strokes instead of the oldest 500, Breath Pacer `1:00` formatting and `Space` button guard, `AvatarEditorModal` save error alert, `WhiteboardModal` unmount stroke end / zero-rect / sticky clamping, `DeskEditorModal` unsaved edit reset, `localDemoBackend` `unclaimDesk` RBAC & chat history cap parity (`80`), and reachability-aware `findNearestWalkableWorldSpot`.
- **Supabase SQL touched:** None

### Add elevator room directory, daily rituals & gym stats, and live desk preview
2026-12-27 19:13 · `aryan-dev` · **Aryan**

- **Summary:**
  - Upgraded **ElevatorModal** with dark-glass styling, a scrollable floor list, capture-safe `Escape`/backdrop closing, and clickable color-coded room/zone chips under every floor so teammates can walk to same-floor rooms (deferred past modal close so movement always fires) or jump straight to another floor's zone (`ROOFTOP GYM`, `PANTRY & CAFE`, etc.).
  - Added **Daily Cozy Rituals & 4F Gym Stats** (`vo:daily_rituals:v1`, local-only, auto-resets daily with consecutive-day streak) inside a compact `TIMER | RITUALS` tab switch on the Focus Pomodoro popover, tracking Focus Sprints, Gym/Yoga workouts (`#N workout today` toasts), Hydration (`coffee`/`water`/`soda`), and Emote/Chat pings alongside a 2×3 4F gym equipment counter.
  - Added a live pixelated **Mini-Desk Preview** (`224×152`) inside `DeskEditorModal` reusing existing procedural desk sprites, chair tinting, rug colors, and monitor/lamp glows with safety guards for legacy partial configs.
  - Polished keyboard & layout edges: added single-layer `Escape` handling across `BottomToolbar` and Pomodoro/Ambient popovers, skipped the `/` teammate-search shortcut inside editable fields and open modals, and added `overflow-x-auto` + `shrink-0` guards on `FloorSwitcher` for 5+ custom floors.
- **Supabase SQL touched:** None

### Dark-glass modal parity, rain/fireflies, interactive props, and engine fixes
2026-12-27 19:02 · `aryan-dev` · **Aryan**

- **Summary:**
  - Extended the minimalist dark-glass theme, accessibility labels, and focus states across all remaining modals (`AuthScreen`, `AvatarEditorModal`, `DeskEditorModal`, `RoleManagerModal`, `WhiteboardModal`, `JukeboxModal`, `ChangelogModal`, `FocusPomodoroModal`, and `AmbientMixerPopover`), widened `RoleManagerModal` so hero skins wrap cleanly below names/badges, added capture-safe `Escape`/backdrop closing (including slider-drag guards and `RgbColorWheel` capture-phase `Escape`), and fixed toast/popover stacking so toasts clear `OfficeMinimap`, `FocusPomodoroModal`, and `AmbientMixerPopover`.
  - Added procedural atmosphere and interactive prop juice: Ambient-synced diagonal rain streaks with rooftop splashes, pulsing night rooftop fireflies, a 5-bar animated Jukebox equalizer in both 2D and 2.5D, damped pendulum swings and sparks on the 4F punching bag, subtle pet head-turns while sitting, a cheerful pet hop on desk sit, and confetti + pet cheer when a Pomodoro focus sprint completes.
  - Fixed global mute sync across `JukeboxModal`, `DartboardModal`, and `PingPongModal` (with a `GLOBAL MUTE ACTIVE · UNMUTE` banner inside Jukebox) and auto-closed open toolbar/Pomodoro/Ambient popovers whenever the office pauses behind duels or Map Editor.
  - Fixed confirmed engine & audio bugs: double-rotated `up` sofas in 2.5D, overlapping jukebox chord oscillators on track switch/stop, local players getting stuck on tight A* corners, opaque 2D auto-wall backdrops erasing floor tiles, adjacent-tile false chair matches, `mergeSideBySideLayout` bounds/dangling `pairedDeskId`, ambient audio fade-out pops, shared `AudioContext` for Pomodoro bells, plus `drawSpriteStack`, `findPath`, and `playNoiseBurst` performance optimizations.
- **Supabase SQL touched:** None

### Minimalist dark-glass UI overhaul and deep codebase bug sweep
2026-12-27 15:48 · `aryan-dev` · **Aryan**

- **Summary:**
  - Redesigned the HUD with a cohesive minimalist dark-glass theme: grouped `BottomToolbar` into 5 left + 5 right controls with a `MORE ▾` menu (`Audio`, `World`, `Admin / Demo`), replaced the wrapping top control hint with a collapsible `?` shortcut chip, consolidated top-center banners into one non-overlapping stack, and moved the `Following` pill clear of banners.
  - Cleaned up `RightSidebar` so `"VIRTUAL OFFICE"` stays on one line with an icon-only Patch Notes button and added the missing `DND` filter pill (`Work`/`Idle`/`Meet`/`Break`/`DND`); added responsive `FloorSwitcher` width caps (`hidden xl:flex` subtitle + safe truncation) so it never collides with `OfficeMinimap` at `1024px–1280px`.
  - Fixed high-priority runtime bugs across `App.tsx`, `OfficeCanvas.tsx`, `DuelArena.tsx`, and `MapEditorStudio.tsx`: guarded `restoreSession` so Local Demo reload persistence works and errors never freeze boot, prevented duel invite/response hijack and incomplete sign-out teardown, added `e.repeat` and hitstop bot guards, moved live duel KO authority to the defender, blocked edits during Map Editor save, restored `Escape` mid-drag state, gated 2.5D preview shortcuts, and prevented editor rotations from overwriting main office camera prefs.
  - Hardened backend parity and stability: removed duplicate timer cleanup in `supabaseBackend.connect()`, added backup/restore rollback safety to `claimDesk()`, cleared `lastKnownPeers` on connect/disconnect, added `.catch()` guards on transport calls, synced `localDemoBackend` floor limits and peer updates, and switched `WhiteboardModal` fallback IDs to valid RFC4122 v4 UUIDs.
- **Supabase SQL touched:** None

### Upgrade arcade mini-games and add procedural atmosphere & art juice
2026-12-27 15:18 · `aryan-dev` · **Aryan**

- **Summary:**
  - Upgraded **Ping-Pong** (`EASY` / `NORMAL` / `PRO` tiers, swept paddle collision, pause/resume/restart, and fixed the inverted `WINS:` label) and **Dartboard** (concentric ring compass ticks, `BEST` scores, `Space` repeat guard, and polished round summary card).
  - Added the new **Arcade & Mindfulness Modal** (`ArcadeGameModal`) with **Pixel Snake** (`arcadeBlip`/`arcadeOver` SFX, thumb-friendly D-pad, local best score) and a **60s Breath Pacer** on 4F yoga mats (`Space` toggle, synced mute indicator, right-aligned `COMBAT ARENA` button).
  - Added procedural atmospheric polish across 2D and 2.5D: diagonal window sunbeams with drifting dust motes (Day/Evening), rising coffee machine steam, animated treadmill belts and LEDs, glowing 4F rooftop railing string lights (Evening/Night), and wall-aware meeting room occupancy badges (`IN USE` for 1 seated, pulsing `LIVE · N` for 2+).
  - Widened `FloorSwitcher` so `"Rooftop Gym & Chill"` fits cleanly without truncation and added backdrop click-to-close plus `Escape` propagation guards across all mini-game modals.
- **Supabase SQL touched:** None

### Redesign 4-floor HQ with Rooftop Gym, skyline, and chunk splitting
2026-12-27 14:53 · `aryan-dev` · **Aryan**

- **Summary:**
  - Redesigned the default HQ into four connected floors (`2,128` total tiles, zero SQL migrations): **1F Pantry & Work Hub** (pantry/cafe, lounge, 2 glass-walled meeting rooms, and **12 working tables on the right side**), **2F Open Work Floor** (**16 working tables** in 4 team pods + hydration corner), **3F Studio & Meetings** (**12 working tables** + 2 glass-walled meeting rooms), and **4F Rooftop Gym & Chill** (rubber gym zone, turf yoga lawn, patio umbrellas, ping-pong, dartboard, and 2 arcade cabinets).
  - Added the procedural `floor_gym` rubber mat tile and 6 new interactive gym items (`treadmill`, `bench_press`, `dumbbell_rack`, `yoga_mat` in teal & lavender, `punching_bag`, `pullup_rig`) in both 2D and 2.5D voxels with new `gymThud` and `gymBell` Web Audio SFX, workout emotes, toasts, and Map Editor catalog entries.
  - Added a procedural two-layer city skyline silhouette with lit evening/night windows and tower beacons behind the rooftop, pulsing directional stair chevrons, destination-aware `[E]` stair prompts (`Go Up → 2F Open Work Floor`), and split `▲ UP` / `▼ DN` minimap stair markers.
  - Fixed post-sprint audit findings: added `floor_gym` & gym props to `OfficeMinimap`, added `yoga_mat` to rug-layer hit-testing and `floorSurfaceCache` signatures, aligned `pullup_rig` 2D/2.5D rotation, and split `engine-voxels` & `engine-avatars` chunks so `index.js` dropped back to `434.18 kB`.
- **Supabase SQL touched:** None

### Add Pomodoro timer, ambient soundscapes, minimap, follow mode, and proximity
2026-12-27 13:38 · `aryan-dev` · **Aryan**

- **Summary:**
  - Added a drift-free **Focus Pomodoro Timer** (`FOCUS` button) with `25/5`, `50/10`, and `15/3` presets, live countdown in the toolbar pill and browser tab title, optional auto-status (`Working`/`DND` ↔ `Break`), a daily completed-session streak saved locally, and gentle Web Audio chime bells with zero backend writes.
  - Added an opt-in procedural **Ambient Soundscape Mixer** (`AMBIENT` button) with independent sliders for Rain on Window, Cozy Café Hum, Fireplace Crackle, and Soft Keyboard, 4 presets (`Rainy Focus`, `Cozy Lounge`, `Deep Sprint`, `Off`), saved levels, and a Play in Background toggle.
  - Added a collapsible **Interactive Minimap** (`MAP` / `M` key) scaled to any custom floor size with zone/peer hover tooltips, portal markers, and click-to-walk, plus **Follow Teammate** (including automatic cross-floor following and a floating stop pill) and subtle **Proximity Halos** / `NEAR` badges within 4.5 tiles.
  - Fixed issues from the post-sprint audit and QA: synced mute state to ambient audio on page reload, canceled Follow on manual floor switch/respawn/walk, prevented Follow from auto-sitting on chairs, positioned popovers cleanly above `FloorSwitcher` inside `1280×712`, eliminated the 2px minimap clip, and kept `index.js` under 500 kB (`483.58 kB`).
- **Supabase SQL touched:** None

### Add companion pet system with 6 pixel species, following, and arena cheer
2026-12-27 13:13 · `aryan-dev` · **Aryan**

- **Summary:**
  - Added six procedural 20×20 pixel-art companion pets (Volt Mouse, Ember Lizard, Aqua Turtle, Sprout Frog, Fluff Fox, and Ghost Imp) with 8 poses (`idle`, `walk1–4`, `sleep`, `hop`, `cheer`), custom nicknames, and unique Web Audio chirps stored in `avatar.pet` with zero SQL migrations.
  - Built client-only companion pet following (`0` extra Supabase traffic): pets trace your actual path using breadcrumbs, slide around walls and furniture, sit beside you at desks, nap with floating `Zzz` when idle, groove to `dance`/`party` emotes, teleport cleanly across floors, and react with hearts, notes, and a 3-pet streak when clicked.
  - Added cheering pet sideline pads in Duel Arena (with a live `PET: ... ↻` switcher inside Solo Practice Mode), a new Companion Pet picker and animated dual preview in Avatar Studio, and omitted unequipped pets on the wire to stay within Supabase's 8/10 top-level Presence keys.
  - Polished issues from the post-sprint audit and QA: kept Avatar Studio's left preview sticky when scrolling, stopped `SpongeBob` from truncating, fixed sideline pet label clipping, ensured pet clicks never steal duel or chair clicks, aligned 2.5D heart bursts and 2D hover pills, and eliminated the 4px preview overlap.
- **Supabase SQL touched:** None

### Upgrade Map Editor Studio with multi-floor manager, prefabs, and layers
2026-12-27 12:47 · `aryan-dev` · **Aryan**

- **Summary:**
  - Added a unified multi-floor Manager Bar inside Map Editor Studio (`+ Floor`, `Rename`, `Duplicate`, reorder `◀`/`▶`, `Delete`) with full undo/redo and live Supabase free-tier budget tracking (`5` floors / `12,000` total tiles max).
  - Added pro authoring tools: **Eyedropper (`I`)**, **Flood Fill (`F`)**, a **Prefabs** tab with 5 multi-tile room stamps (Desk Cluster 4x, Meeting Pod, Kitchenette, Lounge Corner, Arcade Bay) that auto-pair desk chairs, cross-floor **Copy/Paste (`Ctrl+C`/`Ctrl+V`)**, catalog search, and validated JSON Export/Import.
  - Added **Layer Visibility** toggles (`Floor`, `Walls`, `Rugs`, `Furniture`, `Zones`, `Collision Overlay`, and `Chair Links`) across 2D and 2.5D views, batched the 2D grid lines, lifted `[E]` prompts clear of nametags, and nudged 3F zone labels onto open floor.
  - Hardened editor safety after audit: enforced the 12k tile limit across `EMPTY`/`OLD+NEW`/Supabase `saveLayout`, preserved rooftop/arcade borders on resize, hardened JSON import ID/dimension validation, kept single-floor v1 imports as 1 floor, synced undo/redo refs synchronously, and guarded hidden layers from accidental clicks.
- **Supabase SQL touched:** None

### Add multi-floor office (1F HQ, 2F Sky Terrace, 3F Arcade & Dojo)
2026-12-27 08:42 · `aryan-dev` · **Aryan**

- **Summary:**
  - Expanded the office into three connected floors stored in existing layout JSON with zero SQL migrations: 1F Main HQ, 2F Sky Terrace (cedar deck, rooftop turf, glass balcony railings over a dynamic sky backdrop, patio umbrellas, flower planters, and Sky Desks), and 3F Arcade & Dojo (neon arcade floor/walls, four playable arcade cabinets that launch Solo Practice Arena, dojo lounge, and R&D desks).
  - Added working Elevators, Stairs Up/Down, an Elevator call modal, a warm two-tone elevator chime SFX, a floating bottom-left floor switcher (`[` / `]` shortcuts) with live teammate counts and desk markers, and cross-floor `MY DESK` and teammate visit jumps.
  - Kept Supabase Free Tier compatibility by nesting active floor IDs inside `p.fl` (maintaining 8/10 top-level Presence keys), maintaining full Local Demo parity, filtering rendering and movement per active floor, and automatically adding safe Elevator and Stairs Up connectors when loading older single-floor saved maps.
  - Updated Map Editor Studio to edit and save one floor at a time with a floor badge, added all 8 new tiles and 6 new furniture objects to the catalog, and fixed catalog label wrapping (including `Atrium Tree Bench`) and the floor transition banner offset.
- **Supabase SQL touched:** None

### Add character classes, animated weapons, Practice Arena, and UI fixes
2026-12-27 03:36 · `aryan-dev` · **Aryan**

- **Summary:**
  - Added six selectable character classes (Office Pro, Pixel Knight, Cyber Ninja, Arcane Mage, Forest Ranger, and Mecha Unit) with unique weapons, plus six new outfits, four hair styles, and six accessories saved inside avatar profiles.
  - Built 16 crisp pixel-art held weapon sprites and five-phase fighting animations (windup, active swing or recoil, projectile trails, ground decals, and recovery) along with new Web Audio sound effects and a tactical Dash (`Space` or `Shift`).
  - Added a zero-network Solo Practice Arena button (`ARENA`) in the bottom toolbar with a Sparring Bot and live loadout switcher so you can test every class and hero skin weapon instantly without sending Supabase traffic.
  - Polished UI layout issues found in QA: pinned the Save/Cancel footer in Avatar Studio, kept Sign-In inputs inside their card border, prevented Map Editor toolbars from overflowing at 1280px, offset 2.5D desk nameplates off chairs, and added an inline pixel-art favicon.
- **Supabase SQL touched:** None

### Fix duel teleporting, desk chair spawning, and bundle splitting
2026-12-27 00:13 · `aryan-dev` · **Aryan**

- **Summary:**
  - Fixed fighters teleporting during duels by separating office and duel movement streams, adding smooth prediction, and removing hard position snaps on attacks.
  - Made desks automatically spawn and stay paired with working chairs in all four directions when placed, rotated, moved, or claimed in the office and Map Editor.
  - Added unique Bubble Wand and Star Smash weapons for SpongeBob and Patrick, plus cleaner aim rings, cooldown arcs, hit flashes, and sound fixes.
  - Fixed major office and sync bugs including Map Editor Save doubling the map, background input leaking into modals or duels, whiteboard throttling, and role/skin toast spam.
  - Split React, Supabase, and modal code into lazy-loaded chunks to shrink the initial download from 877 kB to 313 kB for faster Vercel free-tier loading.
- **Supabase SQL touched:** None

### Respawn button, 3x3 smooth Atrium Tree Bench, and tracked DEVLOG.md (v1.20.0)
2026-12-24 15:48 · `main` · **Harley**

- **Summary:**
  - Added a RESPAWN button in the bottom toolbar that safely teleports you back to the office spawn point (or nearest open tile), recenters the camera, and syncs to teammates.
  - Resized the Atrium Tree Bench to a 3x3 footprint and smoothed out its concrete, walnut wood, foliage, and black mesh funnel textures in both 2D and 2.5D.
  - Untracked DEVLOG.md from .gitignore and updated AGENTS.md so all coding agents log pushes under Pending while keeping src/data/changelog.ts strictly owner-only.
  - Updated patch notes to v1.20.0.
- **Supabase SQL touched:** None

## Merged on `main` (54 commits)

### feat: add Atrium Tree Bench centerpiece and matte black chairs (v1.19.0)
2026-12-24 · [`a28f66b`](https://github.com/harleynghx/2.5D-Virtual-Office/commit/a28f66b40e029b7ffacfffa2936be85ce8f33aea) · **HARLEY NG HARL XHYUEN** · `v1.19.0` · `[PATCH NOTES]`

- **Summary:**
  - Added a new large 4x4 Atrium Tree Bench furniture object in both 2D and 2.5D with a circular marbled wood bench, 6 round stools, concrete planter, tropical plants, tree, and see-through black mesh funnel.
  - Switched the default office chair color to matte black across 2D, 2.5D, Map Editor previews, and Desk Editor swatches.
  - Updated patch notes to v1.19.0.
- **Scope:** 10 files (`+765 / -13`) · `App.tsx`, `components`, `data`, `engine`, `types`

### devlog
2026-12-24 · [`c26c450`](https://github.com/harleynghx/2.5D-Virtual-Office/commit/c26c450737f3fd6cb92a2056842525ed005cf85c) · **HARLEY NG HARL XHYUEN**

- **Scope:** 1 file (`+18 / -9`) · `scripts`

### docs: enforce strict owner-only changelog rule in AGENTS.md
2026-12-24 · [`19e5d5a`](https://github.com/harleynghx/2.5D-Virtual-Office/commit/19e5d5a79bfbb22b617f4dd24456d5d06220fb83) · **HARLEY NG HARL XHYUEN**

- **Summary:**
  - Marked src/data/changelog.ts as a strict owner-only file so collaborator agents never edit it or bump CURRENT_VERSION.
  - Added this restriction to the Never checklist under Boundaries.
- **Scope:** 1 file (`+3 / -3`) · `root`

### chore: add make devlog generator and make patch notes owner-only
2026-12-24 · [`7ebe9a0`](https://github.com/harleynghx/2.5D-Virtual-Office/commit/7ebe9a0d6842a0a41e26cfa4319196d3d05a9931) · **HARLEY NG HARL XHYUEN** · `[DEPS]`

- **Summary:**
  - Added make devlog (npm run devlog) to generate a local DEVLOG.md with commit hashes, authors, pending vs merged sections, and SQL/deps/Vercel alerts.
  - Added DEVLOG.md to .gitignore so generated logs never cause merge conflicts.
  - Updated AGENTS.md so collaborators leave src/data/changelog.ts untouched and the repo owner updates patch notes once before merging to main.
- **Scope:** 5 files (`+320 / -14`) · `root`, `scripts`

### chore: clean up gitignore, untrack tsbuildinfo, and remove backup branc…
2026-12-24 · [`673849e`](https://github.com/harleynghx/2.5D-Virtual-Office/commit/673849e8186bf4bb4f5c218a31b19fb184540e22) · **HARLEY NG HARL XHYUEN**

- **Summary:**
  - Added .vercel and tsconfig.tsbuildinfo to .gitignore and stopped tracking tsconfig.tsbuildinfo so builds stop leaving dirty files.
  - Removed the accidental vercel dependency from local package.json and package-lock.json.
  - Removed the redundant backup branch workflow from Makefile and AGENTS.md (use git revert or Vercel Instant Rollback instead).
- **Scope:** 4 files (`+10 / -14`) · `root`

### pikachu, spongebob
2026-12-24 · [`246e9ff`](https://github.com/harleynghx/2.5D-Virtual-Office/commit/246e9ff5452f54b2421a81d2c1f88fcca74b80c7) · **adrian.ong** · `v1.18.2` · `[SQL]` `[PATCH NOTES]`

- **Supabase SQL touched:** `supabase/migrations/20261224160000_owner_managed_cartoon_skins.sql`, `supabase/schema.sql`
- **Scope:** 13 files (`+651 / -3`) · `components`, `data`, `engine`, `supabase`, `types`

### docs: require plain-English bullet-point push summaries in AGENTS.md
2026-12-24 · [`4fe511c`](https://github.com/harleynghx/2.5D-Virtual-Office/commit/4fe511c557ff1d55a05590913d045e60f182f8f2) · **HARLEY NG HARL XHYUEN**

- **Summary:**
  - Added a Push & Commit Summary Rule asking every agent to list what changed in 2-5 simple bullet points.
  - Included a short example format so summaries stay easy to scan (not too long, not too short).
  - Added this requirement to the Always checklist under Boundaries.
- **Scope:** 1 file (`+10 / -1`) · `root`

### docs: add AGENTS.md and CLAUDE.md contributor agent guide
2026-12-23 · [`cdda307`](https://github.com/harleynghx/2.5D-Virtual-Office/commit/cdda307d8787905344d5b27ad638839ab592e6b7) · **HARLEY NG HARL XHYUEN**

- **Scope:** 2 files (`+71 / -0`) · `root`

### Move combat to dedicated duel arena with health packs; keep office peac…
2026-12-23 · [`4e3703c`](https://github.com/harleynghx/2.5D-Virtual-Office/commit/4e3703cdd2e3677e88937a1929cc5cc6edbb022e) · **MUHAMMAD ARYAN AARES BIN MUHAMMAD FAREZ WONG**

- **Scope:** 9 files (`+1824 / -804`) · `App.tsx`, `backend`, `components`, `engine`, `types`

### Add multiplayer combat system with HP bars, skin weapons, regen, and re…
2026-12-23 · [`027fb87`](https://github.com/harleynghx/2.5D-Virtual-Office/commit/027fb87bf63ca5a59e3030e081dfa77312c145aa) · **MUHAMMAD ARYAN AARES BIN MUHAMMAD FAREZ WONG**

- **Scope:** 11 files (`+1791 / -45`) · `App.tsx`, `audio`, `backend`, `components`, `engine`, `types`

### chore: expand Makefile with dev-host, check, branch workflow, and deplo…
2026-12-23 · [`057f583`](https://github.com/harleynghx/2.5D-Virtual-Office/commit/057f5830426f2e8416d3588b3b2b3ffbd5f309ea) · **HARLEY NG HARL XHYUEN**

- **Scope:** 1 file (`+41 / -2`) · `root`

### inital commit
2026-12-23 · [`0ad607b`](https://github.com/harleynghx/2.5D-Virtual-Office/commit/0ad607b3fcfccccee4cad3a6a93fcb865bc67b3d) · **MUHAMMAD ARYAN AARES BIN MUHAMMAD FAREZ WONG**

- **Scope:** 1 file (`+0 / -0`) · `root`

### v1.16.2: wait for live map snapshot before rendering canvas to eliminat…
2026-12-22 · [`9b8a0f5`](https://github.com/harleynghx/2.5D-Virtual-Office/commit/9b8a0f586b261924cb010e4f6beb20ab32c4f018) · **HARLEY NG HARL XHYUEN** · `v1.16.2` · `[PATCH NOTES]`

- **Scope:** 3 files (`+78 / -22`) · `App.tsx`, `components`, `data`

### v1.16.1: fix realtime presence rate-limit disconnects, auto-reconnect,…
2026-12-22 · [`6c8e60b`](https://github.com/harleynghx/2.5D-Virtual-Office/commit/6c8e60b881338226d57221840c75c2aebc3b6033) · **HARLEY NG HARL XHYUEN** · `v1.16.1` · `[PATCH NOTES]`

- **Scope:** 8 files (`+673 / -108`) · `App.tsx`, `backend`, `components`, `data`, `engine`, `types`

### feat: add Star Wars skins and iconic hero weapons
2026-12-21 · [`9677460`](https://github.com/harleynghx/2.5D-Virtual-Office/commit/9677460801ca823cedfd21fe3a1eedf4e3ae5464) · **HARLEY NG HARL XHYUEN** · `v1.16.0` · `[SQL]` `[PATCH NOTES]`

- **Supabase SQL touched:** `supabase/schema.sql`
- **Scope:** 5 files (`+634 / -98`) · `components`, `data`, `engine`, `supabase`, `types`

### feat: render exact chibi preview sprites in 2.5D
2026-12-21 · [`9a5674f`](https://github.com/harleynghx/2.5D-Virtual-Office/commit/9a5674f3743cb13d8af74df2f399898801f9dfe0) · **HARLEY NG HARL XHYUEN** · `v1.15.3` · `[PATCH NOTES]`

- **Scope:** 2 files (`+106 / -29`) · `data`, `engine`

### feat: redesign superhero skins into cute kawaii chibi style
2026-12-21 · [`509ff82`](https://github.com/harleynghx/2.5D-Virtual-Office/commit/509ff8240fd9d4e0099195c93551974432556951) · **HARLEY NG HARL XHYUEN** · `v1.15.2` · `[PATCH NOTES]`

- **Scope:** 3 files (`+318 / -224`) · `data`, `engine`

### fix: unify monitor color and tighten multi-monitor bezels
2026-12-21 · [`15debcc`](https://github.com/harleynghx/2.5D-Virtual-Office/commit/15debcc90cebcd7792738066d4d398d978bd438e) · **HARLEY NG HARL XHYUEN** · `v1.15.1` · `[PATCH NOTES]`

- **Scope:** 3 files (`+101 / -103`) · `data`, `engine`

### feat: add 3-6 monitor battlestation desk setups
2026-12-21 · [`384a9d2`](https://github.com/harleynghx/2.5D-Virtual-Office/commit/384a9d26c8e1f910509dbbb10b2ed77c639f757c) · **HARLEY NG HARL XHYUEN** · `v1.15.0` · `[PATCH NOTES]`

- **Scope:** 6 files (`+214 / -12`) · `components`, `data`, `engine`, `types`

### feat: add 2x1 wooden storage cabinet
2026-12-21 · [`5ea6643`](https://github.com/harleynghx/2.5D-Virtual-Office/commit/5ea6643ab76f4fd96bc23ac7d93edec9ae0da40c) · **HARLEY NG HARL XHYUEN** · `v1.14.6` · `[PATCH NOTES]`

- **Scope:** 7 files (`+72 / -1`) · `components`, `data`, `engine`, `types`

### fix: make shelf look like an open shelf rack
2026-12-21 · [`0943f92`](https://github.com/harleynghx/2.5D-Virtual-Office/commit/0943f92b79aa3f6645491b1222029283ebea1af7) · **HARLEY NG HARL XHYUEN** · `v1.14.5` · `[PATCH NOTES]`

- **Scope:** 3 files (`+38 / -37`) · `data`, `engine`

### feat: add normal shelf furniture
2026-12-21 · [`b138e6e`](https://github.com/harleynghx/2.5D-Virtual-Office/commit/b138e6e5da990633d5b1f027acb3869138f638ad) · **HARLEY NG HARL XHYUEN** · `v1.14.4` · `[PATCH NOTES]`

- **Scope:** 7 files (`+65 / -1`) · `components`, `data`, `engine`, `types`

### feat: make chibi characters cuter and rounder
2026-12-21 · [`e42517c`](https://github.com/harleynghx/2.5D-Virtual-Office/commit/e42517c2a6f654349a82bc02b7dce256a1e33184) · **HARLEY NG HARL XHYUEN** · `v1.14.3` · `[PATCH NOTES]`

- **Scope:** 3 files (`+411 / -271`) · `data`, `engine`

### feat: add Google OAuth sign-in
2026-12-21 · [`b0089dd`](https://github.com/harleynghx/2.5D-Virtual-Office/commit/b0089dd3b9cc453ff47576c09cfc0ec3c94262ff) · **HARLEY NG HARL XHYUEN** · `v1.14.2` · `[PATCH NOTES]`

- **Scope:** 6 files (`+95 / -21`) · `App.tsx`, `backend`, `components`, `data`, `types`

### feat: visual pixel-art sprite preview cards for superhero skins
2026-12-21 · [`08ed1d6`](https://github.com/harleynghx/2.5D-Virtual-Office/commit/08ed1d65ed3dfcdb76292e970241dfe5c66709cd) · **HARLEY NG HARL XHYUEN** · `v1.14.1` · `[PATCH NOTES]`

- **Scope:** 4 files (`+120 / -25`) · `components`, `data`, `engine`

### feat: add Captain America, Spider-Man, Hulk, and Batman skins with owne…
2026-12-21 · [`f47183b`](https://github.com/harleynghx/2.5D-Virtual-Office/commit/f47183b93d0c340603f8cb8ee460a3dddaba6a88) · **HARLEY NG HARL XHYUEN** · `v1.14.0` · `[SQL]` `[PATCH NOTES]`

- **Supabase SQL touched:** `supabase/schema.sql`
- **Scope:** 11 files (`+1050 / -57`) · `App.tsx`, `backend`, `components`, `data`, `engine`, `supabase`, `types`

### feat: flush cross-type wall face bridges without unwanted plus stubs
2026-12-21 · [`62a2415`](https://github.com/harleynghx/2.5D-Virtual-Office/commit/62a24159aceba4279aeb31e8b3f20600d72752bc) · **HARLEY NG HARL XHYUEN** · `v1.13.2` · `[PATCH NOTES]`

- **Scope:** 4 files (`+179 / -3`) · `data`, `engine`

### feat: seamless continuous glass wall panes without middle posts
2026-12-21 · [`e9deaf3`](https://github.com/harleynghx/2.5D-Virtual-Office/commit/e9deaf3f7c11f773af9beea3f455e3f6dbe9b206) · **HARLEY NG HARL XHYUEN** · `v1.13.1` · `[PATCH NOTES]`

- **Scope:** 3 files (`+136 / -44`) · `data`, `engine`

### feat: auto-connecting wall/divider/glass junctions in 2D & 2.5D and own…
2026-12-21 · [`73f0dd1`](https://github.com/harleynghx/2.5D-Virtual-Office/commit/73f0dd1cbea5d4f318d9e987edcbe2df9f0502bb) · **HARLEY NG HARL XHYUEN** · `v1.13.0` · `[PATCH NOTES]`

- **Scope:** 7 files (`+291 / -17`) · `App.tsx`, `components`, `data`, `engine`

### feat: add rotatable glass wall tiles for 2D and 2.5D
2026-12-21 · [`a7deff6`](https://github.com/harleynghx/2.5D-Virtual-Office/commit/a7deff64070e05d424e688e407919fb76ca896fd) · **HARLEY NG HARL XHYUEN** · `v1.12.3` · `[PATCH NOTES]`

- **Scope:** 9 files (`+125 / -5`) · `components`, `data`, `engine`, `types`

### feat: rotatable walls, windows, and dividers in 2D and 2.5D
2026-12-21 · [`9d28aa1`](https://github.com/harleynghx/2.5D-Virtual-Office/commit/9d28aa1d896087ca56e6aae852534bb7e9b6fc80) · **HARLEY NG HARL XHYUEN** · `v1.12.2` · `[PATCH NOTES]`

- **Scope:** 9 files (`+212 / -8`) · `components`, `data`, `engine`, `types`

### feat: make desks clean and empty by default with full menu customization
2026-12-21 · [`5dcca72`](https://github.com/harleynghx/2.5D-Virtual-Office/commit/5dcca72803b617ce551887d211ea472351fd6d5b) · **HARLEY NG HARL XHYUEN** · `v1.12.1` · `[PATCH NOTES]`

- **Scope:** 7 files (`+73 / -66`) · `components`, `data`, `engine`, `types`

### feat: keep old office on left with spawn and attach new map side-by-side
2026-12-21 · [`c8c5505`](https://github.com/harleynghx/2.5D-Virtual-Office/commit/c8c5505b0212c7d09cc95978252905bbe00324e6) · **HARLEY NG HARL XHYUEN** · `v1.12.0` · `[PATCH NOTES]`

- **Scope:** 5 files (`+217 / -20`) · `components`, `data`, `engine`

### feat: explicit Free Move vs Snap to Tile controls, Alt override, and al…
2026-12-21 · [`7510426`](https://github.com/harleynghx/2.5D-Virtual-Office/commit/7510426d9ae2a0b8b9438d770b61692e555aecef) · **HARLEY NG HARL XHYUEN** · `v1.11.3` · `[PATCH NOTES]`

- **Scope:** 2 files (`+130 / -21`) · `components`, `data`

### feat: box multi-select for group move, delete, clone, and rotate
2026-12-21 · [`72d1650`](https://github.com/harleynghx/2.5D-Virtual-Office/commit/72d1650cc2b69353e69e402f7167fbab5487c596) · **HARLEY NG HARL XHYUEN** · `v1.11.2` · `[PATCH NOTES]`

- **Scope:** 4 files (`+451 / -153`) · `components`, `data`, `engine`

### feat: quick right-click delete, drag-erase brush, floating delete bar,…
2026-12-21 · [`d08acc0`](https://github.com/harleynghx/2.5D-Virtual-Office/commit/d08acc0beacde26f5df818827b611000dc3d00e8) · **HARLEY NG HARL XHYUEN** · `v1.11.1` · `[PATCH NOTES]`

- **Scope:** 3 files (`+263 / -25`) · `components`, `data`, `engine`

### feat: full-screen map editor studio with brush, rect fill, wall box, re…
2026-12-21 · [`3b6182c`](https://github.com/harleynghx/2.5D-Virtual-Office/commit/3b6182c8ea73fb4d14d917322b286db14dea066f) · **HARLEY NG HARL XHYUEN** · `v1.11.0` · `[PATCH NOTES]`

- **Scope:** 7 files (`+2131 / -325`) · `App.tsx`, `components`, `data`, `engine`

### feat: cute animated floating speech bubbles and rounded chat UI
2026-12-18 · [`34861fb`](https://github.com/harleynghx/2.5D-Virtual-Office/commit/34861fb5e8460e8d79fe49a0dfa583d87ed92131) · **HARLEY NG HARL XHYUEN** · `v1.10.0` · `[PATCH NOTES]`

- **Scope:** 3 files (`+195 / -37`) · `components`, `data`, `engine`

### chore: rename version history to patch notes
2026-12-18 · [`ba8f557`](https://github.com/harleynghx/2.5D-Virtual-Office/commit/ba8f55731c5e4e58201a9a6578d8eedfeec1c43a) · **HARLEY NG HARL XHYUEN** · `[PATCH NOTES]`

- **Scope:** 3 files (`+13 / -11`) · `components`, `data`

### feat: add top-right version history and changelog modal
2026-12-18 · [`0eeeadc`](https://github.com/harleynghx/2.5D-Virtual-Office/commit/0eeeadc9004ff670fb83f4ddf5ed6c55c1f54f65) · **HARLEY NG HARL XHYUEN** · `v1.9.0` · `[PATCH NOTES]`

- **Scope:** 5 files (`+372 / -15`) · `App.tsx`, `components`, `data`

### feat: drag-and-drop furniture editing, R rotate, and 1px snap
2026-12-18 · [`ef84a6c`](https://github.com/harleynghx/2.5D-Virtual-Office/commit/ef84a6c18677ce96efa4ae44bafe22d337302ee5) · **HARLEY NG HARL XHYUEN**

- **Scope:** 6 files (`+642 / -116`) · `App.tsx`, `components`, `engine`

### feat: show visual object thumbnails in admin office editor
2026-12-18 · [`60d6718`](https://github.com/harleynghx/2.5D-Virtual-Office/commit/60d671857eab9649d0002f4ab654e1566fbd9f92) · **HARLEY NG HARL XHYUEN**

- **Scope:** 1 file (`+231 / -59`) · `components`

### feat: add cancel button to admin office editor
2026-12-18 · [`71d6771`](https://github.com/harleynghx/2.5D-Virtual-Office/commit/71d6771556e4dbb51d462d8fe65bed71aa40b63d) · **HARLEY NG HARL XHYUEN**

- **Scope:** 2 files (`+67 / -21`) · `App.tsx`, `components`

### feat: chibi big-head small-body avatar proportions
2026-12-18 · [`e5e7751`](https://github.com/harleynghx/2.5D-Virtual-Office/commit/e5e7751c03b9d6828a67d32caf9fe36de02f09cc) · **HARLEY NG HARL XHYUEN**

- **Scope:** 3 files (`+192 / -183`) · `engine`

### feat: add RGB color wheel to all color configurations
2026-12-18 · [`7a6c478`](https://github.com/harleynghx/2.5D-Virtual-Office/commit/7a6c478b4874560b932504658f619e11d2a8f12c) · **HARLEY NG HARL XHYUEN**

- **Scope:** 6 files (`+523 / -22`) · `components`

### feat: add furniture rotation and stabilize realtime presence
2026-12-18 · [`179e592`](https://github.com/harleynghx/2.5D-Virtual-Office/commit/179e5927389bedfbf1273cb7c58552cebb85333e) · **HARLEY NG HARL XHYUEN**

- **Scope:** 6 files (`+488 / -108`) · `App.tsx`, `backend`, `components`, `data`, `engine`

### fix: allow workspace owner to edit office layout on canvas
2026-12-18 · [`ff361ff`](https://github.com/harleynghx/2.5D-Virtual-Office/commit/ff361ff9cc6e415d4ba3224faf28ed78ad7743dc) · **HARLEY NG HARL XHYUEN**

- **Scope:** 1 file (`+1 / -1`) · `App.tsx`

### feat: add 3-tier RBAC with role manager and RLS
2026-12-18 · [`fda7927`](https://github.com/harleynghx/2.5D-Virtual-Office/commit/fda79277f2d483190c37b770b98ec56bfd12ce00) · **HARLEY NG HARL XHYUEN** · `[SQL]`

- **Supabase SQL touched:** `supabase/schema.sql`
- **Scope:** 12 files (`+810 / -69`) · `App.tsx`, `backend`, `components`, `engine`, `supabase`, `types`

### feat: persist last player position across refresh
2026-12-18 · [`6c71692`](https://github.com/harleynghx/2.5D-Virtual-Office/commit/6c71692c42085b0f5fa25135d903aca365365caf) · **HARLEY NG HARL XHYUEN**

- **Scope:** 3 files (`+154 / -7`) · `App.tsx`, `components`, `engine`

### feat: add GitHub OAuth login and profile auto-init
2026-12-18 · [`96bb7c1`](https://github.com/harleynghx/2.5D-Virtual-Office/commit/96bb7c16e934d95020d8741dd9217eb6f082a9df) · **HARLEY NG HARL XHYUEN**

- **Scope:** 5 files (`+79 / -1`) · `App.tsx`, `backend`, `components`, `types`

### fix: resolve demo presence race and add Vite dev LAN sync relay
2026-12-18 · [`5b20cda`](https://github.com/harleynghx/2.5D-Virtual-Office/commit/5b20cdac5ea8caeb993395996e918547e148e98c) · **HARLEY NG HARL XHYUEN**

- **Scope:** 3 files (`+423 / -35`) · `App.tsx`, `backend`, `root`

### fix: center desk sitting animation with unified 3D chair stack and fit-…
2026-12-18 · [`fe4da58`](https://github.com/harleynghx/2.5D-Virtual-Office/commit/fe4da584f3f7b02785a11cbcd20dbc22be3e6ce0) · **HARLEY NG HARL XHYUEN**

- **Scope:** 11 files (`+431 / -222`) · `App.tsx`, `backend`, `components`, `data`, `engine`

### feat: add switchable 2.5D diorama view, map polish, and upgraded UI chr…
2026-12-18 · [`f8320af`](https://github.com/harleynghx/2.5D-Virtual-Office/commit/f8320af7ae112cb3e98f630831fe49544106f0d1) · **HARLEY NG HARL XHYUEN**

- **Scope:** 17 files (`+2268 / -512`) · `App.tsx`, `components`, `data`, `engine`, `index.css`, `root`, `types`

### feat: build 2.5D-Virtual-Office v1
2026-12-18 · [`bdf999d`](https://github.com/harleynghx/2.5D-Virtual-Office/commit/bdf999dd024e951b769fb04809c77906dbb99a7c) · **HARLEY NG HARL XHYUEN** · `[SQL]` `[DEPS]` `[VERCEL]`

- **Supabase SQL touched:** `supabase/schema.sql`
- **Scope:** 42 files (`+12700 / -0`) · `App.tsx`, `audio`, `backend`, `components`, `data`, `engine`, `index.css`, `main.tsx`, `root`, `supabase`, `types`, `vite-env.d.ts`
