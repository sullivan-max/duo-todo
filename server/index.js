/**
 * Duo Todo WebSocket Server
 *
 * Provides:
 * - HTTP static file hosting for ../dist/ (SPA with fallback to index.html)
 * - WebSocket real-time sync on /ws path
 * - Room-based message broadcasting (per project)
 * - In-memory project store with debounced JSON persistence
 *
 * Usage: node index.js   (PORT env var, default 3000)
 */

import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { WebSocketServer } from 'ws';

// ---------------------------------------------------------------------------
// Configuration
// ---------------------------------------------------------------------------

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DIST_DIR = path.join(__dirname, '..', 'dist');
const DATA_FILE = path.join(__dirname, 'data.json');
const PORT = process.env.PORT || 3000;
const HEARTBEAT_INTERVAL_MS = 30000;
const PERSIST_DEBOUNCE_MS = 1000;

// ---------------------------------------------------------------------------
// MIME type mapping for static file serving
// ---------------------------------------------------------------------------

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.eot': 'application/vnd.ms-fontobject',
  '.map': 'application/json',
  '.webp': 'image/webp',
  '.webmanifest': 'application/manifest+json',
  '.txt': 'text/plain; charset=utf-8',
};

// ---------------------------------------------------------------------------
// ServerProjectStore — in-memory Map<projectId, Project> + debounced persistence
// ---------------------------------------------------------------------------

/** @type {Map<string, object>} */
const projectStore = new Map();
let persistTimer = null;

/** Load project data from data.json on startup. */
function loadFromDisk() {
  try {
    const raw = fs.readFileSync(DATA_FILE, 'utf-8');
    const data = JSON.parse(raw);
    if (Array.isArray(data)) {
      for (const project of data) {
        if (project && project.id) {
          projectStore.set(project.id, project);
        }
      }
    }
    console.log(`[store] Loaded ${projectStore.size} project(s) from disk`);
  } catch (err) {
    if (err.code === 'ENOENT') {
      console.log('[store] No data.json found, starting fresh');
    } else {
      console.error('[store] Failed to load data.json:', err.message);
    }
  }
}

/** Persist all projects to data.json (debounced by PERSIST_DEBOUNCE_MS). */
function persistToDisk() {
  if (persistTimer) clearTimeout(persistTimer);
  persistTimer = setTimeout(() => {
    const data = Array.from(projectStore.values());
    fs.writeFile(DATA_FILE, JSON.stringify(data, null, 2), (err) => {
      if (err) {
        console.error('[store] Failed to write data.json:', err.message);
      } else {
        console.log(`[store] Persisted ${data.length} project(s) to disk`);
      }
    });
    persistTimer = null;
  }, PERSIST_DEBOUNCE_MS);
}

/** Insert or update a project in the store. */
function upsertProject(project) {
  projectStore.set(project.id, project);
  persistToDisk();
}

/** Delete a project from the store. */
function deleteProjectEntry(projectId) {
  projectStore.delete(projectId);
  persistToDisk();
}

/** Get all projects as an array. */
function getAllProjects() {
  return Array.from(projectStore.values());
}

/** Get a single project by ID. */
function getProject(projectId) {
  return projectStore.get(projectId);
}

/** Get projects where the given user is a member or creator. */
function getProjectsForUser(userId) {
  if (!userId) return [];
  return Array.from(projectStore.values()).filter(p =>
    p.members.some(m => m.id === userId) || p.createdBy === userId
  );
}

/** Migrate historical projects: ensure creator is in members array. */
function migrateProjects() {
  let changed = false;
  for (const project of projectStore.values()) {
    if (project.createdBy && !project.members.some(m => m.id === project.createdBy)) {
      project.members.push({
        id: project.createdBy,
        nickname: '创建者',
        avatar: '👤',
      });
      changed = true;
    }
  }
  if (changed) {
    persistToDisk();
    console.log('[store] Migration: added creators to members');
  }
}

// ---------------------------------------------------------------------------
// RoomManager — Map<projectId, Set<WebSocket>>
// ---------------------------------------------------------------------------

/** @type {Map<string, Set<import('ws').WebSocket>>} */
const rooms = new Map();

