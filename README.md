# EventBook — Real-Time Event & Ticket Booking Platform

A full-stack, BookMyShow-inspired event & ticket booking platform built with **Node.js, Express, MongoDB Atlas, Socket.IO, Razorpay**, and **React 18 (Class + Functional Components) PWA**.

---

## Completed Features

### Booking & Real-Time Concurrency
- **Dual Ticket Modes**:
  - **Seat-Based Booking**: Interactive theater/concert seat map (`VIP`, `Premium`, `Regular`), 5-minute atomic seat locks, automatic lock-expiry cleanup (`seatLockCleaner.js`), and real-time `Socket.IO` sync.
  - **General Admission**: Quantity-based tickets (`1–6`) with atomic `$inc` inventory updates and live `Socket.IO` availability sync.
- **Anti-Scalping & Concurrency**: Max 6 seats/tickets per user per event, atomic `findOneAndUpdate` locking (zero double-booking), and rate limiting (`authLimiter`, `bookingLimiter`).
- **Razorpay Payments & Refunds**: Server-side order creation, HMAC-SHA256 verification, idempotent webhooks (`payment.captured`, `order.paid`, `payment.failed`, `refund.processed`), automatic Razorpay refunds on cancellation, gateway-verified Payment Reconciliation, and local Demo Payment Mode fallback.
- **Digital QR Tickets**: Unique QR code generation, Print / Save PDF boarding pass, and `.ics` calendar export.

### User Dashboard (`/my-tickets` & `/dashboard`)
- **My Bookings**: Upcoming, Previous, and Cancelled/Refunded tabs with QR tickets and cancellation/refund.
- **My Payments**: Transaction ID, booking reference, method, amount, payment status, and refund tracking.
- **Wishlist & Offers**: Save favorite events and view/copy active promo codes.
- **In-App Notifications**: Live Notification Bell (Socket.IO) for booking confirmations, payment failures, refunds, waitlist alerts, 24h event reminders, promo alerts, and admin announcements *(Email sending disabled as requested)*.
- **Profile & Support**: Edit profile, change password, submit support tickets, and track admin replies.

### Admin Control Center (`/admin`)
- **Overview & Analytics**: Real-DB metrics (Daily/Weekly/Monthly/Annual revenue, 7-day chart, payment success & cancellation rates, user growth, popular events, date-range filters, CSV/Excel export).
- **Promo Cards CRUD**: Create, edit, delete, schedule, reorder, and live-preview promotional banners reflected on `HomePage`.
- **Events, Bookings & Payments**: Full Event CRUD, booking search/filters, gateway-verified payment reconciliation, and refunds.
- **Users, Coupons, Check-In & Logs**: User search/activation/role toggle, Coupon CRUD (with per-user limits), Camera QR Scanner (`html5-qrcode`) + one-time check-in, Support replies, Announcements, and Audit Logs.

### UI/UX & PWA
- Light/Dark theme toggle, shimmer loading skeletons, popup toast notifications, mobile PWA bottom navigation, and network-first Service Worker (`sw.js`).

---

## Database Architecture (10 MongoDB Collections)
- `User` (`role`, profile fields, `isActive`, `wishlist` refs)
- `Event` (`bookingType`, `seats[]` subdocuments, `totalTickets`, `availableTickets`, `showtime`, `isFeatured`)
- `Booking` (`seats[]`, `quantity`, `paymentStatus`, `razorpayOrderId`, `razorpayPaymentId`, `refundId`, `refundAmount`, `qrToken`, `isCheckedIn`)
- `PromoCode` (`discountType`, `discountValue`, `maxDiscount`, `minOrderAmount`, `maxUses`, `maxUsesPerUser`, `expiresAt`)
- `PromoCard` (`title`, `description`, `imageUrl`, `redirectUrl`, `startDate`, `expiryDate`, `displayOrder`, `isActive`)
- `Notification`, `Review`, `SupportTicket`, `Waitlist`, `AuditLog`

---

## API Endpoints

