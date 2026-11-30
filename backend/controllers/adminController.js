const Razorpay = require('razorpay');
const User = require('../models/User');
const Event = require('../models/Event');
const Booking = require('../models/Booking');
const PromoCard = require('../models/PromoCard');
const PromoCode = require('../models/PromoCode');
const SupportTicket = require('../models/SupportTicket');
const Notification = require('../models/Notification');
const AuditLog = require('../models/AuditLog');
const { confirmBookingByOrderId } = require('./bookingController');

const logAdminAction = async (req, action, targetType, targetId = '', details = '') => {
  try {
    await AuditLog.create({
      admin: req.user._id,
      action,
      targetType,
      targetId: String(targetId),
      details,
      ip: req.ip || ''
    });
  } catch (err) {
    console.error('AuditLog error:', err.message);
  }
};

// GET /api/admin/overview
const getAdminOverview = async (req, res, next) => {
  try {
    const { dateFrom, dateTo } = req.query;
    const now = new Date();
    const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const startOfWeek = new Date(now.getTime() - 6 * 24 * 60 * 60 * 1000);
    const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1);
    const startOfYear = new Date(now.getFullYear(), 0, 1);
    const thirtyDaysAgo = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);

    const bookingFilter = {};
    if (dateFrom || dateTo) {
      bookingFilter.createdAt = {};
      if (dateFrom) bookingFilter.createdAt.$gte = new Date(dateFrom);
      if (dateTo) bookingFilter.createdAt.$lte = new Date(`${dateTo}T23:59:59.999Z`);
    }

    const [
      totalUsers,
      newUsers30d,
      totalEvents,
      allBookings,
      recentRegistrations,
      promoCodes
    ] = await Promise.all([
      User.countDocuments(),
      User.countDocuments({ createdAt: { $gte: thirtyDaysAgo } }),
      Event.countDocuments(),
      Booking.find(bookingFilter)
        .populate('user', 'username email')
        .populate('event', 'title category venue city date')
        .sort({ createdAt: -1 })
        .lean(),
      User.find().select('username email role isActive createdAt').sort({ createdAt: -1 }).limit(6).lean(),
      PromoCode.find().sort({ usedCount: -1 }).limit(10).lean()
    ]);

    const confirmed = allBookings.filter((b) => b.status === 'confirmed');
    const cancelled = allBookings.filter((b) => b.status === 'cancelled');
    const refunded = allBookings.filter((b) => b.status === 'refunded');
    const pendingPayments = allBookings.filter((b) => b.paymentStatus === 'pending' && b.status === 'pending').length;
    const failedPayments = allBookings.filter((b) => b.paymentStatus === 'failed').length;

    const totalRevenue = confirmed.reduce((sum, b) => sum + b.totalAmount, 0);
    const weeklyRevenue = confirmed
      .filter((b) => new Date(b.createdAt) >= startOfWeek)
      .reduce((sum, b) => sum + b.totalAmount, 0);
    const monthlyRevenue = confirmed
      .filter((b) => new Date(b.createdAt) >= startOfMonth)
      .reduce((sum, b) => sum + b.totalAmount, 0);
    const annualRevenue = confirmed
      .filter((b) => new Date(b.createdAt) >= startOfYear)
      .reduce((sum, b) => sum + b.totalAmount, 0);
    const todaysBookings = allBookings.filter((b) => new Date(b.createdAt) >= startOfToday).length;
    const refundAmount = refunded.reduce((sum, b) => sum + (b.refundAmount || b.totalAmount), 0);
    const totalDiscountGiven = confirmed.reduce((sum, b) => sum + (b.discountAmount || 0), 0);

    const paymentSuccessRate =
      allBookings.length > 0 ? Number(((confirmed.length / allBookings.length) * 100).toFixed(1)) : 0;
    const cancellationRate =
      allBookings.length > 0
        ? Number((((cancelled.length + refunded.length) / allBookings.length) * 100).toFixed(1))
        : 0;

    // Popular events
    const eventStats = {};
    for (const b of confirmed) {
      if (!b.event) continue;
      const id = String(b.event._id);
      if (!eventStats[id]) {
        eventStats[id] = { eventId: id, title: b.event.title, bookings: 0, revenue: 0, tickets: 0 };
      }
      eventStats[id].bookings += 1;
      eventStats[id].revenue += b.totalAmount;
      eventStats[id].tickets += b.bookingType === 'general' ? b.quantity || 1 : b.seats?.length || 1;
    }
    const popularEvents = Object.values(eventStats).sort((a, b) => b.revenue - a.revenue).slice(0, 5);

    // Last 7 days revenue & booking trends chart
    const dailyMap = {};
    for (let i = 0; i < 7; i += 1) {
      const d = new Date(startOfWeek.getTime() + i * 24 * 60 * 60 * 1000);
      const key = d.toISOString().slice(0, 10);
      dailyMap[key] = { revenue: 0, bookings: 0 };
    }
    for (const b of confirmed) {
      const key = new Date(b.createdAt).toISOString().slice(0, 10);
      if (dailyMap[key] !== undefined) {
        dailyMap[key].revenue += b.totalAmount;
        dailyMap[key].bookings += 1;
      }
    }
    const dailyRevenue = Object.entries(dailyMap).map(([date, val]) => ({
      date,
      revenue: val.revenue,
      bookings: val.bookings
    }));

    res.status(200).json({
      stats: {
        totalRevenue,
        weeklyRevenue,
        monthlyRevenue,
        annualRevenue,
        totalBookings: allBookings.length,
        todaysBookings,
        totalUsers,
        newUsers30d,
        totalEvents,
        pendingPayments,
        successfulPayments: confirmed.length,
        failedPayments,
        cancelledBookings: cancelled.length,
        refundCount: refunded.length,
        refundAmount,
        paymentSuccessRate,
        cancellationRate,
        totalDiscountGiven
      },
      popularEvents,
      dailyRevenue,
      couponUsage: promoCodes,
      recentTransactions: allBookings.slice(0, 8),
      recentRegistrations
    });
  } catch (error) {
    next(error);
  }
};

