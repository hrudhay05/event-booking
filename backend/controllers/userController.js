const User = require('../models/User');
const Booking = require('../models/Booking');
const PromoCode = require('../models/PromoCode');
const Notification = require('../models/Notification');
const SupportTicket = require('../models/SupportTicket');

// GET /api/user/profile
const getProfile = async (req, res, next) => {
  try {
    const user = await User.findById(req.user._id)
      .populate('wishlist', 'title category venue city date imageUrl bookingType ticketPrice')
      .lean();
    res.status(200).json({ user });
  } catch (error) {
    next(error);
  }
};

// PUT /api/user/profile
const updateProfile = async (req, res, next) => {
  try {
    const { fullName, phone, avatarUrl, username } = req.body;
    const updates = {};
    if (fullName !== undefined) updates.fullName = fullName.trim();
    if (phone !== undefined) updates.phone = phone.trim();
    if (avatarUrl !== undefined) updates.avatarUrl = avatarUrl.trim();
    if (username !== undefined && username.trim().length >= 3) {
      updates.username = username.trim();
    }

    const user = await User.findByIdAndUpdate(req.user._id, updates, {
      new: true,
      runValidators: true
    }).populate('wishlist', 'title category venue city date imageUrl');

    res.status(200).json({ message: 'Profile updated', user });
  } catch (error) {
    next(error);
  }
};

// PUT /api/user/password
const changePassword = async (req, res, next) => {
  try {
    const { currentPassword, newPassword } = req.body;
    if (!currentPassword || !newPassword || newPassword.length < 6) {
      return res.status(400).json({ message: 'Current password and new password (min 6 chars) are required' });
    }

    const user = await User.findById(req.user._id).select('+password');
    if (!(await user.comparePassword(currentPassword))) {
      return res.status(401).json({ message: 'Current password is incorrect' });
    }

    user.password = newPassword;
    await user.save();
    res.status(200).json({ message: 'Password updated successfully' });
  } catch (error) {
    next(error);
  }
};

// POST /api/user/wishlist/:eventId
const toggleWishlist = async (req, res, next) => {
  try {
    const { eventId } = req.params;
    const user = await User.findById(req.user._id);
    const exists = user.wishlist.some((id) => String(id) === String(eventId));

    if (exists) {
      user.wishlist = user.wishlist.filter((id) => String(id) !== String(eventId));
    } else {
      user.wishlist.push(eventId);
    }

    await user.save();
    await user.populate('wishlist', 'title category venue city date imageUrl');
    res.status(200).json({
      saved: !exists,
      wishlist: user.wishlist,
      message: exists ? 'Removed from wishlist' : 'Added to wishlist'
    });
  } catch (error) {
    next(error);
  }
};

// GET /api/user/offers
const getAvailableOffers = async (_req, res, next) => {
  try {
    const now = new Date();
    const offers = await PromoCode.find({
      isActive: true,
      expiresAt: { $gt: now },
      $expr: { $lt: ['$usedCount', '$maxUses'] }
    })
      .sort({ expiresAt: 1 })
      .lean();

    res.status(200).json({ offers });
  } catch (error) {
    next(error);
  }
};

// GET /api/user/notifications
const getNotifications = async (req, res, next) => {
  try {
    // Auto-generate event reminders for confirmed bookings happening within 24 hours
    const now = new Date();
    const next24h = new Date(now.getTime() + 24 * 60 * 60 * 1000);
    const upcoming = await Booking.find({ user: req.user._id, status: 'confirmed' })
      .populate('event', 'title date venue')
      .lean();

    for (const b of upcoming) {
      if (b.event?.date && new Date(b.event.date) >= now && new Date(b.event.date) <= next24h) {
        const reminderTitle = `Reminder: ${b.event.title}`;
        const exists = await Notification.exists({ user: req.user._id, title: reminderTitle, type: 'reminder' });
        if (!exists) {
          await Notification.create({
            user: req.user._id,
            title: reminderTitle,
            message: `Your event at ${b.event.venue} starts ${new Date(b.event.date).toLocaleString()}.`,
            type: 'reminder'
          });
        }
      }
    }

    const notifications = await Notification.find({
      $or: [{ user: req.user._id }, { user: null }]
    })
      .sort({ createdAt: -1 })
      .limit(30)
      .lean();

    res.status(200).json({ notifications });
  } catch (error) {
    next(error);
  }
};

// PATCH /api/user/notifications/read-all
const markAllNotificationsRead = async (req, res, next) => {
  try {
    await Notification.updateMany(
      { $or: [{ user: req.user._id }, { user: null }], isRead: false },
      { isRead: true }
    );
    res.status(200).json({ ok: true });
  } catch (error) {
    next(error);
  }
};

// PATCH /api/user/notifications/:id/read
const markNotificationRead = async (req, res, next) => {
  try {
    await Notification.findOneAndUpdate(
      { _id: req.params.id, $or: [{ user: req.user._id }, { user: null }] },
      { isRead: true }
    );
    res.status(200).json({ ok: true });
  } catch (error) {
    next(error);
  }
};

// GET /api/user/support
const getMySupportTickets = async (req, res, next) => {
  try {
    const tickets = await SupportTicket.find({ user: req.user._id })
      .sort({ createdAt: -1 })
      .lean();
    res.status(200).json({ tickets });
  } catch (error) {
    next(error);
  }
};

// POST /api/user/support
const createSupportTicket = async (req, res, next) => {
  try {
    const { subject, message } = req.body;
    if (!subject || !message) {
      return res.status(400).json({ message: 'Subject and message are required' });
    }
    const ticket = await SupportTicket.create({
      user: req.user._id,
      subject,
      message
    });
    res.status(201).json({ ticket, message: 'Support ticket submitted' });
  } catch (error) {
    next(error);
  }
};

module.exports = {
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
};
