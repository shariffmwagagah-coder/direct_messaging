const db = require('../models/db');
const bcrypt = require('bcryptjs');
const { v4: uuidv4 } = require('uuid');
const { generateToken } = require('../services/auth');

const AVATAR_COLORS = [
  '#7C3AED', '#EC4899', '#F59E0B', '#10B981', '#3B82F6',
  '#EF4444', '#8B5CF6', '#06B6D4', '#F97316', '#84CC16'
];

function randomColor() {
  return AVATAR_COLORS[Math.floor(Math.random() * AVATAR_COLORS.length)];
}

function publicUser(u) {
  if (!u) return null;
  return {
    id: u.id,
    name: u.name,
    username: u.username,
    email: u.email,
    avatarColor: u.avatar_color,
    bio: u.bio,
    phone: u.phone,
    status: u.status,
    isOnline: !!u.is_online,
    lastSeen: u.last_seen,
    createdAt: u.created_at,
  };
}

const router = require('express').Router();

// Register
router.post('/register', (req, res) => {
  const { name, username, email, password } = req.body || {};
  if (!name || !username || !email || !password) {
    return res.status(400).json({ error: 'All fields are required' });
  }
  if (password.length < 6) {
    return res.status(400).json({ error: 'Password must be at least 6 characters' });
  }
  const existing = db.prepare('SELECT id FROM users WHERE email = ? OR username = ?').get(email, username);
  if (existing) {
    return res.status(409).json({ error: 'Username or email already in use' });
  }
  const id = uuidv4();
  const hash = bcrypt.hashSync(password, 10);
  const now = Date.now();
  const color = randomColor();
  db.prepare(`INSERT INTO users (id, name, username, email, password_hash, avatar_color, created_at)
              VALUES (?, ?, ?, ?, ?, ?, ?)`).run(id, name, username, email, hash, color, now);
  const user = db.prepare('SELECT * FROM users WHERE id = ?').get(id);
  const token = generateToken(user);
  res.status(201).json({ token, user: publicUser(user) });
});

// Login
router.post('/login', (req, res) => {
  const { email, password } = req.body || {};
  if (!email || !password) {
    return res.status(400).json({ error: 'Email and password are required' });
  }
  const user = db.prepare('SELECT * FROM users WHERE email = ?').get(email);
  if (!user || !bcrypt.compareSync(password, user.password_hash)) {
    return res.status(401).json({ error: 'Invalid email or password' });
  }
  db.prepare('UPDATE users SET is_online = 1, last_seen = ? WHERE id = ?').run(Date.now(), user.id);
  const token = generateToken(user);
  res.json({ token, user: publicUser(user) });
});

// Get current user
router.get('/me', (req, res) => {
  const user = db.prepare('SELECT * FROM users WHERE id = ?').get(req.user.id);
  if (!user) return res.status(404).json({ error: 'User not found' });
  res.json({ user: publicUser(user) });
});

// Update profile
router.put('/profile', (req, res) => {
  const { name, bio, phone, status, avatarColor } = req.body || {};
  const user = db.prepare('SELECT * FROM users WHERE id = ?').get(req.user.id);
  if (!user) return res.status(404).json({ error: 'User not found' });
  const updates = [];
  const values = [];
  if (name !== undefined) { updates.push('name = ?'); values.push(name); }
  if (bio !== undefined) { updates.push('bio = ?'); values.push(bio); }
  if (phone !== undefined) { updates.push('phone = ?'); values.push(phone); }
  if (status !== undefined) { updates.push('status = ?'); values.push(status); }
  if (avatarColor !== undefined) { updates.push('avatar_color = ?'); values.push(avatarColor); }
  if (updates.length === 0) return res.json({ user: publicUser(user) });
  values.push(req.user.id);
  db.prepare(`UPDATE users SET ${updates.join(', ')} WHERE id = ?`).run(...values);
  const updated = db.prepare('SELECT * FROM users WHERE id = ?').get(req.user.id);
  res.json({ user: publicUser(updated) });
});

// Search users
router.get('/search', (req, res) => {
  const q = (req.query.q || '').trim();
  if (q.length < 1) return res.json({ users: [] });
  const pattern = `%${q}%`;
  const users = db.prepare(
    `SELECT * FROM users WHERE id != ? AND (name LIKE ? OR username LIKE ? OR email LIKE ?) LIMIT 20`
  ).all(req.user.id, pattern, pattern, pattern);
  res.json({ users: users.map(publicUser) });
});

// Get user by id
router.get('/:id', (req, res) => {
  const user = db.prepare('SELECT * FROM users WHERE id = ?').get(req.params.id);
  if (!user) return res.status(404).json({ error: 'User not found' });
  res.json({ user: publicUser(user) });
});

// Logout
router.post('/logout', (req, res) => {
  db.prepare('UPDATE users SET is_online = 0, last_seen = ? WHERE id = ?').run(Date.now(), req.user.id);
  res.json({ success: true });
});

module.exports = router;
module.exports.publicUser = publicUser;
module.exports.randomColor = randomColor;