### Auth (`/api/auth`)
- `POST /register`, `POST /login`, `POST /logout`, `GET /me`
- Paused Email OTP routes (gated by `ENABLE_EMAIL_OTP=true`): `POST /verify-otp`, `POST /forgot-password`, `POST /reset-password`

### Events (`/api/events`)
- `GET /` (search & filters), `GET /promo-cards`, `GET /:id`
- `GET /:id/reviews`, `POST /:id/reviews` (verified attendees)
- `POST /:id/lock`, `POST /:id/release`
- Admin: `POST /`, `PUT /:id`, `DELETE /:id`, `GET /:id/attendees`

### Bookings & Payments (`/api/bookings`, `/api/payments`)
- `GET /offers`, `POST /promo/validate`, `POST /create-order`, `POST /verify-payment`, `POST /payment-failed`
- `GET /my`, `POST /:id/cancel`, `POST /waitlist/:eventId`
- Webhook: `POST /api/payments/webhook`
- Admin: `POST /check-in`, `GET /analytics`, `GET /promo`, `POST /promo`

### User (`/api/user`) & Admin (`/api/admin`)
- User: `GET/PUT /profile`, `PUT /password`, `POST /wishlist/:eventId`, `GET /offers`, `GET /notifications`, `PATCH /notifications/:id/read`, `PATCH /notifications/read-all`, `GET/POST /support`
- Admin: `GET /overview`, `GET/POST/PUT/DELETE /promo-cards`, `GET /events`, `GET /bookings`, `POST /bookings/:id/reconcile`, `GET/PATCH /users`, `GET /users/:id`, `PUT/DELETE /promos/:id`, `GET/PUT /support`, `POST /announcements`, `GET /audit-logs`
- Health: `GET /api/health`

---

## Environment Variables

### `backend/.env`
```env
PORT=5000
MONGO_URI=mongodb+srv://<username>:<password>@<cluster>/event_booking?retryWrites=true&w=majority
JWT_SECRET=replace_with_a_strong_random_secret
CLIENT_URL=http://localhost:3000
ENABLE_EMAIL_OTP=false
RAZORPAY_KEY_ID=rzp_test_replace_me
RAZORPAY_KEY_SECRET=replace_me
RAZORPAY_WEBHOOK_SECRET=replace_me
```

### `frontend/.env`
```env
VITE_API_URL=http://localhost:5000
```

---

## Installation & Running Locally
```powershell
# 1. Backend
cd backend
npm install
npm run seed
npm start        # or npm run dev

# 2. Frontend
cd frontend
npm install
npm run dev
```
Open `http://localhost:3000`.
- Demo Admin: `admin@eventbook.com` / `password123`
- Demo User: `user@eventbook.com` / `password123`

---

## Deployment (Render & Railway)
1. **Backend Web Service (`backend/`)**:
   - Build: `npm install` | Start: `npm start`
   - Set `NODE_ENV=production`, `MONGO_URI`, `JWT_SECRET`, `CLIENT_URL` (your deployed frontend URL), `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET`.
   - Health check path: `/api/health`.
2. **Frontend Static Site (`frontend/`)**:
   - Build: `npm install && npm run build` | Publish directory: `dist`
   - Set `VITE_API_URL` to your deployed backend URL.
   - Add SPA rewrite rule `/* -> /index.html`.

---

## Testing Report
- **Backend E2E Suite** (`cd backend && node tests/e2e.test.js`): **9/9 Passed** (Health & security headers, Auth/RBAC & NoSQL sanitization, Registration/Profile, Admin Overview, Promo Card CRUD, Concurrent Seat-Lock Race Test `[200, 409]`, Order + HMAC Payment + QR Check-In + Duplicate Check-In Block `409` + Cancel, Invalid Webhook Rejection `400`).
- **Frontend Production Build** (`cd frontend && npm run build`): **Passed** (`vite build` compiled cleanly).

## Remaining Optional External Integrations
- **SMS Provider** (e.g., Twilio / MSG91) if you want SMS alerts in addition to in-app notifications.
- **Email OTP** (ready in `authController.js`—set `ENABLE_EMAIL_OTP=true` and SMTP credentials in `.env` whenever you want to enable it).
