const express = require('express');
const {
  getAdminOverview,
  getAdminPromoCards,
  createPromoCard,
  updatePromoCard,
  deletePromoCard,
  getAdminEvents,
  getAdminBookings,
  reconcileBookingPayment,
  getAdminUsers,
  getAdminUserDetails,
  updateAdminUser,
  updatePromoCode,
  deletePromoCode,
  getAdminSupportTickets,
  replySupportTicket,
  sendAnnouncement,
  getAuditLogs
} = require('../controllers/adminController');
const { protect, adminOnly } = require('../middleware/auth');

const router = express.Router();

router.use(protect, adminOnly);

router.get('/overview', getAdminOverview);

router.get('/promo-cards', getAdminPromoCards);
router.post('/promo-cards', createPromoCard);
router.put('/promo-cards/:id', updatePromoCard);
router.delete('/promo-cards/:id', deletePromoCard);

router.get('/events', getAdminEvents);
router.get('/bookings', getAdminBookings);
router.post('/bookings/:id/reconcile', reconcileBookingPayment);

router.get('/users', getAdminUsers);
router.get('/users/:id', getAdminUserDetails);
router.patch('/users/:id', updateAdminUser);

router.put('/promos/:id', updatePromoCode);
router.delete('/promos/:id', deletePromoCode);

router.get('/support', getAdminSupportTickets);
router.put('/support/:id', replySupportTicket);
router.post('/announcements', sendAnnouncement);
router.get('/audit-logs', getAuditLogs);

module.exports = router;
