const http = require('http');
const assert = require('assert');
const dotenv = require('dotenv');
const mongoose = require('mongoose');

dotenv.config({ path: require('path').join(__dirname, '..', '.env') });

const express = require('express');
const cors = require('cors');
const cookieParser = require('cookie-parser');
const connectDB = require('../config/db');
const authRoutes = require('../routes/authRoutes');
const eventRoutes = require('../routes/eventRoutes');
const bookingRoutes = require('../routes/bookingRoutes');
const adminRoutes = require('../routes/adminRoutes');
const userRoutes = require('../routes/userRoutes');
const checkinRoutes = require('../routes/checkinRoutes');
const { razorpayWebhook } = require('../controllers/bookingController');
const { securityHeaders, sanitizeInputs } = require('../middleware/security');

const buildTestApp = () => {
  const app = express();
  app.disable('x-powered-by');
  app.use(securityHeaders);
  app.use(cors({ origin: true, credentials: true }));
  app.use(express.json({ limit: '100kb' }));
  app.use(cookieParser());
  app.use(sanitizeInputs);

  app.use('/api/auth', authRoutes);
  app.use('/api/events', eventRoutes);
  app.use('/api/bookings', bookingRoutes);
  app.use('/api/admin', adminRoutes);
  app.use('/api/user', userRoutes);
  app.use('/api', checkinRoutes);
  app.post('/api/payments/webhook', razorpayWebhook);
  app.get('/api/health', (_req, res) => res.status(200).json({ status: 'ok' }));
  app.use((err, _req, res, _next) => {
    res.status(err.statusCode || 500).json({ message: err.message });
  });
  return app;
};

