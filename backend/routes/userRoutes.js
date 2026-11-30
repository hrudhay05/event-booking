const express = require('express');
const {
  getProfile,
  updateProfile,
  changePassword,
  toggleWishlist,
  getAvailableOffers,
  getNotifications,
  markNotificationRead,
  markAllNotificationsRead,
  getMySupportTickets,
  createSupportTicket
} = require('../controllers/userController');
const { protect } = require('../middleware/auth');

const router = express.Router();

router.use(protect);

router.get('/profile', getProfile);
router.put('/profile', updateProfile);
router.put('/password', changePassword);
router.post('/wishlist/:eventId', toggleWishlist);
router.get('/offers', getAvailableOffers);
router.get('/notifications', getNotifications);
router.patch('/notifications/read-all', markAllNotificationsRead);
router.patch('/notifications/:id/read', markNotificationRead);
router.get('/support', getMySupportTickets);
router.post('/support', createSupportTicket);

module.exports = router;
