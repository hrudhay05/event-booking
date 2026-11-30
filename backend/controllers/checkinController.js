const Booking = require('../models/Booking');
const AuditLog = require('../models/AuditLog');

const extractToken = (raw) => {
  const trimmed = String(raw || '').trim();
  try {
    const parsed = JSON.parse(trimmed);
    if (parsed?.token) return String(parsed.token).trim();
  } catch {
    // Raw EB-... string
  }
  return trimmed;
};

/**
 * POST /api/tickets/validate (ADMIN & CHECKIN_STAFF)
 * Strictly read-only: never modifies booking or check-in status.
 */
const validateTicket = async (req, res, next) => {
  try {
    const token = extractToken(req.body.qrToken);
    if (!token) {
      return res.status(400).json({ message: 'QR token is required' });
    }

    const booking = await Booking.findOne({ qrToken: token })
      .populate('user', 'username fullName email')
      .populate('event', 'title venue city date showtime')
      .populate('checkedInBy', 'username fullName email')
      .lean();

    if (!booking) {
      return res.status(200).json({
        validationStatus: 'INVALID TICKET',
        isValid: false,
        canCheckIn: false,
        booking: null
      });
    }

    let validationStatus = 'VALID TICKET';
    let isValid = true;
    let canCheckIn = true;

    if (booking.status === 'cancelled' || booking.status === 'refunded') {
      validationStatus = 'CANCELLED TICKET';
      isValid = false;
      canCheckIn = false;
    } else if (booking.paymentStatus !== 'paid' || booking.status !== 'confirmed') {
      validationStatus = 'PAYMENT NOT COMPLETED';
      isValid = false;
      canCheckIn = false;
    } else if (booking.isCheckedIn) {
      validationStatus = 'ALREADY CHECKED IN';
      isValid = true;
      canCheckIn = false;
    }

    res.status(200).json({
      validationStatus,
      isValid,
      canCheckIn,
      booking
    });
  } catch (error) {
    next(error);
  }
};

/**
 * POST /api/checkin/confirm (CHECKIN_STAFF ONLY — Admin is strictly forbidden)
 * Atomically marks a valid paid ticket as checked in once.
 */
const confirmCheckIn = async (req, res, next) => {
  try {
    const token = extractToken(req.body.qrToken);
    if (!token) {
      return res.status(400).json({ message: 'QR token is required' });
    }

    const booking = await Booking.findOneAndUpdate(
      {
        qrToken: token,
        status: 'confirmed',
        paymentStatus: 'paid',
        isCheckedIn: false
      },
      {
        $set: {
          isCheckedIn: true,
          checkedInAt: new Date(),
          checkedInBy: req.user._id
        }
      },
      { new: true }
    )
      .populate('user', 'username fullName email')
      .populate('event', 'title venue city date showtime')
      .populate('checkedInBy', 'username fullName email');

    if (!booking) {
      const existing = await Booking.findOne({ qrToken: token }).lean();
      if (!existing) {
        return res.status(404).json({ message: 'INVALID TICKET: Ticket not found' });
      }
      if (existing.status === 'cancelled' || existing.status === 'refunded') {
        return res.status(400).json({ message: 'CANCELLED TICKET: Cannot check in a cancelled ticket' });
      }
      if (existing.paymentStatus !== 'paid' || existing.status !== 'confirmed') {
        return res.status(400).json({ message: 'PAYMENT NOT COMPLETED: Ticket is unpaid' });
      }
      if (existing.isCheckedIn) {
        return res.status(409).json({
          message: `ALREADY CHECKED IN at ${new Date(existing.checkedInAt).toLocaleString()}`
        });
      }
      return res.status(400).json({ message: 'Ticket cannot be checked in' });
    }

    await AuditLog.create({
      admin: req.user._id,
      action: 'CHECKIN_CONFIRM',
      targetType: 'Booking',
      targetId: String(booking._id),
      details: `Checked in ${booking.qrToken} for event ${booking.event?._id}`,
      ip: req.ip || ''
    }).catch(() => {});

    res.status(200).json({
      message: 'Check-in confirmed successfully',
      booking
    });
  } catch (error) {
    next(error);
  }
};

/**
 * GET /api/checkin/history (ADMIN & CHECKIN_STAFF)
 * Returns recent check-ins and staff check-in stats.
 */
const getCheckInHistory = async (req, res, next) => {
  try {
    const history = await Booking.find({ isCheckedIn: true })
      .populate('user', 'username fullName email')
      .populate('event', 'title venue city date')
      .populate('checkedInBy', 'username fullName email')
      .sort({ checkedInAt: -1 })
      .limit(50)
      .lean();

    const myCheckIns = history.filter(
      (b) => b.checkedInBy && String(b.checkedInBy._id) === String(req.user._id)
    ).length;

    res.status(200).json({
      history,
      stats: {
        totalCheckedIn: history.length,
        myCheckIns
      }
    });
  } catch (error) {
    next(error);
  }
};

module.exports = { validateTicket, confirmCheckIn, getCheckInHistory };
