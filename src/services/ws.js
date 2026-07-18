const { WebSocketServer } = require('ws');
const { verifyToken } = require('./auth');

const clients = new Map(); // userId -> Set<ws>
const convClients = new Map(); // conversationId -> Set<userId>

function addClient(userId, ws) {
  if (!clients.has(userId)) clients.set(userId, new Set());
  clients.get(userId).add(ws);
}

function removeClient(userId, ws) {
  const set = clients.get(userId);
  if (set) {
    set.delete(ws);
    if (set.size === 0) clients.delete(userId);
  }
}

function getConvMembers(convId) {
  const db = require('../models/db');
  return db.prepare('SELECT user_id FROM conversation_members WHERE conversation_id = ?').all(convId).map((r) => r.user_id);
}

function sendToUser(userId, data) {
  const set = clients.get(userId);
  if (!set) return;
  const payload = JSON.stringify(data);
  set.forEach((ws) => {
    if (ws.readyState === ws.OPEN) ws.send(payload);
  });
}

function broadcastMessage(conversationId, message, excludeUserId) {
  const members = getConvMembers(conversationId);
  const data = { type: 'message', conversationId, message };
  members.forEach((uid) => {
    if (uid !== excludeUserId) sendToUser(uid, data);
  });
  // also echo to sender's other tabs
  sendToUser(excludeUserId, data);
}

function broadcastTyping(conversationId, userId, isTyping) {
  const db = require('../models/db');
  const user = db.prepare('SELECT name FROM users WHERE id = ?').get(userId);
  const members = getConvMembers(conversationId);
  const data = { type: 'typing', conversationId, userId, name: user ? user.name : '', isTyping };
  members.forEach((uid) => {
    if (uid !== userId) sendToUser(uid, data);
  });
}

function broadcastPresence(userId, isOnline) {
  const db = require('../models/db');
  // notify all users who share a conversation with this user
  const convIds = db.prepare(`
    SELECT DISTINCT conversation_id FROM conversation_members WHERE user_id = ?
  `).all(userId).map((r) => r.conversation_id);
  const notify = new Set();
  convIds.forEach((cid) => {
    getConvMembers(cid).forEach((uid) => {
      if (uid !== userId) notify.add(uid);
    });
  });
  const data = { type: 'presence', userId, isOnline, lastSeen: Date.now() };
  notify.forEach((uid) => sendToUser(uid, data));
}

function setupWebSocket(server) {
  const wss = new WebSocketServer({ server, path: '/ws' });

  wss.on('connection', (ws, req) => {
    const url = new URL(req.url, `http://${req.headers.host}`);
    const token = url.searchParams.get('token');
    const payload = token ? verifyToken(token) : null;
    if (!payload) {
      ws.close(4001, 'Unauthorized');
      return;
    }
    const userId = payload.id;
    ws.userId = userId;
    addClient(userId, ws);

    const db = require('../models/db');
    db.prepare('UPDATE users SET is_online = 1, last_seen = ? WHERE id = ?').run(Date.now(), userId);
    broadcastPresence(userId, true);

    ws.on('message', (raw) => {
      try {
        const data = JSON.parse(raw.toString());
        if (data.type === 'ping') {
          ws.send(JSON.stringify({ type: 'pong' }));
        }
      } catch (e) { /* ignore */ }
    });

    ws.on('close', () => {
      removeClient(userId, ws);
      const stillConnected = clients.has(userId);
      if (!stillConnected) {
        db.prepare('UPDATE users SET is_online = 0, last_seen = ? WHERE id = ?').run(Date.now(), userId);
        broadcastPresence(userId, false);
      }
    });
  });

  return wss;
}

module.exports = { setupWebSocket, broadcastMessage, broadcastTyping, broadcastPresence };