// --- Promo Cards CRUD ---
const getAdminPromoCards = async (_req, res, next) => {
  try {
    const cards = await PromoCard.find().sort({ displayOrder: 1, createdAt: -1 });
    res.status(200).json({ cards });
  } catch (error) {
    next(error);
  }
};

const createPromoCard = async (req, res, next) => {
  try {
    const { title, description, imageUrl, redirectUrl, startDate, expiryDate, displayOrder, isActive } =
      req.body;
    if (!title || !imageUrl) {
      return res.status(400).json({ message: 'Title and image URL are required' });
    }
    const card = await PromoCard.create({
      title,
      description,
      imageUrl,
      redirectUrl: redirectUrl || '/',
      startDate: startDate ? new Date(startDate) : new Date(),
      expiryDate: expiryDate ? new Date(expiryDate) : null,
      displayOrder: Number(displayOrder || 0),
      isActive: isActive !== false
    });
    await logAdminAction(req, 'CREATE_PROMO_CARD', 'PromoCard', card._id, card.title);
    res.status(201).json({ card });
  } catch (error) {
    next(error);
  }
};

const updatePromoCard = async (req, res, next) => {
  try {
    const updates = { ...req.body };
    if (updates.displayOrder !== undefined) updates.displayOrder = Number(updates.displayOrder);
    if (updates.startDate) updates.startDate = new Date(updates.startDate);
    if (updates.expiryDate === '') updates.expiryDate = null;

    const card = await PromoCard.findByIdAndUpdate(req.params.id, updates, {
      new: true,
      runValidators: true
    });
    if (!card) return res.status(404).json({ message: 'Promo card not found' });
    await logAdminAction(req, 'UPDATE_PROMO_CARD', 'PromoCard', card._id, card.title);
    res.status(200).json({ card });
  } catch (error) {
    next(error);
  }
};

