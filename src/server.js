const express = require('express');
const cors = require('cors');
const http = require('http');
const path = require('path');
const fs = require('fs');
const { setupWebSocket } = require('./services/ws');
const { authRequired } = require('./middleware/auth');

const usersRoutes = require('./routes/users');
const conversationsRoutes = require('./routes/conversations');
const messagesRoutes = require('./routes/messages');

const app = express();
app.use(cors());
app.use(express.json({ limit: '2mb' }));

app.get('/', (req, res) => {
  // If the Flutter web build exists, serve it; otherwise show API info.
  const webIndex = path.join(__dirname, '..', 'public', 'index.html');
  if (fs.existsSync(webIndex)) {
    return res.sendFile(webIndex);
  }
  res.json({ name: 'Direct Messaging API', version: '1.0.0', status: 'running' });
});

app.get('/health', (req, res) => res.json({ status: 'ok', time: Date.now() }));

app.use('/api/auth', usersRoutes);
app.use('/api/users', authRequired, usersRoutes);
app.use('/api/conversations', authRequired, conversationsRoutes);
app.use('/api/messages', authRequired, messagesRoutes);

// Serve the Flutter web build (if present) so the frontend and API share one origin.
const webDir = path.join(__dirname, '..', 'public');
if (fs.existsSync(webDir)) {
  app.use(express.static(webDir));
  // SPA fallback: any non-API, non-file route returns index.html
  app.get(/^\/(?!api|health|ws).*/, (req, res, next) => {
    const file = path.join(webDir, req.path);
    if (fs.existsSync(file) && fs.statSync(file).isFile()) {
      return res.sendFile(file);
    }
    res.sendFile(path.join(webDir, 'index.html'));
  });
}

// 404 for unmatched API routes
app.use('/api/*', (req, res) => res.status(404).json({ error: 'Not found' }));

// error handler
app.use((err, req, res, next) => {
  console.error('Server error:', err);
  res.status(500).json({ error: 'Internal server error' });
});

const PORT = process.env.PORT || 3000;
const server = http.createServer(app);
setupWebSocket(server);

server.listen(PORT, '0.0.0.0', () => {
  console.log(`\n  ╔══════════════════════════════════════╗`);
  console.log(`  ║  Direct Messaging Backend Running    ║`);
  console.log(`  ║  REST:   http://0.0.0.0:${PORT}/api       ║`);
  console.log(`  ║  WebSocket: ws://0.0.0.0:${PORT}/ws      ║`);
  console.log(`  ╚══════════════════════════════════════╝\n`);
});

module.exports = app;
