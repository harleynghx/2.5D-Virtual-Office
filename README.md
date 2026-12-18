# 2.5D Virtual Office

A clean-room, cozy 3/4 top-down pixel-art multiplayer virtual office web app for teams to log in, walk around, and hang out — built with React, TypeScript, Vite, Tailwind CSS, HTML5 Canvas, and Supabase Free Tier (plus zero-config Local Demo Mode).

- **Zero external assets:** 100% procedural pixel-art sprite atlas baked at startup onto offscreen canvases, plus procedural Web Audio SFX and lo-fi jukebox.
- **Zero AI integrations:** Strictly a human team hangout space.
- **Free `$0/month` hosting:** Runs as a static SPA on Vercel + Supabase Free Tier (Auth, Postgres + RLS, Realtime Presence & Broadcast).

---

## Quick Start — Local Demo Mode (Multi-Tab Multiplayer)

No Supabase account or `.env` required:

```bash
npm install
npm run dev
```

1. Open the local URL in **Tab 1**, enter a display name, and click **Enter Local Demo Office**.
2. Open the same URL in **Tab 2**, enter a different name, and join.
3. Move around in either tab (`WASD` / Arrow keys / Click-to-walk) — both tabs sync live via `BroadcastChannel` and namespaced `localStorage`.
4. Use the `ROLE: ADMIN / MEMBER` toggle in the bottom toolbar to test Admin global layout editing vs. Member personal desk zone editing.

---

## Controls & Features

- **Move:** `WASD` / Arrow keys, or click any floor tile for deterministic A* pathfinding.
- **Camera:** Drag to pan, scroll wheel (or `-` / `+` buttons) to zoom in integer steps (`1x`–`4x`), `CENTER` to follow your avatar again.
- **Interact (`E` or Click):**
  - **Desk Chairs / Meeting Chairs:** Sit down (auto-sets `Working` or `Meeting`).
  - **Personal Desks:** Claim an open desk and customize monitor setup, lamp, plant, mug, plushie, chair color, rug, and sticky note.
  - **Kitchen (Coffee Machine, Vending Machine, Water Cooler):** Grab a held drink/snack and switch status to `Break`.
  - **Shared Whiteboard:** Live-synced drawing canvas + sticky notes (up to 500 persisted strokes + Clear).
  - **Lounge Lo-fi Jukebox:** Opt-in procedural Web Audio lo-fi beats + floating music notes on canvas.
  - **Game Corner:** Playable 1P Ping-Pong rally + 3-dart round Dartboard with persistent team high scores.
- **Emotes:** Keys `1`–`7` or the `EMOTES` menu (`Wave`, `Dance`, `Coffee`, `Heart`, `Sweat`, `Party`, `Focus`).
- **Chat Commands:** `/dance`, `/coffee`, `/status <text>`.
- **Lighting:** Toggle **Day** (sunbeams), **Evening** (golden tint), and **Night** (glowing monitors, desk lamps, jukebox, vending machine).

---

## Connecting Supabase Free Tier (`$0/mo`)

1. Create a free project at [supabase.com](https://supabase.com).
2. Open the **SQL Editor** in Supabase and run the entire contents of [`supabase/schema.sql`](supabase/schema.sql).
   - This creates all tables, strict Row Level Security (RLS) policies, an atomic `BEFORE INSERT` trigger promoting the **first registered user** to `admin` (all subsequent users are `member`), an anti-role-escalation `BEFORE UPDATE` trigger, the `create_profile_with_invite` RPC, and a 500-stroke pruning trigger.
3. *(Optional)* To require a workspace invite code during sign-up, run in the Supabase SQL Editor:
   ```sql
   update public.workspace_settings
   set invite_code = 'YOUR-TEAM-CODE'
   where id = 1;
   ```
   *(Leave `invite_code` as `null` for open sign-ups. Never put invite codes in `VITE_*` client env vars.)*
4. Copy `.env.example` to `.env` and fill in your Supabase Project URL and Anon Key:
   ```env
   VITE_SUPABASE_URL=https://YOUR_PROJECT.supabase.co
   VITE_SUPABASE_ANON_KEY=YOUR_ANON_KEY
   ```
5. Restart `npm run dev` (or deploy).

---

## Deploying to Vercel (`$0/mo`)

1. Push this repo to GitHub.
2. Import the repository in [vercel.com](https://vercel.com) (Vite preset, build command `npm run build`, output directory `dist`).
3. Add `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` under Vercel **Environment Variables**.
4. `vercel.json` is already included for SPA routing rewrites.