/** Add a WebSocket to a project room. */
function joinRoom(ws, projectId) {
  if (!rooms.has(projectId)) {
    rooms.set(projectId, new Set());
  }
  rooms.get(projectId).add(ws);
  const meta = connections.get(ws);
  if (meta) {
    meta.rooms.add(projectId);
  }
}

/** Remove a WebSocket from a project room. */
function leaveRoom(ws, projectId) {
  const room = rooms.get(projectId);
  if (room) {
    room.delete(ws);
    if (room.size === 0) {
      rooms.delete(projectId);
    }
  }
  const meta = connections.get(ws);
  if (meta) {
    meta.rooms.delete(projectId);
  }
}

/**
 * Broadcast a message to all WebSockets in a room, optionally excluding
 * the sender.
 */
function broadcastToRoom(projectId, message, excludeWs) {
  const room = rooms.get(projectId);
  if (!room) return;
  const data = JSON.stringify(message);
  for (const client of room) {
    if (client !== excludeWs && client.readyState === 1 /* WebSocket.OPEN */) {
      client.send(data);
    }
  }
}

// ---------------------------------------------------------------------------
// ConnectionMeta — Map<ws, { user: User|null, rooms: Set<string> }>
// ---------------------------------------------------------------------------

/** @type {Map<import('ws').WebSocket, { user: object|null, rooms: Set<string> }>} */
const connections = new Map();

// ---------------------------------------------------------------------------
// HTTP static file server with SPA fallback
// ---------------------------------------------------------------------------

const server = http.createServer((req, res) => {
  if (req.method !== 'GET') {
    res.writeHead(405, { 'Content-Type': 'text/plain' });
    res.end('Method Not Allowed');
    return;
  }

  // Strip query string and decode
  let urlPath = decodeURIComponent(req.url.split('?')[0]);

  // Normalize root to index.html
  if (urlPath === '/' || urlPath === '') {
    urlPath = '/index.html';
  }

  const filePath = path.join(DIST_DIR, urlPath);

  // Prevent directory traversal attacks
  if (!filePath.startsWith(DIST_DIR)) {
    res.writeHead(403, { 'Content-Type': 'text/plain' });
    res.end('Forbidden');
    return;
  }

  fs.stat(filePath, (err, stats) => {
    if (err || !stats.isFile()) {
      // SPA fallback: if the path has no file extension, serve index.html
      const ext = path.extname(urlPath);
      if (!ext) {
        serveIndexHtml(res);
      } else {
        res.writeHead(404, { 'Content-Type': 'text/plain' });
        res.end('Not Found');
      }
      return;
    }

    const ext = path.extname(filePath);
    const contentType = MIME_TYPES[ext] || 'application/octet-stream';
    fs.readFile(filePath, (readErr, data) => {
      if (readErr) {
        res.writeHead(500, { 'Content-Type': 'text/plain' });
        res.end('Internal Server Error');
        return;
      }
      res.writeHead(200, { 'Content-Type': contentType });
      res.end(data);
    });
  });
});

/** Serve the SPA index.html file. */
function serveIndexHtml(res) {
  const indexPath = path.join(DIST_DIR, 'index.html');
  fs.readFile(indexPath, (err, data) => {
    if (err) {
      res.writeHead(404, { 'Content-Type': 'text/plain' });
      res.end('Not Found — run "npm run build" first');
      return;
    }
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end(data);
  });
}

// ---------------------------------------------------------------------------
// WebSocket server (mounted on /ws)
// ---------------------------------------------------------------------------

const wss = new WebSocketServer({ server, path: '/ws' });

