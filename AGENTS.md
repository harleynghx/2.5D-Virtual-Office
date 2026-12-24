# AGENTS.md — 2.5D Virtual Office

Contributor guide for coding agents (Cursor, Codex, Copilot, Windsurf, Antigravity, Claude Code).

## Commands
- Install: `npm install` (or `make install`)
- Dev server (Local Demo Mode, no `.env` needed): `npm run dev` (or `make dev`)
- Dev server on LAN Wi-Fi (`/__vo_sync/*` relay in `vite.config.ts`): `npm run dev -- --host` (or `make dev-host`)
- Typecheck: `npx tsc --noEmit` (or `make typecheck`)
- Build: `npm run build` (or `make build`)
- Pre-PR check (required before commit/PR): `make check` (`typecheck` + `build`)
- Preview build: `npm run preview` (or `make preview`)
- Generate dev log (pending + merged commits): `npm run devlog` (or `make devlog`)

Note: Local Demo Mode runs zero-config without Supabase credentials using `BroadcastChannel` + namespaced `localStorage` and includes a bottom-bar `ROLE: OWNER/ADMIN/MEMBER` toggle.

## Hosting & Free-Tier Limits (`$0/mo` Hard Constraint)
- **Vercel Hobby (`$0/mo`):** Static Vite SPA only (`dist/` + `vercel.json` rewrites).
  - Do **not** add Vercel Serverless Functions, Edge Functions, SSR, cron jobs, or paid add-ons.
  - Bandwidth limit: **100 GB/mo**.
  - Production URL (`https://virtual-office-25d.vercel.app`) is deployed **only** by the repo owner (`harleynghx`) from `main`. Collaborator merges on Vercel Hobby do not auto-deploy.
- **Supabase Free Tier (`$0/mo`):**
  - 200 concurrent connections, 100 Realtime msg/sec, 2M Realtime msg/mo.
  - 20 Presence msg/sec tenant-wide, max **10 top-level keys** per Presence payload, strict per-client Presence rate limit (`ClientPresenceRateLimitReached` permanently closes the channel).
- **Realtime Rules (do not bypass):**
  - Never call `channel.track()` directly — always use `SupabaseBackend.updatePresence()` (2.5s coalescer + compact 8-key `encodePresenceWire`).
  - Never stream raw 60Hz/10Hz positions or continuous combat ticks — use discrete/throttled Broadcast events (`walk_target`, `vel_update` on vector change + 2Hz heartbeat, cooldown-gated combat events).
  - Never let `channel.send()` fall back to HTTP REST when disconnected — always route through `sendBroadcast()` (checks `state === 'joined'`).
  - Keep Postgres strictly cold-path (office layout, desks, chat, dart scores, whiteboard strokes capped at 500). Never write movement, HP, regen, or combat ticks to Postgres.

## Patch Notes (`src/data/changelog.ts` — STRICT Owner-Only Rule)
- **Collaborators (STRICT — DO NOT TOUCH):** **NEVER** edit `src/data/changelog.ts` or bump `CURRENT_VERSION` in feature branches or PRs. Only the repo owner (`harleynghx`) edits `src/data/changelog.ts`. Instead, write 2–5 plain-English bullet points in your commit message body and PR description.
- **Repo owner (`harleynghx`):** After reviewing/merging PRs (use `make devlog` to see all changes), update `src/data/changelog.ts` once before promoting to `main`:
  1. Bump `CURRENT_VERSION` (`v1.x.y`: patch for fixes, minor for features).
  2. Prepend a new entry at the top of `CHANGELOG`:
     - `version`: matches `CURRENT_VERSION`
     - `date`: `YYYY-MM-DD`
     - `title`: short summary
     - `changes`: list of `{ tag: 'NEW' | 'FIX' | 'IMPROVED', text: '...' }`

## Dev Log (`DEVLOG.md` — Mandatory on Every Push)
Before every commit and push, **every coding agent** (collaborators and owner) **must** prepend a new entry at the top of `## Pending (Not on \`main\` yet)` in `DEVLOG.md` (replace the `- None ...` placeholder if present):
```markdown
### <Short title (max 72 chars)>
YYYY-MM-DD HH:MM · `<branch>` · **<Contributor Name>** · `[SQL]` *(only include tags that apply: `[SQL]`, `[DEPS]`, `[VERCEL]`)*

- **Summary:**
  - <Plain-English bullet 1 (1 clear sentence)>
  - <Plain-English bullet 2 (1 clear sentence)>
- **Supabase SQL touched:** None *(or exact file paths under `supabase/`)*
```
- Write **2–5 bullets** in simple, plain English — not too long, not too short.
- Always include exact local date & time (`YYYY-MM-DD HH:MM`) so the owner can easily merge conflicts chronologically.
- Copy the same bullets into your commit message body and PR description.
- **Do NOT edit `src/data/changelog.ts`** or bump `CURRENT_VERSION` — only log your changes in `DEVLOG.md` (patch notes are strictly owner-only).
- After merging PRs into `main`, the repo owner runs `make devlog` to stamp clickable commit hashes and move merged entries down into `## Merged on \`main\``.

