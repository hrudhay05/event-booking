const express = require('express');
const {
  validateTicket,
  confirmCheckIn,
  getCheckInHistory
} = require('../controllers/checkinController');
const { protect, authorizeRoles } = require('../middleware/auth');

const router = express.Router();

// Read-only validation: ADMIN and CHECKIN_STAFF
router.post('/tickets/validate', protect, authorizeRoles('admin', 'checkin_staff'), validateTicket);

// Official check-in execution: CHECKIN_STAFF ONLY (ADMIN strictly blocked)
router.post('/checkin/confirm', protect, authorizeRoles('checkin_staff'), confirmCheckIn);

// Check-in history: ADMIN and CHECKIN_STAFF
router.get('/checkin/history', protect, authorizeRoles('admin', 'checkin_staff'), getCheckInHistory);

module.exports = router;
