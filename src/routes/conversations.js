const db = require('../models/db');
const { v4: uuidv4 } = require('uuid');
const { publicUser } = require('./users');

const CONV_COLORS = ['#7C3AED', '#EC4899', '#F59E0B', '#10B981', '#3B82F6', '#EF4444', '#8B5CF6', '#06B6D4'];

const router = require('express').Router();

// Get all conversations for current user
router.get('/', (req, res) => {
  const convs = db.prepare(`
    SELECT c.* FROM conversations c
    JOIN conversation_members cm ON cm.conversation_id = c.id
    WHERE cm.user_id = ?
    ORDER BY (SELECT MAX(created_at) FROM messages WHERE conversation_id = c.id) DESC
  `).all(req.user.id);

  const result = convs.map((c) => {
    const members = db.prepare(`
      SELECT u.* FROM users u
      JOIN conversation_members cm ON cm.user_id = u.id
      WHERE cm.conversation_id = ?
    `).all(c.id).map(publicUser);

    const lastMsgRow = db.prepare(
      'SELECT * FROM messages WHERE conversation_id = ? ORDER BY created_at DESC LIMIT 1'
    ).get(c.id);
    const lastMessage = lastMsgRow ? {
      id: lastMsgRow.id,
      content: lastMsgRow.content,
      type: lastMsgRow.type,
      senderId: lastMsgRow.sender_id,
      createdAt: lastMsgRow.created_at,
      status: lastMsgRow.status,
    } : null;

    const unread = db.prepare(`
      SELECT COUNT(*) as cnt FROM messages m
      WHERE m.conversation_id = ?
        AND m.sender_id != ?
        AND NOT EXISTS (
          SELECT 1 FROM message_status ms WHERE ms.message_id = m.id AND ms.user_id = ?
        )
    `).get(c.id, req.user.id, req.user.id).cnt;

    let displayName = c.name;
    let displayColor = c.avatar_color;
    if (c.type === 'direct') {
      const other = members.find((m) => m.id !== req.user.id);
      if (other) {
        displayName = other.name;
        displayColor = other.avatarColor;
      }
    }

    return {
      id: c.id,
      type: c.type,
      name: displayName,
      avatarColor: displayColor,
      members,
      lastMessage,
      unreadCount: unread,
      createdAt: c.created_at,
    };
  });

  res.json({ conversations: result });
});

// Create or get direct conversation with a user
router.post('/direct', (req, res) => {
  const { userId } = req.body || {};
  if (!userId) return res.status(400).json({ error: 'userId is required' });
  if (userId === req.user.id) return res.status(400).json({ error: 'Cannot create conversation with yourself' });

  const other = db.prepare('SELECT id FROM users WHERE id = ?').get(userId);
  if (!other) return res.status(404).json({ error: 'User not found' });

  // Check existing direct conversation
  const existing = db.prepare(`
    SELECT c.id FROM conversations c
    WHERE c.type = 'direct'
      AND c.id IN (SELECT conversation_id FROM conversation_members WHERE user_id = ?)
      AND c.id IN (SELECT conversation_id FROM conversation_members WHERE user_id = ?)
  `).get(req.user.id, userId);

  if (existing) {
    return res.json({ conversationId: existing.id });
  }

  const id = uuidv4();
  const now = Date.now();
  const color = CONV_COLORS[Math.floor(Math.random() * CONV_COLORS.length)];
  db.prepare('INSERT INTO conversations (id, type, avatar_color, created_at, created_by) VALUES (?, ?, ?, ?, ?)')
    .run(id, 'direct', color, now, req.user.id);
  db.prepare('INSERT INTO conversation_members (conversation_id, user_id, joined_at) VALUES (?, ?, ?)')
    .run(id, req.user.id, now);
  db.prepare('INSERT INTO conversation_members (conversation_id, user_id, joined_at) VALUES (?, ?, ?)')
    .run(id, userId, now);
  res.status(201).json({ conversationId: id });
});

// Get a single conversation
router.get('/:id', (req, res) => {
  const c = db.prepare('SELECT * FROM conversations WHERE id = ?').get(req.params.id);
  if (!c) return res.status(404).json({ error: 'Conversation not found' });
  const isMember = db.prepare('SELECT 1 FROM conversation_members WHERE conversation_id = ? AND user_id = ?')
    .get(c.id, req.user.id);
  if (!isMember) return res.status(403).json({ error: 'Not a member' });

  const members = db.prepare(`
    SELECT u.* FROM users u
    JOIN conversation_members cm ON cm.user_id = u.id
    WHERE cm.conversation_id = ?
  `).all(c.id).map(publicUser);

  let displayName = c.name;
  let displayColor = c.avatar_color;
  if (c.type === 'direct') {
    const other = members.find((m) => m.id !== req.user.id);
    if (other) { displayName = other.name; displayColor = other.avatarColor; }
  }

  res.json({
    conversation: {
      id: c.id,
      type: c.type,
      name: displayName,
      avatarColor: displayColor,
      members,
      createdAt: c.created_at,
    }
  });
});

module.exports = router;