wss.on('connection', (ws) => {
  // Initialize connection metadata
  connections.set(ws, { user: null, rooms: new Set() });
  ws.isAlive = true;

  // Respond to server-initiated pings (browser does this automatically,
  // but we track isAlive for the heartbeat check)
  ws.on('pong', () => {
    ws.isAlive = true;
  });

  ws.on('message', (raw) => {
    let msg;
    try {
      msg = JSON.parse(raw.toString());
    } catch {
      ws.send(JSON.stringify({ type: 'error', message: 'Invalid JSON format' }));
      return;
    }

    const meta = connections.get(ws);
    if (!meta) return;

    switch (msg.type) {
      // --- Connection lifecycle ---

      case 'hello': {
        meta.user = msg.user || null;
        ws.send(JSON.stringify({ type: 'welcome', projects: getProjectsForUser(meta.user?.id) }));
        break;
      }

      case 'join-room': {
        const project = getProject(msg.projectId);
        if (!project) {
          ws.send(JSON.stringify({ type: 'error', message: '项目不存在' }));
          break;
        }
        const userId = meta.user?.id;
        const isMember = project.members.some(m => m.id === userId) || project.createdBy === userId;
        if (!isMember) {
          ws.send(JSON.stringify({ type: 'error', message: '无权访问此项目' }));
          break;
        }
        joinRoom(ws, msg.projectId);
        ws.send(JSON.stringify({ type: 'sync-project', project }));
        break;
      }

      case 'leave-room': {
        leaveRoom(ws, msg.projectId);
        break;
      }

      case 'join-project': {
        const userId = meta.user?.id;
        if (!userId) {
          ws.send(JSON.stringify({ type: 'error', message: '请先设置用户信息' }));
          break;
        }
        const project = getProject(msg.projectId);
        if (!project) {
          ws.send(JSON.stringify({ type: 'join-project-result', result: 'not-found' }));
          break;
        }
        // Check if already a member
        const alreadyMember = project.members.some(m => m.id === userId) || project.createdBy === userId;
        if (!alreadyMember) {
          if (project.members.length >= 2) {
            ws.send(JSON.stringify({ type: 'join-project-result', result: 'full' }));
            break;
          }
          // Add user to members
          project.members.push({
            id: userId,
            nickname: meta.user.nickname,
            avatar: meta.user.avatar,
          });
          upsertProject(project);
          // Notify existing members
          broadcastToRoom(msg.projectId, { type: 'project-update', project }, ws);
        }
        joinRoom(ws, msg.projectId);
        ws.send(JSON.stringify({ type: 'join-project-result', result: 'joined', project }));
        break;
      }

      // --- Data mutations ---

      case 'project-update': {
        const userId = meta.user?.id;
        const existing = getProject(msg.project.id);
        if (existing) {
          const isMember = existing.members.some(m => m.id === userId) || existing.createdBy === userId;
          if (!isMember) {
            ws.send(JSON.stringify({ type: 'error', message: '无权修改此项目' }));
            break;
          }
        }
        upsertProject(msg.project);
        broadcastToRoom(msg.project.id, msg, ws);
        break;
      }

      case 'project-delete': {
        deleteProjectEntry(msg.projectId);
        broadcastToRoom(msg.projectId, msg, ws);
        break;
      }

      // --- Presence & interactions (pass-through broadcast) ---

      case 'presence':
      case 'presence-leave':
      case 'pat': {
        broadcastToRoom(msg.projectId, msg, ws);
        break;
      }

      default: {
        // Ignore unknown message types
        break;
      }
    }
  });

  ws.on('close', () => {
    const meta = connections.get(ws);
    if (meta) {
      // Broadcast presence-leave to all rooms this connection was in
      if (meta.user) {
        for (const projectId of meta.rooms) {
          broadcastToRoom(projectId, {
            type: 'presence-leave',
            userId: meta.user.id,
            projectId,
          }, ws);
        }
      }
      // Remove connection from all rooms
      for (const projectId of meta.rooms) {
        const room = rooms.get(projectId);
        if (room) {
          room.delete(ws);
          if (room.size === 0) {
            rooms.delete(projectId);
          }
        }
      }
    }
    connections.delete(ws);
  });

  ws.on('error', (err) => {
    console.error('[ws] Connection error:', err.message);
  });
});

// ---------------------------------------------------------------------------
// Heartbeat — detect and terminate dead connections
// ---------------------------------------------------------------------------

setInterval(() => {
  for (const ws of wss.clients) {
    if (ws.isAlive === false) {
      ws.terminate();
      continue;
    }
    ws.isAlive = false;
    ws.ping();
  }
}, HEARTBEAT_INTERVAL_MS);

// ---------------------------------------------------------------------------
// Start server
// ---------------------------------------------------------------------------

loadFromDisk();
migrateProjects();

server.listen(PORT, () => {
  console.log(`[duo-todo] Server running on http://localhost:${PORT}`);
  console.log(`[duo-todo] WebSocket endpoint: ws://localhost:${PORT}/ws`);
  console.log(`[duo-todo] Serving static files from: ${DIST_DIR}`);
});
