const express = require('express');
const {
  createOrder,
  verifyPayment,
  markPaymentFailed,
  getMyBookings,
  cancelBooking,
  joinWaitlist,
  checkInTicket,
  getAdminAnalytics,
  validatePromoCode,
  createPromoCode,
  getPromoCodes,
  getPublicOffers
} = require('../controllers/bookingController');
const { protect, adminOnly } = require('../middleware/auth');
const { bookingLimiter } = require('../middleware/rateLimiter');

const router = express.Router();

router.get('/offers', getPublicOffers);
router.post('/create-order', protect, bookingLimiter, createOrder);
router.post('/verify-payment', protect, verifyPayment);
router.post('/payment-failed', protect, markPaymentFailed);
router.post('/promo/validate', protect, validatePromoCode);
router.get('/my', protect, getMyBookings);
router.post('/:id/cancel', protect, cancelBooking);
router.post('/waitlist/:eventId', protect, joinWaitlist);

// Admin check-in, analytics & promo codes
router.post('/check-in', protect, adminOnly, checkInTicket);
router.get('/analytics', protect, adminOnly, getAdminAnalytics);
router.post('/promo', protect, adminOnly, createPromoCode);
router.get('/promo', protect, adminOnly, getPromoCodes);

module.exports = router;
