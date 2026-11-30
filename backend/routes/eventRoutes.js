const express = require('express');
const {
  getEvents,
  getEventById,
  createEvent,
  updateEvent,
  deleteEvent,
  lockSeats,
  releaseSeats,
  getEventAttendees,
  getActivePromoCards,
  getEventReviews,
  createEventReview
} = require('../controllers/eventController');
const { protect, adminOnly } = require('../middleware/auth');
const { bookingLimiter } = require('../middleware/rateLimiter');

const router = express.Router();

router.get('/', getEvents);
router.get('/promo-cards', getActivePromoCards);
router.get('/:id', getEventById);
router.get('/:id/reviews', getEventReviews);
router.post('/:id/reviews', protect, createEventReview);

// Admin event management & attendees
router.post('/', protect, adminOnly, createEvent);
router.put('/:id', protect, adminOnly, updateEvent);
router.delete('/:id', protect, adminOnly, deleteEvent);
router.get('/:id/attendees', protect, adminOnly, getEventAttendees);

// Real-time seat locking
router.post('/:id/lock', protect, bookingLimiter, lockSeats);
router.post('/:id/release', protect, releaseSeats);

module.exports = router;
