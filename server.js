/**
 * ScoreBoard AI — Local Wi-Fi Live Scoreboard Server (Zero Dependencies)
 * Enables same-Wi-Fi spectators to view /screen/<matchId> in real time via SSE.
 *
 * Start with: node server.js
 */
'use strict';

const http = require('http');
const fs = require('fs');
const path = require('path');
const os = require('os');

const PORT = Number(process.env.PORT) || 3000;
const ROOT_DIR = __dirname;

// In-memory public read-only match snapshots & active SSE subscribers
const matchStore = new Map();
const sseClients = new Map(); // matchId -> Set<http.ServerResponse>

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.ico': 'image/x-icon',
};

function getLanIp() {
  const nets = os.networkInterfaces();
  for (const name of Object.keys(nets)) {
    for (const net of nets[name] || []) {
      if (net.family === 'IPv4' && !net.internal) {
        return net.address;
      }
    }
  }
  return 'localhost';
}

function sendJson(res, statusCode, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
  });
  res.end(body);
}

function serveFile(res, filePath) {
  const resolved = path.resolve(filePath);
  if (!resolved.startsWith(ROOT_DIR)) {
    res.writeHead(403);
    res.end('Forbidden');
    return;
  }
  fs.readFile(resolved, (err, data) => {
    if (err) {
      res.writeHead(404);
      res.end('Not Found');
      return;
    }
    const ext = path.extname(resolved).toLowerCase();
    res.writeHead(200, {
      'Content-Type': MIME_TYPES[ext] || 'application/octet-stream',
      'Cache-Control': 'no-cache',
    });
    res.end(data);
  });
}

function broadcastToSpectators(matchId, publicPayload) {
  const clients = sseClients.get(matchId);
  if (!clients || clients.size === 0) return;
  const frame = 'event: score\ndata: ' + JSON.stringify(publicPayload) + '\n\n';
  for (const clientRes of clients) {
    try {
      clientRes.write(frame);
    } catch (e) {
      clients.delete(clientRes);
    }
  }
}

function sanitizePublicPayload(body) {
  const match = body && body.match ? body.match : null;
  const scoring = body && body.scoring ? body.scoring : null;
  if (!match || !match.id) return null;

  // Strip any private admin/contact fields before storing for public spectators
  return {
    match: {
      id: String(match.id),
      title: String(match.title || ''),
      format: String(match.format || ''),
      date: String(match.date || ''),
      venue: String(match.venue || ''),
      overs: Number(match.overs) || 8,
      teamA: {
        name: match.teamA ? String(match.teamA.name || 'Team A') : 'Team A',
        initials: match.teamA ? String(match.teamA.initials || 'TA') : 'TA',
      },
      teamB: {
        name: match.teamB ? String(match.teamB.name || 'Team B') : 'Team B',
        initials: match.teamB ? String(match.teamB.initials || 'TB') : 'TB',
      },
      tossResult: String(match.tossResult || ''),
    },
    scoring: scoring,
    updatedAt: Date.now(),
  };
}

const server = http.createServer((req, res) => {
  const reqUrl = new URL(req.url || '/', 'http://' + (req.headers.host || 'localhost'));
  const pathname = decodeURIComponent(reqUrl.pathname);

  // 1. Server Info (LAN IP + Port for QR code & sharing link)
  if (req.method === 'GET' && pathname === '/api/server-info') {
    return sendJson(res, 200, { lanIp: getLanIp(), port: PORT });
  }

  // 2. Public Read-Only Match Snapshot
  if (req.method === 'GET' && pathname.startsWith('/api/matches/')) {
    const matchId = pathname.slice('/api/matches/'.length).trim();
    const record = matchStore.get(matchId);
    if (!record) {
      return sendJson(res, 404, { error: 'Match not found on live server yet.' });
    }
    return sendJson(res, 200, record);
  }

  // 3. Scorer Publish Endpoint
  if (req.method === 'POST' && pathname.startsWith('/api/matches/')) {
    const matchId = pathname.slice('/api/matches/'.length).trim();
    let raw = '';
    req.on('data', (chunk) => {
      raw += chunk;
      if (raw.length > 1024 * 1024) req.destroy();
    });
    req.on('end', () => {
      try {
        const parsed = JSON.parse(raw || '{}');
        const clean = sanitizePublicPayload(parsed);
        if (!clean) return sendJson(res, 400, { error: 'Invalid match payload' });
        matchStore.set(matchId, clean);
        broadcastToSpectators(matchId, clean);
        return sendJson(res, 200, { ok: true, matchId });
      } catch (e) {
        return sendJson(res, 400, { error: 'Invalid JSON' });
      }
    });
    return;
  }

  // 4. SSE Live Stream for Spectators
  if (req.method === 'GET' && pathname.startsWith('/api/stream/')) {
    const matchId = pathname.slice('/api/stream/'.length).trim();
    res.writeHead(200, {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
    });
    res.write(': connected\n\n');

    if (!sseClients.has(matchId)) {
      sseClients.set(matchId, new Set());
    }
    sseClients.get(matchId).add(res);

    const existing = matchStore.get(matchId);
    if (existing) {
      res.write('event: score\ndata: ' + JSON.stringify(existing) + '\n\n');
    }

    const heartbeat = setInterval(() => {
      try {
        res.write(': ping\n\n');
      } catch (e) {}
    }, 20000);

    req.on('close', () => {
      clearInterval(heartbeat);
      const set = sseClients.get(matchId);
      if (set) set.delete(res);
    });
    return;
  }

  // 5. Public Big Screen Route: /screen/<matchId>
  if (req.method === 'GET' && pathname.startsWith('/screen/')) {
    return serveFile(res, path.join(ROOT_DIR, 'bigscreen.html'));
  }

  // 6. Static Files (index.html, bigscreen.html, css/, js/, assets/)
  if (req.method === 'GET') {
    const relPath = pathname === '/' ? 'index.html' : pathname.replace(/^\/+/, '');
    return serveFile(res, path.join(ROOT_DIR, relPath));
  }

  res.writeHead(405);
  res.end('Method Not Allowed');
});

server.listen(PORT, '0.0.0.0', () => {
  const ip = getLanIp();
  console.log('ScoreBoard AI Live Server running:');
  console.log('  Local:   http://localhost:' + PORT);
  console.log('  Wi-Fi:   http://' + ip + ':' + PORT);
  console.log('  Public Big Screen links use: http://' + ip + ':' + PORT + '/screen/<matchId>');
});
