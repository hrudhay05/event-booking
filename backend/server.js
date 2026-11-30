const http = require('http');
const express = require('express');
const cors = require('cors');
const cookieParser = require('cookie-parser');
const dotenv = require('dotenv');
const { Server } = require('socket.io');
const connectDB = require('./config/db');
const authRoutes = require('./routes/authRoutes');
const eventRoutes = require('./routes/eventRoutes');
const bookingRoutes = require('./routes/bookingRoutes');
const adminRoutes = require('./routes/adminRoutes');
const userRoutes = require('./routes/userRoutes');
const checkinRoutes = require('./routes/checkinRoutes');
const { razorpayWebhook } = require('./controllers/bookingController');
const { securityHeaders, sanitizeInputs } = require('./middleware/security');
const { startSeatLockCleaner } = require('./utils/seatLockCleaner');
const { enterWaitingRoom, leaveWaitingRoom, leaveAllWaitingRooms } = require('./utils/waitingRoom');

dotenv.config();

const app = express();
app.disable('x-powered-by');
app.use(securityHeaders);
const server = http.createServer(app);

// Trust reverse proxy (required for secure cookies on Render & Railway)
app.set('trust proxy', 1);

const allowedOrigins = (process.env.CLIENT_URL || 'http://localhost:3000')
  .split(',')
  .map((origin) => origin.trim())
  .filter(Boolean);

const corsOptions = {
  origin: (origin, callback) => {
    // Allow non-browser requests (e.g. curl, Postman, health checks) or allowed origins
    if (!origin || allowedOrigins.includes(origin)) {
      return callback(null, true);
    }
    return callback(new Error(`CORS blocked for origin: ${origin}`));
  },
  credentials: true
};

app.use(cors(corsOptions));

// Capture raw body for Razorpay webhook signature verification
app.use(
  express.json({
    limit: '100kb',
    verify: (req, _res, buf) => {
      if (req.originalUrl === '/api/payments/webhook') {
        req.rawBody = buf.toString('utf8');
      }
    }
  })
);
app.use(cookieParser());
app.use(sanitizeInputs);

// Socket.IO setup for real-time seat updates
const io = new Server(server, {
  cors: corsOptions
});

app.set('io', io);

io.on('connection', (socket) => {
  socket.on('join-user', (userId) => {
    if (userId) {
      socket.join(`user:${userId}`);
    }
  });

  socket.on('join-event', (eventId) => {
    if (eventId) {
      socket.join(`event:${eventId}`);
      enterWaitingRoom(io, eventId, socket.id);
    }
  });

  socket.on('leave-event', (eventId) => {
    if (eventId) {
      socket.leave(`event:${eventId}`);
      leaveWaitingRoom(io, eventId, socket.id);
    }
  });

  socket.on('disconnect', () => {
    leaveAllWaitingRooms(io, socket.id);
  });
});

// API Routes
app.use('/api/auth', authRoutes);
app.use('/api/events', eventRoutes);
app.use('/api/bookings', bookingRoutes);
app.use('/api/admin', adminRoutes);
app.use('/api/user', userRoutes);
app.use('/api', checkinRoutes);
app.post('/api/payments/webhook', razorpayWebhook);

// Health check endpoint for Render & Railway
app.get('/api/health', (_req, res) => {
  res.status(200).json({
    status: 'ok',
    uptime: process.uptime(),
    timestamp: new Date().toISOString()
  });
});

// 404 handler
app.use((req, res) => {
  res.status(404).json({ message: `Route not found: ${req.originalUrl}` });
});

// Global error handler
app.use((err, _req, res, _next) => {
  const statusCode = err.statusCode || 500;
  res.status(statusCode).json({
    message: err.message || 'Internal Server Error'
  });
});

const PORT = process.env.PORT || 5000;

connectDB().then(() => {
  startSeatLockCleaner(io);
  server.listen(PORT, () => {
    console.log(`Server running on port ${PORT}`);
  });
});

module.exports = { app, server, io };