const deletePromoCard = async (req, res, next) => {
  try {
    const card = await PromoCard.findByIdAndDelete(req.params.id);
    if (!card) return res.status(404).json({ message: 'Promo card not found' });
    await logAdminAction(req, 'DELETE_PROMO_CARD', 'PromoCard', card._id, card.title);
    res.status(200).json({ message: 'Promo card deleted' });
  } catch (error) {
    next(error);
  }
};

// --- Events Admin List ---
const getAdminEvents = async (_req, res, next) => {
  try {
    const events = await Event.find().sort({ createdAt: -1 }).lean();
    res.status(200).json({ events });
  } catch (error) {
    next(error);
  }
};

// --- Bookings & Payments Management ---
const getAdminBookings = async (req, res, next) => {
  try {
    const { q, eventId, paymentStatus, dateFrom, dateTo } = req.query;
    const filter = {};
    if (eventId) filter.event = eventId;
    if (paymentStatus) filter.paymentStatus = paymentStatus;
    if (dateFrom || dateTo) {
      filter.createdAt = {};
      if (dateFrom) filter.createdAt.$gte = new Date(dateFrom);
      if (dateTo) filter.createdAt.$lte = new Date(dateTo);
    }

    let bookings = await Booking.find(filter)
      .populate('user', 'username fullName email phone')
      .populate('event', 'title venue city date')
      .sort({ createdAt: -1 })
      .lean();

    if (q && q.trim()) {
      const term = q.trim().toLowerCase();
      bookings = bookings.filter(
        (b) =>
          String(b._id).toLowerCase().includes(term) ||
          (b.qrToken && b.qrToken.toLowerCase().includes(term)) ||
          (b.razorpayPaymentId && b.razorpayPaymentId.toLowerCase().includes(term)) ||
          (b.user?.email && b.user.email.toLowerCase().includes(term)) ||
          (b.user?.username && b.user.username.toLowerCase().includes(term))
      );
    }

    res.status(200).json({ bookings });
  } catch (error) {
    next(error);
  }
};

// --- Users Management ---
const getAdminUsers = async (req, res, next) => {
  try {
    const { q } = req.query;
    const filter = q
      ? {
          $or: [
            { username: new RegExp(q.trim(), 'i') },
            { email: new RegExp(q.trim(), 'i') },
            { fullName: new RegExp(q.trim(), 'i') }
          ]
        }
      : {};
    const users = await User.find(filter).sort({ createdAt: -1 }).lean();
    res.status(200).json({ users });
  } catch (error) {
    next(error);
  }
};

const getAdminUserDetails = async (req, res, next) => {
  try {
    const user = await User.findById(req.params.id).lean();
    if (!user) return res.status(404).json({ message: 'User not found' });

    const bookings = await Booking.find({ user: user._id })
      .populate('event', 'title venue date')
      .sort({ createdAt: -1 })
      .lean();

    res.status(200).json({ user, bookings });
  } catch (error) {
    next(error);
  }
};

const updateAdminUser = async (req, res, next) => {
  try {
    const { isActive, role } = req.body;
    const updates = {};
    if (isActive !== undefined) updates.isActive = Boolean(isActive);
    if (role && ['user', 'admin', 'checkin_staff'].includes(role)) updates.role = role;

    const user = await User.findByIdAndUpdate(req.params.id, updates, { new: true });
    if (!user) return res.status(404).json({ message: 'User not found' });

    await logAdminAction(req, 'UPDATE_USER', 'User', user._id, JSON.stringify(updates));
    res.status(200).json({ user });
  } catch (error) {
    next(error);
  }
};

// --- Coupons Edit & Delete ---
const updatePromoCode = async (req, res, next) => {
  try {
    const promo = await PromoCode.findByIdAndUpdate(req.params.id, req.body, {
      new: true,
      runValidators: true
    });
    if (!promo) return res.status(404).json({ message: 'Promo code not found' });
    await logAdminAction(req, 'UPDATE_COUPON', 'PromoCode', promo._id, promo.code);
    res.status(200).json({ promo });
  } catch (error) {
    next(error);
  }
};