## Architecture & Conventions
- **Clean-room & 100% procedural:** Zero external binary assets (no PNG/SVG sprite sheets, icon packs, or audio files) and zero AI agents/integrations inside the app.
  - Sprites/voxels: `src/engine/avatarSprites.ts`, `src/engine/officeSprites.ts`, `src/engine/voxelStacks.ts`
  - Audio SFX & lo-fi jukebox: procedural Web Audio in `src/audio/soundEngine.ts`
- **Dual backend parity:** Any new method or event in `src/types/backend.ts` or `src/types/realtime.ts` **must** be implemented in both:
  - `src/backend/supabaseBackend.ts`
  - `src/backend/localDemoBackend.ts`
- **HD-2D avatars & skins:** Both 2D and 2.5D views render characters from `src/engine/avatarSprites.ts`. Adding a skin requires updating:
  1. `src/types/avatar.ts` (`AvatarSkin` + `AVATAR_SKIN_META`)
  2. `src/engine/avatarSprites.ts`
  3. `src/engine/combat.ts` (`getWeaponForSkin`)
  4. `supabase/schema.sql` (`set_user_skin` RPC)
- **Shared furniture catalog:** `src/components/MapEditorStudio.tsx` reuses `FURNITURE_CHOICES` exported from `src/components/AdminLayoutPanel.tsx` — add new furniture there once.
- **3-tier RBAC (`owner` / `admin` / `member`):** Enforced server-side via Postgres RLS and `SECURITY DEFINER` RPCs in `supabase/schema.sql`. Never trust client-supplied roles or put invite codes/secrets in `VITE_*` env vars.

## Git Branch Workflow (`main` / `dev`)
- `main`: production branch (owner merges and deploys).
- `dev`: shared integration branch for testing collaborator PRs.
- Rollbacks use `git revert` or Vercel Instant Rollback.
- Workflow for collaborators:
  1. Branch from `dev` (`git checkout dev && git pull && git checkout -b feat/short-name`).
  2. Run `make check` (`npx tsc --noEmit && npm run build`) — must exit `0`.
  3. Prepend your change entry under `## Pending (Not on main yet)` in `DEVLOG.md` (with timestamp, contributor, and 2–5 plain-English bullets) and include the same bullets in your commit message body / PR description. Never edit `src/data/changelog.ts`.
  4. Open a PR targeting **`dev`** (never push directly to `main`).
  5. If you edit `supabase/schema.sql`, explicitly list the SQL/RPC changes in the PR description so the owner can apply them to live Supabase.

### Push & Commit Summary Rule
After every push (and in every commit message body / PR description), write **bullet points** explaining what was added, changed, or fixed:
- Use **simple, plain English** — not too long, not too short (2–5 bullets, about one clear sentence each).
- Focus on what teammates will actually notice; avoid heavy code jargon or giant paragraphs.
- Example:
  - Added a new coffee break emote that players can trigger with key `3`.
  - Fixed teammates disappearing briefly when switching browser tabs.
  - Added a short SQL migration so the new emote saves to Supabase.

## Boundaries
- **Always:** Keep changes scoped to the task, run `make check`, maintain Supabase + Local Demo parity, prepend a plain-English entry to `DEVLOG.md` on every push, and write clear plain-English bullet points summarizing what changed in your commit/PR (leave `src/data/changelog.ts` updates for the owner).
- **Ask First:** Adding npm packages, editing `supabase/schema.sql` / RLS / RPCs, editing `vercel.json`, or modifying live DB/deployment config.
- **Never:** Edit `src/data/changelog.ts` or bump `CURRENT_VERSION` as a collaborator (strictly owner-only); stage or commit `.env`, `.env.local`, `.vercel/`, `tsconfig.tsbuildinfo`, or scratch files (e.g., `test.py`); add external sprite/audio assets or AI features; force-push or push directly to `main`.
