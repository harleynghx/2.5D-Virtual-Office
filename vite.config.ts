import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

interface MiniReq {
  url?: string;
  method?: string;
  on(event: 'data', cb: (chunk: unknown) => void): void;
  on(event: 'end', cb: () => void): void;
  on(event: 'close', cb: () => void): void;
}

interface MiniRes {
  statusCode: number;
  setHeader(name: string, value: string): void;
  write(chunk: string): void;
  end(body?: string): void;
}

function virtualOfficeLanRelay(): Plugin {
  const clients = new Set<MiniRes>();
  const store: {
    layout: unknown | null;
    deskAssignments: unknown[];
    deskCustomizations: Record<string, unknown>;
    chatMessages: unknown[];
    whiteboardStrokes: unknown[];
    whiteboardStickies: unknown[];
    dartScores: unknown[];
    golfScores: unknown[];
    peers: Record<string, { lastSeen: number; state: unknown }>;
  } = {
    layout: null,
    deskAssignments: [],
    deskCustomizations: {},
    chatMessages: [],
    whiteboardStrokes: [],
    whiteboardStickies: [],
    dartScores: [],
    golfScores: [],
    peers: {},
  };

  let keepaliveStarted = false;

  const broadcast = (payload: unknown) => {
    const line = `data: ${JSON.stringify(payload)}\n\n`;
    for (const res of clients) {
      try {
        res.write(line);
      } catch {
        clients.delete(res);
      }
    }
  };

  return {
    name: 'virtual-office-lan-relay',
    configureServer(server) {
      if (!keepaliveStarted) {
        keepaliveStarted = true;
        setInterval(() => {
          const now = Date.now();
          for (const [uid, entry] of Object.entries(store.peers)) {
            if (now - entry.lastSeen > 14000) {
              delete store.peers[uid];
            }
          }
          for (const res of clients) {
            try {
              res.write(': ping\n\n');
            } catch {
              clients.delete(res);
            }
          }
        }, 10000);
      }

      server.middlewares.use((req, res, next) => {
        const mReq = req as unknown as MiniReq;
        const mRes = res as unknown as MiniRes;
        const url = mReq.url || '';

        if (!url.startsWith('/__vo_sync/')) {
          next();
          return;
        }

        mRes.setHeader('Access-Control-Allow-Origin', '*');
        mRes.setHeader('Access-Control-Allow-Headers', 'Content-Type');
        if (mReq.method === 'OPTIONS') {
          mRes.statusCode = 204;
          mRes.end();
          return;
        }

        if (url === '/__vo_sync/events' && mReq.method === 'GET') {
          mRes.statusCode = 200;
          mRes.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
          mRes.setHeader('Cache-Control', 'no-cache, no-transform');
          mRes.setHeader('Connection', 'keep-alive');
          mRes.write(': connected\n\n');
          clients.add(mRes);
          mReq.on('close', () => {
            clients.delete(mRes);
          });
          return;
        }

        if (url === '/__vo_sync/state' && mReq.method === 'GET') {
          const now = Date.now();
          const activePeers: Record<string, unknown> = {};
          for (const [uid, entry] of Object.entries(store.peers)) {
            if (now - entry.lastSeen <= 14000) {
              activePeers[uid] = entry.state;
            }
          }
          mRes.statusCode = 200;
          mRes.setHeader('Content-Type', 'application/json');
          mRes.end(
            JSON.stringify({
              layout: store.layout,
              deskAssignments: store.deskAssignments,
              deskCustomizations: store.deskCustomizations,
              chatMessages: store.chatMessages,
              whiteboardStrokes: store.whiteboardStrokes,
              whiteboardStickies: store.whiteboardStickies,
              dartScores: store.dartScores,
              golfScores: store.golfScores,
              peers: activePeers,
            })
          );
          return;
        }

        if (url === '/__vo_sync/emit' && mReq.method === 'POST') {
          const chunks: string[] = [];
          mReq.on('data', (chunk) => {
            chunks.push(String(chunk));
          });
          mReq.on('end', () => {
            try {
              const msg = JSON.parse(chunks.join('')) as {
                kind?: string;
                senderId?: string;
                state?: unknown;
                layout?: unknown;
                assignments?: unknown[];
                customization?: { deskId?: string };
                message?: unknown;
                stroke?: unknown;
                stickies?: unknown[];
                scores?: unknown[];
              };
              switch (msg.kind) {
                case 'presence_ping':
                  if (msg.senderId && msg.state) {
                    store.peers[msg.senderId] = {
                      lastSeen: Date.now(),
                      state: msg.state,
                    };
                  }
                  break;
                case 'presence_leave':
                  if (msg.senderId) delete store.peers[msg.senderId];
                  break;
                case 'layout':
                  if (msg.layout) store.layout = msg.layout;
                  break;
                case 'desk_assign':
                  if (Array.isArray(msg.assignments)) store.deskAssignments = msg.assignments;
                  break;
                case 'desk_custom':
                  if (msg.customization?.deskId) {
                    store.deskCustomizations[msg.customization.deskId] = msg.customization;
                  }
                  break;
                case 'chat':
                  if (msg.message) {
                    store.chatMessages = [...store.chatMessages, msg.message].slice(-120);
                  }
                  break;
                case 'wb_stroke_saved':
                  if (msg.stroke) {
                    store.whiteboardStrokes = [...store.whiteboardStrokes, msg.stroke].slice(-500);
                  }
                  break;
                case 'wb_clear':
                  store.whiteboardStrokes = [];
                  break;
                case 'wb_stickies':
                  if (Array.isArray(msg.stickies)) store.whiteboardStickies = msg.stickies;
                  break;
                case 'dart_scores':
                  if (Array.isArray(msg.scores)) store.dartScores = msg.scores;
                  break;
                case 'golf_scores':
                  if (Array.isArray(msg.scores)) store.golfScores = msg.scores;
                  break;
              }
              broadcast(msg);
              mRes.statusCode = 204;
              mRes.end();
            } catch {
              mRes.statusCode = 400;
              mRes.end('Bad JSON');
            }
          });
          return;
        }

        next();
      });
    },
  };
}

export default defineConfig({
  plugins: [react(), tailwindcss(), virtualOfficeLanRelay()],
  build: {
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (!id.includes('node_modules')) return;
          if (id.includes('@supabase/')) return 'supabase-vendor';
          if (id.includes('framer-motion') || id.includes('motion-dom') || id.includes('motion-utils')) {
            return 'motion-vendor';
          }
          if (
            id.includes('@radix-ui/') ||
            id.includes('lucide-react') ||
            id.includes('sonner') ||
            id.includes('zustand')
          ) {
            return 'ui-vendor';
          }
          if (id.includes('/react/') || id.includes('/react-dom/') || id.includes('scheduler')) {
            return 'react-vendor';
          }
        },
      },
    },
  },
});
