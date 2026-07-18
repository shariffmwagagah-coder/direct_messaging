const db = require('./models/db');
const bcrypt = require('bcryptjs');
const { v4: uuidv4 } = require('uuid');
const { generateToken } = require('./services/auth');

const COLORS = ['#7C3AED', '#EC4899', '#F59E0B', '#10B981', '#3B82F6', '#EF4444', '#8B5CF6', '#06B6D4'];

const SEED_USERS = [
  { name: 'Ava Reynolds', username: 'ava', email: 'ava@ninja.tech', password: 'password123', color: '#7C3AED', bio: 'Product designer ✦ Coffee enthusiast', phone: '+1 415 555 0112', status: 'Available' },
  { name: 'Liam Carter', username: 'liam', email: 'liam@ninja.tech', password: 'password123', color: '#EC4899', bio: 'Building things that matter', phone: '+1 415 555 0148', status: 'At the gym' },
  { name: 'Sophia Chen', username: 'sophia', email: 'sophia@ninja.tech', password: 'password123', color: '#F59E0B', bio: 'Traveler 🌍 Photographer 📷', phone: '+1 628 555 0192', status: 'Busy' },
  { name: 'Noah Patel', username: 'noah', email: 'noah@ninja.tech', password: 'password123', color: '#10B981', bio: 'Software engineer. Coffee dependent.', phone: '+1 510 555 0167', status: 'Available' },
  { name: 'Olivia Brooks', username: 'olivia', email: 'olivia@ninja.tech', password: 'password123', color: '#3B82F6', bio: 'Marketing lead @ Nimbus', phone: '+1 415 555 0123', status: 'In a meeting' },
  { name: 'Ethan Walker', username: 'ethan', email: 'ethan@ninja.tech', password: 'password123', color: '#EF4444', bio: 'Just here for the memes', phone: '+1 917 555 0188', status: 'Offline' },
];

function now() { return Date.now(); }

const userIds = {};
const convIds = [];

function createDirectConversation(u1, u2, messages) {
  const cid = uuidv4();
  convIds.push(cid);
  const color = COLORS[Math.floor(Math.random() * COLORS.length)];
  db.prepare('INSERT INTO conversations (id, type, avatar_color, created_at, created_by) VALUES (?, ?, ?, ?, ?)')
    .run(cid, 'direct', color, now(), u1);
  db.prepare('INSERT INTO conversation_members (conversation_id, user_id, joined_at) VALUES (?, ?, ?)').run(cid, u1, now());
  db.prepare('INSERT INTO conversation_members (conversation_id, user_id, joined_at) VALUES (?, ?, ?)').run(cid, u2, now());

  let base = now() - (messages.length * 60000);
  messages.forEach((m, i) => {
    const mid = uuidv4();
    const t = base + i * 60000 + Math.floor(Math.random() * 30000);
    const senderId = m.me ? u1 : u2;
    db.prepare('INSERT INTO messages (id, conversation_id, sender_id, content, type, status, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)')
      .run(mid, cid, senderId, m.text, 'text', 'read', t);
  });
  return cid;
}

console.log('Seeding database...\n');

// Clear existing
db.prepare('DELETE FROM message_status').run();
db.prepare('DELETE FROM messages').run();
db.prepare('DELETE FROM conversation_members').run();
db.prepare('DELETE FROM conversations').run();
db.prepare('DELETE FROM users').run();

SEED_USERS.forEach((u, i) => {
  const id = uuidv4();
  userIds[u.username] = id;
  const hash = bcrypt.hashSync(u.password, 10);
  db.prepare(`INSERT INTO users (id, name, username, email, password_hash, avatar_color, bio, phone, status, is_online, created_at)
              VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
    .run(id, u.name, u.username, u.email, hash, u.color, u.bio, u.phone, u.status, i < 3 ? 1 : 0, now() - i * 86400000);
});

// Main demo user = ava
const me = userIds['ava'];

// Conversations
createDirectConversation(me, userIds['liam'], [
  { me: false, text: 'Hey Ava! Did you finish the new design mockups?' },
  { me: true, text: 'Almost! Just polishing the messaging screens 🎨' },
  { me: false, text: 'Looking forward to seeing them' },
  { me: true, text: "I'll send them over by EOD" },
  { me: false, text: 'Perfect 🙌' },
  { me: false, text: 'Also, can we sync tomorrow morning?' },
]);

createDirectConversation(me, userIds['sophia'], [
  { me: false, text: 'The trip photos are incredible!! 📸' },
  { me: true, text: 'Thank you! Iceland was unreal' },
  { me: false, text: 'Adding it to my bucket list right now' },
  { me: true, text: 'You should totally go in summer ☀️' },
  { me: false, text: 'Send me your itinerary when you can' },
]);

createDirectConversation(me, userIds['noah'], [
  { me: true, text: 'Pushed the auth refactor to staging' },
  { me: false, text: 'Nice, running the tests now' },
  { me: false, text: 'All green ✅' },
  { me: true, text: 'Awesome, merging to main then' },
]);

createDirectConversation(me, userIds['olivia'], [
  { me: false, text: 'Can you review the campaign brief?' },
  { me: true, text: 'On it! Will get notes back this afternoon' },
  { me: false, text: 'Thank you 🙏' },
]);

createDirectConversation(me, userIds['ethan'], [
  { me: false, text: 'did you see the game last night??' },
  { me: true, text: 'I missed it — no spoilers!' },
  { me: false, text: 'No worries, watching the replay tonight too 😂' },
]);

console.log(`✓ Created ${SEED_USERS.length} users`);
console.log(`✓ Created ${convIds.length} conversations with sample messages`);
console.log(`\n  Demo login (email): ava@ninja.tech`);
console.log(`  Password: password123`);
console.log(`\n  Other demo accounts: liam@ninja.tech, sophia@ninja.tech,`);
console.log(`  noah@ninja.tech, olivia@ninja.tech, ethan@ninja.tech`);
console.log(`  (all use password: password123)\n`);

const token = generateToken({ id: me, username: 'ava', email: 'ava@ninja.tech' });
console.log(`  Ava's token: ${token}\n`);
console.log('Seed complete!');
