export type ChangeTag = 'NEW' | 'FIX' | 'IMPROVED';

export interface ChangelogItem {
  tag: ChangeTag;
  text: string;
}

export interface ChangelogEntry {
  version: string;
  date: string;
  title: string;
  changes: ChangelogItem[];
}

export const CURRENT_VERSION = 'v1.20.0';

export const CHANGELOG: ChangelogEntry[] = [
  {
    version: 'v1.20.0',
    date: '2026-12-24',
    title: 'Respawn Button & Refined Atrium Tree Bench',
    changes: [
      {
        tag: 'NEW',
        text: 'Added a RESPAWN button in the bottom toolbar to safely teleport back to the office spawn point if stuck, recenter the camera, and sync your position to teammates.',
      },
      {
        tag: 'IMPROVED',
        text: 'Resized the Atrium Tree Bench centerpiece to a cleaner 3×3 footprint and smoothed its concrete, walnut wood, foliage, and black mesh funnel textures in both 2D and 2.5D.',
      },
    ],
  },
  {
    version: 'v1.19.0',
    date: '2026-12-24',
    title: 'Atrium Tree Bench & Matte Black Chairs',
    changes: [
      {
        tag: 'NEW',
        text: 'Added the large 4×4 Atrium Tree Bench centerpiece (circular marbled wood bench, 6 round stools, concrete planter, tropical plants, tree, and black mesh overhead funnel) in both 2D and 2.5D.',
      },
      {
        tag: 'IMPROVED',
        text: 'Switched office chairs to sleek matte black across 2D, 2.5D, Map Editor previews, and Desk Editor defaults.',
      },
    ],
  },
  {
    version: 'v1.18.2',
    date: '2026-12-24',
    title: 'Restore Office Editing and Skin Management',
    changes: [
      {
        tag: 'FIX',
        text: 'Restored owner-managed skin assignment and independent desk and chair placement while retaining Pikachu and the new cartoon avatar skins.',
      },
    ],
  },
  {
    version: 'v1.18.1',
    date: '2026-12-23',
    title: 'SpongeBob Avatar Expression',
    changes: [
      {
        tag: 'IMPROVED',
        text: 'Enlarged SpongeBob’s blue irises and dark pupils for a friendlier chibi face in every viewing direction.',
      },
    ],
  },
  {
    version: 'v1.18.0',
    date: '2026-12-23',
    title: 'SpongeBob & Patrick Star Avatars',
    changes: [
      {
        tag: 'NEW',
        text: 'Added procedurally drawn SpongeBob and Patrick Star skins with directional idle, walking, sitting, dancing, and waving frames in both 2D and 2.5D.',
      },
      {
        tag: 'IMPROVED',
        text: 'Both new character skins use regular fist combat, like the default avatar.',
      },
    ],
  },
  {
    version: 'v1.17.0',
    date: '2026-12-23',
    title: 'Directional Office Pet',
    changes: [
      {
        tag: 'NEW',
        text: 'Added a procedural Pikachu office pet with four-direction walking animations that explores connected walkable areas in both camera modes.',
      },
    ],
  },
  {
    version: 'v1.16.2',
    date: '2026-12-22',
    title: 'Instant Full-Map Load',
    changes: [
      {
        tag: 'FIX',
        text: 'Waits for the live office map snapshot before mounting the canvas so the small default map no longer flashes before the full map loads.',
      },
      {
        tag: 'FIX',
        text: 'Preserves saved player positions across large expanded maps (up to 96×64) and clamps cleanly to the loaded map bounds.',
      },
      {
        tag: 'IMPROVED',
        text: 'Automatically recomputes camera fit scale and centers the view whenever map dimensions change.',
      },
    ],
  },
  {
    version: 'v1.16.1',
    date: '2026-12-22',
    title: 'Rock-Solid Connectivity & Auto-Reconnect',
    changes: [
      {
        tag: 'FIX',
        text: 'Fixed Supabase Presence rate-limit disconnects (ClientPresenceRateLimitReached) with a 2.5s presence coalescer and compact 8-key payload.',
      },
      {
        tag: 'IMPROVED',
        text: 'Added automatic WebSocket channel self-healing, Web Worker background heartbeats, JWT auto-refresh, cold-state resync on reconnect, and eliminated silent HTTP broadcast fallbacks.',
      },
      {
        tag: 'FIX',
        text: 'Fixed remote players freezing after refreshes (velSeq reset lockout), dropped stop-packet decay, idle position reconciliation, and added a live Connection Status banner with 1-click Reconnect.',
      },
    ],
  },
  {
    version: 'v1.16.0',
    date: '2026-12-21',
    title: 'Star Wars Skins & Iconic Hero Weapons',
    changes: [
      {
        tag: 'NEW',
        text: 'Added 4 cute chibi Star Wars skins: Darth Vader (red lightsaber), Luke Skywalker (blue lightsaber), Yoda (green mini-lightsaber & long ears), and Stormtrooper (E-11 blaster).',
      },
      {
        tag: 'IMPROVED',
        text: 'All hero skins now spawn with their iconic weapons/tools: Cap Vibranium shield (even when seated), Spidey web-shooter burst, Hulk smash fists, Batman golden Batarang, lightsabers, and blaster.',
      },
    ],
  },
  {
    version: 'v1.15.3',
    date: '2026-12-21',
    title: 'HD-2D Preview-Accurate Chibi Characters',
    changes: [
      {
        tag: 'IMPROVED',
        text: '2.5D mode now renders the exact crisp, short, big-head chibi pixel sprites from the preview (billboarded with 360° camera-aware facing for both standard avatars and all superhero skins).',
      },
      {
        tag: 'FIX',
        text: 'Aligned 2.5D night-mode desk monitor glow to match 2D (no glow on empty tables, stronger glow on 3–6 monitor rigs).',
      },
    ],
  },
  {
    version: 'v1.15.2',
    date: '2026-12-21',
    title: 'Cute Kawaii Superhero Skins',
    changes: [
      {
        tag: 'IMPROVED',
        text: 'Redesigned Captain America, Spider-Man, Hulk, and Batman skins into glossy kawaii chibi style with sparkly eyes, rosy pink cheeks, tiny smiles, seamless round jaws, curved helmet wings, and tapered pointed bat ears across 2D previews and 2.5D.',
      },
    ],
  },
  {
    version: 'v1.15.1',
    date: '2026-12-21',
    title: 'Seamless Uniform Multi-Monitor Bezels',
    changes: [
      {
        tag: 'IMPROVED',
        text: 'Unified all modern monitor screens to one crisp cyan color (#38bdf8) and aligned dual, triple, quad, wing, and 6-screen monitors flush bezel-to-bezel with zero gaps in both 2D and 2.5D.',
      },
    ],
  },
  {
    version: 'v1.15.0',
    date: '2026-12-21',
    title: 'Multi-Monitor Battlestation Setups',
    changes: [
      {
        tag: 'NEW',
        text: 'Added 4 new multi-monitor desk setups in the Desk Editor: Triple Surround (3×), Quad Wall (2×2), Quad Dev Rig (Vertical Wings), and 6-Screen Command Center (3×2) across 2D, 2.5D, and enhanced night-mode glow.',
      },
    ],
  },
  {
    version: 'v1.14.6',
    date: '2026-12-21',
    title: 'Wooden Storage Cabinet',
    changes: [
      {
        tag: 'NEW',
        text: 'Added a rotatable 2×1 low wooden 2-door Cabinet / credenza in both 2D and 2.5D, available in the Layout Editor and Map Editor.',
      },
    ],
  },
  {
    version: 'v1.14.5',
    date: '2026-12-21',
    title: 'Open Airy Shelf Redesign',
    changes: [
      {
        tag: 'FIX',
        text: 'Redesigned Shelf with slim corner legs, thin light-oak boards, and wide see-through open tiers in both 2D and 2.5D so it reads as an open shelf rack instead of a cabinet.',
      },
    ],
  },
  {
    version: 'v1.14.4',
    date: '2026-12-21',
    title: 'Normal Shelf Furniture',
    changes: [
      {
        tag: 'NEW',
        text: 'Added a rotatable 1×1 open storage Shelf in both 2D and 2.5D, available in the Layout Editor and Map Editor.',
      },
    ],
  },
  {
    version: 'v1.14.3',
    date: '2026-12-21',
    title: 'Cuter Round Chibi Characters',
    changes: [
      {
        tag: 'IMPROVED',
        text: 'Rounded out all character & superhero heads into cute circular chibi proportions with sparkly kawaii eyes, rosy cheeks, tiny smile, glossy curved hair, and plump rounded bean bodies in both 2D and 2.5D.',
      },
    ],
  },
  {
    version: 'v1.14.2',
    date: '2026-12-21',
    title: 'Google OAuth Sign-In',
    changes: [
      {
        tag: 'NEW',
        text: 'Added Continue with Google OAuth sign-in alongside GitHub and Email/Password.',
      },
    ],
  },
  {
    version: 'v1.14.1',
    date: '2026-12-21',
    title: 'Visual Superhero Skin Previews',
    changes: [
      {
        tag: 'IMPROVED',
        text: 'Replaced text-only Hero Skin buttons and dropdowns with crisp pixel-art character preview cards in both Pixel Avatar Studio and Roles & Access Control.',
      },
    ],
  },
  {
    version: 'v1.14.0',
    date: '2026-12-21',
    title: 'Superhero Skins (Owner-Only Assignment)',
    changes: [
      {
        tag: 'NEW',
        text: 'Added 4 custom chibi pixel superhero skins (Captain America, Spider-Man, Hulk, Batman) rendered in both 2D and 2.5D (walking, dancing, waving, and sitting).',
      },
      {
        tag: 'NEW',
        text: 'Workspace Owner can equip skins in Pixel Avatar Studio or assign/remove skins for any teammate live inside Roles & Access Control (ROLES), enforced by Supabase RLS/RPC.',
      },
    ],
  },
  {
    version: 'v1.13.2',
    date: '2026-12-21',
    title: 'Flush Cross-Wall Connections',
    changes: [
      {
        tag: 'IMPROVED',
        text: 'Glass walls and dividers now extend flush straight into the face of solid walls, windows, and other partitions in both 2D and 2.5D with zero gap.',
      },
      {
        tag: 'FIX',
        text: 'Solid walls and dividers no longer sprout unwanted + stubs when a different wall type (like a Glass Wall) connects to their side.',
      },
    ],
  },
  {
    version: 'v1.13.1',
    date: '2026-12-21',
    title: 'Seamless Continuous Glass Walls',
    changes: [
      {
        tag: 'IMPROVED',
        text: 'Straight runs of Glass Wall tiles now fuse into one big continuous sheet of glass in both 2D and 2.5D, with slim aluminum posts only at corners, intersections, and doorway ends.',
      },
    ],
  },
  {
    version: 'v1.13.0',
    date: '2026-12-21',
    title: 'Auto-Connecting Wall Junctions & Owner Reset Guard',
    changes: [
      {
        tag: 'NEW',
        text: 'Thin walls (Glass Wall, Side Wall, Blue/Amber Dividers) now auto-connect across all 4 directions in both 2D and 2.5D — seamless corners, T-junctions, and + intersections with zero gaps.',
      },
      {
        tag: 'IMPROVED',
        text: 'WALL BOX (W) with Wall Front automatically places solid corner pillars and vertical side walls.',
      },
      {
        tag: 'IMPROVED',
        text: 'Restricted RESET DEFAULT in Map Editor Studio to Owner only with a typed RESET confirmation guard.',
      },
    ],
  },
  {
    version: 'v1.12.3',
    date: '2026-12-21',
    title: 'Glass Wall Tiles',
    changes: [
      {
        tag: 'NEW',
        text: 'Added sleek Glass Wall and Glass Wall (V) tiles for both 2D and 2.5D views (great for meeting rooms and modern offices).',
      },
      {
        tag: 'IMPROVED',
        text: 'Works with R tile rotation, ROTATE tool, BRUSH, RECT FILL, and WALL BOX.',
      },
    ],
  },
  {
    version: 'v1.12.2',
    date: '2026-12-21',
    title: 'Rotatable Walls, Windows & Dividers',
    changes: [
      {
        tag: 'NEW',
        text: 'Added vertical Side Wall, Side Window, Blue Div (V), and Amber Div (V) tiles for both 2D and 2.5D views.',
      },
      {
        tag: 'NEW',
        text: 'Press R while painting walls/windows/dividers (or click placed tiles with the ROTATE tool) to flip between horizontal and vertical orientations.',
      },
    ],
  },
  {
    version: 'v1.12.1',
    date: '2026-12-21',
    title: 'Clean Empty Desks by Default',
    changes: [
      {
        tag: 'IMPROVED',
        text: 'Desks now start completely clean and empty by default (no monitor, keyboard, lamp, plant, or mug) in both 2D and 2.5D.',
      },
      {
        tag: 'NEW',
        text: 'Added "None (Clean Table)" option to Monitor Setup in the Personal Desk menu so users can fully customize what goes on their table.',
      },
    ],
  },
  {
    version: 'v1.12.0',
    date: '2026-12-21',
    title: 'Side-by-Side New Map Wing',
    changes: [
      {
        tag: 'NEW',
        text: 'Publishing a new map now keeps the Old Office on the left (everyone spawns there) and places your New Map right beside it on the right with a walkable doorway between them.',
      },
      {
        tag: 'NEW',
        text: 'Added OLD + NEW SIDE / NEW SIDE WING toolbar action to preview or start a side-by-side expansion directly in Map Editor Studio (raised max map size to 96×64).',
      },
      {
        tag: 'IMPROVED',
        text: 'Expanded camera fit scale down to 30% so wide side-by-side offices view cleanly on any screen.',
      },
    ],
  },
  {
    version: 'v1.11.3',
    date: '2026-12-21',
    title: 'Snap to Tile & Free Move Controls',
    changes: [
      {
        tag: 'NEW',
        text: 'Added clear FREE / 4px / 8px / TILE snap toggle in the Map Editor toolbar (S hotkey to flip Free ↔ Tile, hold Alt while dragging/placing to temporarily invert).',
      },
      {
        tag: 'NEW',
        text: 'Added ALIGN TO TILE GRID button in the selection inspector to snap selected objects squarely onto tile coordinates.',
      },
      {
        tag: 'IMPROVED',
        text: 'Moving off-grid objects in TILE mode now snaps directly onto the tile grid instead of keeping old pixel offsets.',
      },
    ],
  },
  {
    version: 'v1.11.2',
    date: '2026-12-21',
    title: 'Box Multi-Select to Move & Delete',
    changes: [
      {
        tag: 'NEW',
        text: 'Drag a selection box on empty floor in Select mode (V) to highlight multiple objects at once (Shift to add/toggle, Ctrl+A to select all).',
      },
      {
        tag: 'NEW',
        text: 'Drag any selected object (or press Arrow keys) to move the entire selected group together with bounds clamping and single-step Undo.',
      },
      {
        tag: 'NEW',
        text: 'Delete (Del or floating ✕), Clone (Ctrl+D), or Rotate (R) all selected objects together in one action.',
      },
    ],
  },
  {
    version: 'v1.11.1',
    date: '2026-12-21',
    title: 'Faster Object Deletion in Map Editor',
    changes: [
      {
        tag: 'NEW',
        text: 'Right-click tap any object or zone in any 2D tool to delete it instantly (right-drag still pans).',
      },
      {
        tag: 'NEW',
        text: 'Drag-to-erase brush in Delete mode (X hotkey) with red hover target highlight and single-step Undo.',
      },
      {
        tag: 'NEW',
        text: 'Floating on-canvas Rotate / Clone / Delete pill right above any selected object + one-click CLEAR OBJECTS button.',
      },
    ],
  },
  {
    version: 'v1.11.0',
    date: '2026-12-21',
    title: 'Full-Screen Map Editor Studio',
    changes: [
      {
        tag: 'NEW',
        text: 'Launched full-screen Map Editor Studio mode with dedicated toolbar, catalog sidebar, bottom status bar, and 2D / 2.5D live preview toggle.',
      },
      {
        tag: 'NEW',
        text: 'Added Brush, Rectangle Fill, and Wall Box drawing tools with live dimension preview pills for fast room building.',
      },
      {
        tag: 'NEW',
        text: 'Added Map Resize (14×10 up to 64×48), Empty Room generator, Reset Default, Spawn mover, and full Undo / Redo (Ctrl+Z / Ctrl+Y).',
      },
      {
        tag: 'IMPROVED',
        text: 'Kept drag-and-drop catalog, click-select & drag-to-move (1px / 4px / 8px / 32px snap), R rotate, Ctrl+D clone, Arrow nudge, and Delete.',
      },
    ],
  },
  {
    version: 'v1.10.0',
    date: '2026-12-18',
    title: 'Cute Chat Bubbles',
    changes: [
      {
        tag: 'IMPROVED',
        text: 'Redesigned floating speech bubbles with warm cream pillowy rounded corners, curved pointer tail, bouncy pop-in, smooth fade-out, and 2-line wrap.',
      },
      {
        tag: 'IMPROVED',
        text: 'Updated Team Chat sidebar messages to soft left/right rounded chat bubbles.',
      },
    ],
  },
  {
    version: 'v1.9.0',
    date: '2026-12-18',
    title: 'Patch Notes Viewer',
    changes: [
      {
        tag: 'NEW',
        text: 'Added Patch Notes button in the top-right corner with release notes across every version.',
      },
      {
        tag: 'IMPROVED',
        text: 'Shows a subtle gold indicator dot whenever a new release ships.',
      },
    ],
  },
  {
    version: 'v1.8.0',
    date: '2026-12-18',
    title: 'Drag-and-Drop Office Editor & 1px Snap',
    changes: [
      {
        tag: 'NEW',
        text: 'Click any placed object to highlight it (cyan outline + corner handles) and drag it smoothly around the map.',
      },
      {
        tag: 'NEW',
        text: 'Drag tiles or furniture directly out of the editor catalog onto the office canvas with a live sprite ghost.',
      },
      {
        tag: 'NEW',
        text: 'Press R (or F) while editing to rotate selected or hovered furniture 90°, Arrow keys to nudge, Delete to remove.',
      },
      {
        tag: 'IMPROVED',
        text: 'Added 1px default Snap Step (1px / 4px / 8px / 32px) with pixel-accurate collision.',
      },
    ],
  },
  {
    version: 'v1.7.0',
    date: '2026-12-18',
    title: 'Visual Catalog Previews & Editor Cancel',
    changes: [
      {
        tag: 'NEW',
        text: 'Replaced text-only editor buttons with crisp pixel-art thumbnails for all tiles and furniture + live rotated preview.',
      },
      {
        tag: 'NEW',
        text: 'Added CANCEL button in the Admin Office Editor to discard unsaved edits and restore the previous layout.',
      },
    ],
  },
  {
    version: 'v1.6.0',
    date: '2026-12-18',
    title: 'Chibi Avatars & Universal RGB Color Wheel',
    changes: [
      {
        tag: 'IMPROVED',
        text: 'Reshaped all 2D & 2.5D avatars to chibi proportions (big expressive heads, smaller compact bodies & stubby limbs).',
      },
      {
        tag: 'NEW',
        text: 'Added interactive HSV RGB Color Wheel + Hex/RGB inputs to every color setting (skin, hair, outfit, pants, nameplate, chair, rug, stickies, whiteboard marker, zone signs).',
      },
    ],
  },
  {
    version: 'v1.5.0',
    date: '2026-12-18',
    title: 'Furniture Rotation & Rock-Solid Presence',
    changes: [
      {
        tag: 'NEW',
        text: 'Added 90° clockwise furniture rotation across 2D and 2.5D diorama views.',
      },
      {
        tag: 'FIX',
        text: 'Fixed teammates temporarily vanishing on network hiccups or tab throttling with a 4.5s leave grace window, broadcast self-healing, and 25s presence keepalive.',
      },
    ],
  },
  {
    version: 'v1.4.0',
    date: '2026-12-18',
    title: '3-Tier RBAC & Role Manager',
    changes: [
      {
        tag: 'NEW',
        text: 'Added Owner / Admin / Member roles enforced in Supabase Postgres RLS policies.',
      },
      {
        tag: 'NEW',
        text: 'Added in-app ROLES modal for Owners to promote/demote Admins & Members live and configure workspace invite codes.',
      },
      {
        tag: 'IMPROVED',
        text: 'Scoped whiteboard clearing and chat message moderation to Owner/Admin; fixed owner canvas edit guard.',
      },
    ],
  },
  {
    version: 'v1.3.0',
    date: '2026-12-18',
    title: 'Cloud Hosting, GitHub OAuth & Position Persistence',
    changes: [
      {
        tag: 'NEW',
        text: 'Deployed on Supabase Free Tier + Vercel Hobby with zero-config Guest Demo Mode preserved.',
      },
      {
        tag: 'NEW',
        text: 'Added Continue with GitHub OAuth login and automatic profile initialization.',
      },
      {
        tag: 'FIX',
        text: 'Saved last position, facing direction, chair, and status locally so browser refreshes keep you in place.',
      },
    ],
  },
  {
    version: 'v1.2.0',
    date: '2026-12-18',
    title: 'Unified Seated Animation, 28×19 Map & LAN Sync',
    changes: [
      {
        tag: 'FIX',
        text: 'Centered seated typing animation cleanly inside unified 3D chair voxel stacks.',
      },
      {
        tag: 'IMPROVED',
        text: 'Balanced office floor plan to a crisp fit-to-viewport 28×19 layout.',
      },
      {
        tag: 'NEW',
        text: 'Added Vite dev LAN sync relay so multiple browsers & devices on local Wi-Fi see each other in Demo Mode.',
      },
    ],
  },
  {
    version: 'v1.1.0',
    date: '2026-12-18',
    title: 'Switchable 2.5D Diorama Engine',
    changes: [
      {
        tag: 'NEW',
        text: 'Added procedural voxel sprite stacks with smooth 2D ↔ 2.5D camera transitions (V) and Q/R 360° camera turns.',
      },
      {
        tag: 'IMPROVED',
        text: 'Upgraded dark slate retro UI chrome, collapsible team sidebar, and map controls.',
      },
    ],
  },
  {
    version: 'v1.0.0',
    date: '2026-12-18',
    title: 'Initial Launch — 2.5D Virtual Office',
    changes: [
      {
        tag: 'NEW',
        text: '100% procedural pixel-art multiplayer office with A* click-to-walk, WASD movement, and 5-pass Canvas renderer.',
      },
      {
        tag: 'NEW',
        text: 'Claimable personal desks, live whiteboard + sticky notes, Team Chat + speech bubbles, 7 emotes, lo-fi Web Audio jukebox, Ping-Pong, and Dartboard.',
      },
    ],
  },
];
