# Idea Bank — 2.5D Virtual Office

Backlog of future feature ideas to explore and prioritize.

---

## 1. In-Office Currency (Skin Exchange)

- **Status:** Idea
- **MVP Scope:** Let teammates earn a virtual in-office currency and exchange it to unlock and equip avatar skins.
- **Possible Earning Sources:**
  - Daily check-in bonus
  - Mini-game rewards (Ping-Pong rally, Dartboard high scores, Arena Duel wins)
  - Active time / hang-out milestones
- **Skin Exchange Flow:**
  - Browse available skins in the Avatar Studio / Skin Shop with coin prices and Owned / Equipped states.
  - Purchasing deducts balance and unlocks the skin permanently for that user.
- **Technical & Free-Tier Notes:**
  - Keep balance and unlocks server-authoritative via Supabase Postgres (e.g., `wallet` / `currency_transactions` or balance + `owned_skins` columns/tables with RLS and `SECURITY DEFINER` RPCs for earning/purchasing — never trust client-sent balances).
  - Update `protect_avatar_skin` / `set_user_skin` rules if transitioning from owner-only skin assignment to owned-skin equipping (keeping Owner override).
  - Mirror logic in `LocalDemoBackend` (`localStorage`) for dual backend parity.
- **Future Expansions:**
  - Desk decor & custom furniture cosmetics
  - Extra emotes and meme soundboard packs
  - Seasonal/limited skins or gifting coins to teammates

---

## 2. Multiple Floors

- **Status:** Idea
- **Concept:** Expand the single-room HQ into multiple floors (e.g., Ground Lobby, Engineering Floor, Rooftop Lounge / Game Deck) that teammates can move between seamlessly.
- **User Experience:**
  - Interactive **Elevator** / **Stairs** furniture props on the map to travel between floors.
  - Compact floor switcher pill in the HUD showing live teammate counts per floor and letting users jump/locate directly.
  - Per-floor themes or zone names (e.g., quiet focus floor vs. social/game floor).
- **Map Editor Support:**
  - Add a floor selector inside `MapEditorStudio` so Admins/Owners can create, rename, and edit layouts per floor.
- **Technical & Free-Tier Notes:**
  - Add `floor_id` to `office_layouts` and `desk_assignments` (plus `desk_customizations` if needed) in Supabase.
  - Stay on **one shared Realtime channel** to preserve the 200 concurrent connection free-tier cap; filter rendered avatars, walk targets, and local interactions by `floorId`.
  - Keep `floorId` within the compact Presence payload limit (max 10 top-level keys).
  - Maintain parity in `LocalDemoBackend` and keep `src/components/AdminLayoutPanel.tsx`'s `FURNITURE_CHOICES` as the shared source for Elevator/Stairs props.

---

## 3. Krusty Shop — Purchasable AI Agent (NPC Companion)

- **Status:** Idea
- **Concept:** Spend rare **Krusty Kash** in the **Krusty Shop** to unlock and summon a personal AI Agent (NPC companion) that lives in the office, follows you around across 2F/1F, and obeys your orders.
- **Shop & Order Flow:**
  - Browse and purchase AI Agent companion tiers/styles in the **Krusty Shop** using Krusty Kash (showing Owned / Active / Summon states).
  - Issue quick orders via radial menu, chat command, or direct click:
    - **Follow me** — trails behind your avatar across stairs and floors
    - **Stay / Guard spot** — waits at a tile, desk, or signboard
    - **Go to location** — navigates to a teammate, room zone, coffee machine, etc.
    - **Deliver message / Emote** — walks to a teammate and pops a speech bubble or emote
    - **Fetch / Coffee run** — walks to kitchen/coffee machine and brings back an item animation
  - Customizable agent name, look/skin, and personality tag.
- **Technical & Free-Tier Notes:**
  - Keep purchase & ownership server-authoritative in Supabase (`krusty_kash` deduction + unlocked agent row via `SECURITY DEFINER` RPC with RLS).
  - Simulate NPC pathfinding locally using existing multi-level A* (`src/engine/pathfinding.ts`) driven by the owner client, syncing lightweight position/order updates over the existing shared Realtime channel (`broadcast` — no extra channels or paid backend).
  - Keep any presence footprint nested inside compact fields to respect Supabase's 10-key Presence cap.
  - Mirror ownership and orders in `LocalDemoBackend` (`localStorage`) for dual-backend parity.
- **Future Expansions:**
  - Natural-language chat orders (e.g., `@bot bring coffee to Aryan` or `@bot tell everyone standup in 5m`)
  - Multiple specialized agent skins/roles (Butler, Bodyguard, Mini-Drone, Mascot)
  - Optional Duel sparring partner or office tour guide mode
  - Shop cosmetics bundle (nameplate auras, walk trails, title badges) alongside AI Agents
