import 'dotenv/config';
import express from 'express';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { WebSocketServer } from 'ws';
import { RoomManager } from './server/roomManager.ts';
import { CLIENT_PROTOCOL_VERSION, SERVER_PORT } from './src/shared/multiplayer.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

async function bootstrap() {
  const app = express();
  app.use(express.json({ limit: '64kb' }));

  const roomManager = new RoomManager();

  // REST API for Server Browser & Health
  app.get('/api/health', (_req, res) => {
    const stats = roomManager.getStats();
    res.json({
      ok: true,
      protocolVersion: CLIENT_PROTOCOL_VERSION,
      rooms: stats.rooms,
      players: stats.players,
      uptimeSec: Math.round(process.uptime()),
    });
  });

  app.get('/api/servers', (req, res) => {
    const q = typeof req.query.q === 'string' ? req.query.q : undefined;
    const mode = typeof req.query.mode === 'string' ? req.query.mode : undefined;
    res.json({
      protocolVersion: CLIENT_PROTOCOL_VERSION,
      servers: roomManager.listServers(q, mode),
    });
  });

  app.post('/api/servers/resolve-code', (req, res) => {
    const code = typeof req.body?.code === 'string' ? req.body.code : '';
    const serverItem = roomManager.resolveInviteCode(code);
    if (!serverItem) {
      res.status(404).json({
        error: 'Сервер с таким кодом приглашения не найден или уже закрыт.',
      });
      return;
    }
    res.json({ server: serverItem });
  });

  app.get('/api/online-players', (_req, res) => {
    res.json({ players: roomManager.getOnlineDirectory() });
  });

  app.get('/api/profile', (req, res) => {
    const callsign = typeof req.query.callsign === 'string' ? req.query.callsign : '';
    const profile = roomManager.getProfile(callsign);
    if (!profile) {
      res.status(404).json({ error: 'Профиль не найден' });
      return;
    }
    res.json({ profile });
  });

  app.put('/api/profile', (req, res) => {
    const body = req.body as Record<string, unknown> | undefined;
    if (!body || typeof body !== 'object' || typeof body.callsign !== 'string') {
      res.status(400).json({ error: 'Некорректные данные профиля' });
      return;
    }
    const result = roomManager.saveProfile({
      callsign: body.callsign,
      level: typeof body.level === 'number' ? body.level : 1,
      unlockedItems: Array.isArray(body.unlockedItems)
        ? body.unlockedItems.filter((x): x is string => typeof x === 'string')
        : [],
      activeLoadout: body.activeLoadout,
      savedPresets: Array.isArray(body.savedPresets) ? body.savedPresets : undefined,
    });
    res.json(result);
  });

  const isProd = process.env.NODE_ENV === 'production';

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (req, res, next) => {
      if (req.path.startsWith('/api/') || req.path.startsWith('/ws/')) {
        next();
        return;
      }
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  const server = http.createServer(app);
  const wss = new WebSocketServer({ noServer: true, maxPayload: 32_768 });

  server.on('upgrade', (request, socket, head) => {
    const urlPath = (request.url ?? '').split('?')[0];
    if (urlPath !== '/ws/multiplayer') {
      return;
    }
    wss.handleUpgrade(request, socket, head, (ws) => {
      wss.emit('connection', ws, request);
    });
  });

  wss.on('connection', (ws) => {
    roomManager.handleConnection(ws);
  });

  const port = Number(process.env.PORT) || SERVER_PORT;
  server.listen(port, '0.0.0.0', () => {
    console.log(`[FRONTLINE] Server listening on http://0.0.0.0:${port} (prod=${isProd})`);
  });

  const shutdown = () => {
    roomManager.dispose();
    wss.close();
    server.close(() => process.exit(0));
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

bootstrap().catch((err) => {
  console.error('[FRONTLINE] Failed to start server:', err);
  process.exit(1);
});
