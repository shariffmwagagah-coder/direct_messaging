const db = require('../models/db');
const { v4: uuidv4 } = require('uuid');
const { publicUser } = require('./users');
const { broadcastMessage, broadcastTyping } = require('../services/ws');

const router = require('express').Router();

// List messages in a conversation
router.get('/:conversationId', (req, res) => {
  const conv = db.prepare('SELECT * FROM conversations WHERE id = ?').get(req.params.conversationId);
  if (!conv) return res.status(404).json({ error: 'Conversation not found' });
  const isMember = db.prepare('SELECT 1 FROM conversation_members WHERE conversation_id = ? AND user_id = ?')
    .get(conv.id, req.user.id);
  if (!isMember) return res.status(403).json({ error: 'Not a member' });

  const limit = Math.min(parseInt(req.query.limit) || 100, 500);
  const before = req.query.before ? parseInt(req.query.before) : null;

  let rows;
  if (before) {
    rows = db.prepare(`
      SELECT * FROM messages WHERE conversation_id = ? AND created_at < ? ORDER BY created_at DESC LIMIT ?
    `).all(conv.id, before, limit);
  } else {
    rows = db.prepare(`
      SELECT * FROM messages WHERE conversation_id = ? ORDER BY created_at DESC LIMIT ?
    `).all(conv.id, limit);
  }
  rows.reverse();

  const messages = rows.map((m) => {
    const sender = db.prepare('SELECT * FROM users WHERE id = ?').get(m.sender_id);
    const readBy = db.prepare('SELECT user_id FROM message_status WHERE message_id = ?').all(m.id).map((r) => r.user_id);
    return {
      id: m.id,
      conversationId: m.conversation_id,
      sender: publicUser(sender),
      content: m.content,
      type: m.type,
      status: m.status,
      createdAt: m.created_at,
      readBy,
    };
  });

  // Mark messages from others as read
  const otherMessages = rows.filter((m) => m.sender_id !== req.user.id);
  const markRead = db.prepare('INSERT OR IGNORE INTO message_status (message_id, user_id, read_at) VALUES (?, ?, ?)');
  const markStatus = db.prepare('UPDATE messages SET status = ? WHERE id = ?');
  const tx = db.transaction(() => {
    otherMessages.forEach((m) => {
      markRead.run(m.id, req.user.id, Date.now());
      markStatus.run('read', m.id);
    });
  });
  tx();

  res.json({ messages });
});

// Send a message
router.post('/', (req, res) => {
  const { conversationId, content, type } = req.body || {};
  if (!conversationId || !content) {
    return res.status(400).json({ error: 'conversationId and content are required' });
  }
  const conv = db.prepare('SELECT * FROM conversations WHERE id = ?').get(conversationId);
  if (!conv) return res.status(404).json({ error: 'Conversation not found' });
  const isMember = db.prepare('SELECT 1 FROM conversation_members WHERE conversation_id = ? AND user_id = ?')
    .get(conv.id, req.user.id);
  if (!isMember) return res.status(403).json({ error: 'Not a member' });

  const id = uuidv4();
  const now = Date.now();
  db.prepare('INSERT INTO messages (id, conversation_id, sender_id, content, type, status, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)')
    .run(id, conversationId, req.user.id, content, type || 'text', 'sent', now);

  const sender = db.prepare('SELECT * FROM users WHERE id = ?').get(req.user.id);
  const message = {
    id,
    conversationId,
    sender: publicUser(sender),
    content,
    type: type || 'text',
    status: 'sent',
    createdAt: now,
    readBy: [],
  };

  broadcastMessage(conv.id, message, req.user.id);
  res.status(201).json({ message });
});

// Typing indicator
router.post('/:conversationId/typing', (req, res) => {
  const { isTyping } = req.body || {};
  broadcastTyping(req.params.conversationId, req.user.id, !!isTyping);
  res.json({ success: true });
});

module.exports = router;