const deletePromoCode = async (req, res, next) => {
  try {
    const promo = await PromoCode.findByIdAndDelete(req.params.id);
    if (!promo) return res.status(404).json({ message: 'Promo code not found' });
    await logAdminAction(req, 'DELETE_COUPON', 'PromoCode', promo._id, promo.code);
    res.status(200).json({ message: 'Promo code deleted' });
  } catch (error) {
    next(error);
  }
};

// --- Support, Announcements & Audit Logs ---
const getAdminSupportTickets = async (_req, res, next) => {
  try {
    const tickets = await SupportTicket.find()
      .populate('user', 'username email')
      .sort({ createdAt: -1 });
    res.status(200).json({ tickets });
  } catch (error) {
    next(error);
  }
};

const replySupportTicket = async (req, res, next) => {
  try {
    const { status, adminReply } = req.body;
    const ticket = await SupportTicket.findByIdAndUpdate(
      req.params.id,
      {
        ...(status ? { status } : {}),
        ...(adminReply !== undefined ? { adminReply, repliedAt: new Date() } : {})
      },
      { new: true }
    );
    if (!ticket) return res.status(404).json({ message: 'Ticket not found' });

    await Notification.create({
      user: ticket.user,
      title: `Support Update: ${ticket.subject}`,
      message: adminReply || `Status updated to ${ticket.status}`,
      type: 'announcement'
    });

    await logAdminAction(req, 'REPLY_SUPPORT', 'SupportTicket', ticket._id, ticket.status);
    res.status(200).json({ ticket });
  } catch (error) {
    next(error);
  }
};

const sendAnnouncement = async (req, res, next) => {
  try {
    const { title, message } = req.body;
    if (!title || !message) {
      return res.status(400).json({ message: 'Title and message are required' });
    }
    const notification = await Notification.create({
      user: null,
      title,
      message,
      type: 'announcement'
    });
    const io = req.app.get('io');
    if (io) io.emit('notification', notification);
    await logAdminAction(req, 'BROADCAST_ANNOUNCEMENT', 'Notification', notification._id, title);
    res.status(201).json({ notification });
  } catch (error) {
    next(error);
  }
};

const getAuditLogs = async (_req, res, next) => {
  try {
    const logs = await AuditLog.find()
      .populate('admin', 'username email')
      .sort({ createdAt: -1 })
      .limit(50);
    res.status(200).json({ logs });
  } catch (error) {
    next(error);
  }
};

// POST /api/admin/bookings/:id/reconcile (Gateway-verified reconciliation only)
const reconcileBookingPayment = async (req, res, next) => {
  try {
    const booking = await Booking.findById(req.params.id);
    if (!booking) return res.status(404).json({ message: 'Booking not found' });
    if (!booking.razorpayOrderId || booking.razorpayOrderId.startsWith('order_demo_')) {
      return res.status(400).json({ message: 'Cannot reconcile demo or missing Razorpay order' });
    }

    if (
      !process.env.RAZORPAY_KEY_ID ||
      !process.env.RAZORPAY_KEY_SECRET ||
      process.env.RAZORPAY_KEY_ID.includes('replace_me')
    ) {
      return res.status(400).json({ message: 'Razorpay API keys are not configured' });
    }

    const rzp = new Razorpay({
      key_id: process.env.RAZORPAY_KEY_ID,
      key_secret: process.env.RAZORPAY_KEY_SECRET
    });

    const payments = await rzp.orders.fetchPayments(booking.razorpayOrderId);
    const captured = (payments?.items || []).find((p) => p.status === 'captured');

    if (!captured) {
      return res.status(409).json({
        message: 'No captured payment found on Razorpay for this order. Status remains unchanged.'
      });
    }

    const confirmed = await confirmBookingByOrderId({
      orderId: booking.razorpayOrderId,
      paymentId: captured.id,
      io: req.app.get('io')
    });

    await logAdminAction(req, 'RECONCILE_PAYMENT', 'Booking', booking._id, captured.id);
    res.status(200).json({ message: 'Payment verified with Razorpay and booking confirmed', booking: confirmed });
  } catch (error) {
    next(error);
  }
};

module.exports = {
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
};