const reqJson = async (baseUrl, path, { method = 'GET', body, token } = {}) => {
  const headers = { 'Content-Type': 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(`${baseUrl}${path}`, {
    method,
    headers,
    body: body ? JSON.stringify(body) : undefined
  });
  const data = await res.json().catch(() => ({}));
  return { status: res.status, headers: res.headers, data };
};

const run = async () => {
  await connectDB();
  const app = buildTestApp();
  const server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  const baseUrl = `http://127.0.0.1:${port}`;

  const results = [];
  const pass = (name) => {
    results.push(`PASS: ${name}`);
    console.log(`PASS: ${name}`);
  };

  try {
    // 1. Health & Security Headers
    const health = await reqJson(baseUrl, '/api/health');
    assert.strictEqual(health.status, 200);
    assert.strictEqual(health.headers.get('x-content-type-options'), 'nosniff');
    assert.strictEqual(health.headers.get('x-frame-options'), 'DENY');
    pass('Health check & Security headers');

    // 2. Auth & RBAC enforcement
    const unauthAdmin = await reqJson(baseUrl, '/api/admin/overview');
    assert.strictEqual(unauthAdmin.status, 401);
    const nosqlLogin = await reqJson(baseUrl, '/api/auth/login', {
      method: 'POST',
      body: { email: { $gt: '' }, password: 'password123' }
    });
    assert.strictEqual(nosqlLogin.status, 400);
    pass('Unauthenticated block & NoSQL operator sanitization');

    // 3. Register new test user & Login
    const uniq = Date.now();
    const reg = await reqJson(baseUrl, '/api/auth/register', {
      method: 'POST',
      body: { username: `e2e_${uniq}`, email: `e2e_${uniq}@test.com`, password: 'password123' }
    });
    assert.strictEqual(reg.status, 201);
    const userToken = reg.data.token;
    const userId = reg.data.user.id;
    assert(userToken, 'User JWT issued');

    // Regular user blocked from admin
    const userAsAdmin = await reqJson(baseUrl, '/api/admin/overview', { token: userToken });
    assert.strictEqual(userAsAdmin.status, 403);
    pass('User registration & RBAC 403 guard');

    // 4. User profile update & support ticket
    const profUpd = await reqJson(baseUrl, '/api/user/profile', {
      method: 'PUT',
      token: userToken,
      body: { fullName: 'E2E Tester', phone: '9999999999' }
    });
    assert.strictEqual(profUpd.status, 200);
    assert.strictEqual(profUpd.data.user.fullName, 'E2E Tester');
    pass('User profile update');

    // 5. Admin Login & Overview
    const adminLogin = await reqJson(baseUrl, '/api/auth/login', {
      method: 'POST',
      body: { email: 'admin@eventbook.com', password: 'password123' }
    });
    assert.strictEqual(adminLogin.status, 200);
    const adminToken = adminLogin.data.token;

    const overview = await reqJson(baseUrl, '/api/admin/overview', { token: adminToken });
    assert.strictEqual(overview.status, 200);
    assert(typeof overview.data.stats.totalRevenue === 'number');
    pass('Admin login & Overview analytics');

    // 6. Admin Promo Card CRUD
    const cardCreate = await reqJson(baseUrl, '/api/admin/promo-cards', {
      method: 'POST',
      token: adminToken,
      body: { title: 'E2E Banner', imageUrl: 'https://example.com/banner.jpg', isActive: true }
    });
    assert.strictEqual(cardCreate.status, 201);
    const cardId = cardCreate.data.card._id;
    const publicCards = await reqJson(baseUrl, '/api/events/promo-cards');
    assert(publicCards.data.cards.some((c) => c._id === cardId));
    const cardDel = await reqJson(baseUrl, `/api/admin/promo-cards/${cardId}`, {
      method: 'DELETE',
      token: adminToken
    });
    assert.strictEqual(cardDel.status, 200);
    pass('Admin Promo Card CRUD & public sync');

    // 7. Admin Event Create (Seated) + Concurrent Seat Lock Race Test
    const evCreate = await reqJson(baseUrl, '/api/events', {
      method: 'POST',
      token: adminToken,
      body: {
        title: `E2E Event ${uniq}`,
        description: 'Concurrency test event',
        category: 'Concert',
        bookingType: 'seated',
        venue: 'Test Arena',
        city: 'Bengaluru',
        date: new Date(Date.now() + 86400000).toISOString(),
        rows: 1,
        cols: 2
      }
    });
    assert.strictEqual(evCreate.status, 201);
    const testEvent = evCreate.data.event;
    const seatId = testEvent.seats[0]._id;

    // Two different users try to lock the exact same seat simultaneously
    const [lockUser, lockAdmin] = await Promise.all([
      reqJson(baseUrl, `/api/events/${testEvent._id}/lock`, {
        method: 'POST',
        token: userToken,
        body: { seatIds: [seatId] }
      }),
      reqJson(baseUrl, `/api/events/${testEvent._id}/lock`, {
        method: 'POST',
        token: adminToken,
        body: { seatIds: [seatId] }
      })
    ]);

    const statuses = [lockUser.status, lockAdmin.status].sort();
    assert.deepStrictEqual(statuses, [200, 409]);
    const winnerToken = lockUser.status === 200 ? userToken : adminToken;
    pass('Concurrent seat lock race test (1 wins 200, 1 rejected 409)');

    // 8. Order Creation, Demo Payment, QR Check-In (1st pass, 2nd 409) & Cancellation
    const orderRes = await reqJson(baseUrl, '/api/bookings/create-order', {
      method: 'POST',
      token: winnerToken,
      body: { eventId: testEvent._id, seatIds: [seatId] }
    });
    assert.strictEqual(orderRes.status, 201);

    const crypto = require('crypto');
    const payId = `pay_demo_e2e_${uniq}`;
    const verifyBody = orderRes.data.demoMode
      ? { razorpay_order_id: orderRes.data.order.id, razorpay_payment_id: payId, demoMode: true }
      : {
          razorpay_order_id: orderRes.data.order.id,
          razorpay_payment_id: payId,
          razorpay_signature: crypto
            .createHmac('sha256', process.env.RAZORPAY_KEY_SECRET)
            .update(`${orderRes.data.order.id}|${payId}`)
            .digest('hex')
        };

    const verifyRes = await reqJson(baseUrl, '/api/bookings/verify-payment', {
      method: 'POST',
      token: winnerToken,
      body: verifyBody
    });
    assert.strictEqual(verifyRes.status, 200);
    const booking = verifyRes.data.booking;
    assert(booking.qrToken, 'QR token generated');

    const staffLogin = await reqJson(baseUrl, '/api/auth/login', {
      method: 'POST',
      body: { email: 'staff@eventbook.com', password: 'password123' }
    });
    assert.strictEqual(staffLogin.status, 200);
    const staffToken = staffLogin.data.token;

    // Staff blocked from admin routes
    const staffAsAdmin = await reqJson(baseUrl, '/api/admin/overview', { token: staffToken });
    assert.strictEqual(staffAsAdmin.status, 403);

    // User blocked from validate & checkin
    const userValidate = await reqJson(baseUrl, '/api/tickets/validate', {
      method: 'POST',
      token: userToken,
      body: { qrToken: booking.qrToken }
    });
    assert.strictEqual(userValidate.status, 403);

    // Admin can validate (read-only)
    const adminValidate = await reqJson(baseUrl, '/api/tickets/validate', {
      method: 'POST',
      token: adminToken,
      body: { qrToken: booking.qrToken }
    });
    assert.strictEqual(adminValidate.status, 200);
    assert.strictEqual(adminValidate.data.validationStatus, 'VALID TICKET');
    assert.strictEqual(adminValidate.data.booking.isCheckedIn, false);

    // Admin strictly blocked from check-in execution
    const adminCheckIn1 = await reqJson(baseUrl, '/api/checkin/confirm', {
      method: 'POST',
      token: adminToken,
      body: { qrToken: booking.qrToken }
    });
    assert.strictEqual(adminCheckIn1.status, 403);

    const adminCheckIn2 = await reqJson(baseUrl, '/api/bookings/check-in', {
      method: 'POST',
      token: adminToken,
      body: { qrToken: booking.qrToken }
    });
    assert.strictEqual(adminCheckIn2.status, 403);

    // Check-In Staff can validate and confirm check-in once
    const checkIn1 = await reqJson(baseUrl, '/api/checkin/confirm', {
      method: 'POST',
      token: staffToken,
      body: { qrToken: booking.qrToken }
    });
    assert.strictEqual(checkIn1.status, 200);

    const checkIn2 = await reqJson(baseUrl, '/api/checkin/confirm', {
      method: 'POST',
      token: staffToken,
      body: { qrToken: booking.qrToken }
    });
    assert.strictEqual(checkIn2.status, 409);

    const cancelRes = await reqJson(baseUrl, `/api/bookings/${booking._id}/cancel`, {
      method: 'POST',
      token: winnerToken
    });
    assert.strictEqual(cancelRes.status, 200);
    pass('Role separation (Admin validate-only, Staff check-in, Duplicate 409) & Cancel');

    // 9. Webhook Signature Validation
    const badWebhook = await reqJson(baseUrl, '/api/payments/webhook', {
      method: 'POST',
      body: { event: 'payment.captured' }
    });
    assert.strictEqual(badWebhook.status, 400);
    pass('Invalid Razorpay webhook signature rejected (400)');

    // Cleanup test records
    const User = require('../models/User');
    const Event = require('../models/Event');
    const Booking = require('../models/Booking');
    const Notification = require('../models/Notification');
    const AuditLog = require('../models/AuditLog');

    await Booking.deleteMany({ event: testEvent._id });
    await Event.findByIdAndDelete(testEvent._id);
    await User.findByIdAndDelete(userId);
    await Notification.deleteMany({ user: userId });
    await AuditLog.deleteMany({ targetId: { $in: [String(cardId)] } });

    console.log(`\nALL ${results.length} E2E TESTS PASSED!`);
  } finally {
    server.close();
    await mongoose.disconnect();
  }
};

run().catch((err) => {
  console.error('E2E TEST FAILED:', err);
  process.exit(1);
});
