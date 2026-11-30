const crypto = require('crypto');
const mongoose = require('mongoose');
const Razorpay = require('razorpay');
const QRCode = require('qrcode');
const Booking = require('../models/Booking');
const Event = require('../models/Event');
const User = require('../models/User');
const Waitlist = require('../models/Waitlist');
const PromoCode = require('../models/PromoCode');
const Notification = require('../models/Notification');

const pushInAppNotification = async (io, payload) => {
  try {
    const notif = await Notification.create(payload);
    if (io) {
      if (payload.user) {
        io.to(`user:${payload.user}`).emit('notification', notif);
      } else {
        io.emit('notification', notif);
      }
    }
  } catch (err) {
    console.error('Notification error:', err.message);
  }
};

const getRazorpayClient = () =>
  new Razorpay({
    key_id: process.env.RAZORPAY_KEY_ID,
    key_secret: process.env.RAZORPAY_KEY_SECRET
  });

const isRazorpayConfigured = () =>
  Boolean(
    process.env.RAZORPAY_KEY_ID &&
      process.env.RAZORPAY_KEY_SECRET &&
      !process.env.RAZORPAY_KEY_ID.includes('replace_me') &&
      !process.env.RAZORPAY_KEY_SECRET.includes('replace_me')
  );

/**
 * Validates a promo code against subtotal, expiry, and usage limits.
 */
const calculatePromoDiscount = async (promoCodeInput, subtotal, userId = null) => {
  if (!promoCodeInput || !promoCodeInput.trim()) {
    return { promoCode: null, discountAmount: 0 };
  }

  const promo = await PromoCode.findOne({
    code: promoCodeInput.trim().toUpperCase(),
    isActive: true
  });

  if (!promo) {
    const err = new Error('Invalid or inactive promo code');
    err.statusCode = 400;
    throw err;
  }

  if (promo.expiresAt <= new Date()) {
    const err = new Error('This promo code has expired');
    err.statusCode = 400;
    throw err;
  }

  if (promo.usedCount >= promo.maxUses) {
    const err = new Error('This promo code has reached its usage limit');
    err.statusCode = 400;
    throw err;
  }

  if (userId && promo.maxUsesPerUser) {
    const userUses = await Booking.countDocuments({
      user: userId,
      promoCode: promo.code,
      status: 'confirmed'
    });
    if (userUses >= promo.maxUsesPerUser) {
      const err = new Error(`You have already used ${promo.code} the maximum ${promo.maxUsesPerUser} time(s)`);
      err.statusCode = 400;
      throw err;
    }
  }

  if (subtotal < promo.minOrderAmount) {
    const err = new Error(`Minimum order of ₹${promo.minOrderAmount} required for this promo code`);
    err.statusCode = 400;
    throw err;
  }

  let rawDiscount =
    promo.discountType === 'percent'
      ? Math.round((subtotal * promo.discountValue) / 100)
      : promo.discountValue;

  if (promo.discountType === 'percent' && promo.maxDiscount !== null) {
    rawDiscount = Math.min(rawDiscount, promo.maxDiscount);
  }

  const discountAmount = Math.min(rawDiscount, Math.max(0, subtotal - 1));
  return { promoCode: promo.code, discountAmount };
};

/**
 * Idempotently confirms a pending booking, marks its seats as `booked`,
 * generates a unique QR ticket, broadcasts via Socket.IO, and sends email.
 */
const confirmBookingByOrderId = async ({ orderId, paymentId, signature = null, io }) => {
  const existing = await Booking.findOne({ razorpayOrderId: orderId });
  if (!existing) {
    const err = new Error('Booking not found for this Razorpay order');
    err.statusCode = 404;
    throw err;
  }

  if (existing.status === 'confirmed') {
    return existing;
  }

  const qrToken = `EB-${crypto.randomUUID()}`;
  const qrPayload = JSON.stringify({
    token: qrToken,
    bookingId: existing._id,
    eventId: existing.event
  });
  const qrCodeDataUrl = await QRCode.toDataURL(qrPayload);

  existing.status = 'confirmed';
  existing.paymentStatus = 'paid';
  existing.razorpayPaymentId = paymentId;
  existing.razorpaySignature = signature;
  existing.qrToken = qrToken;
  existing.qrCodeDataUrl = qrCodeDataUrl;
  await existing.save();

  if (existing.promoCode) {
    await PromoCode.findOneAndUpdate(
      { code: existing.promoCode },
      { $inc: { usedCount: 1 } }
    );
  }

  if (existing.bookingType !== 'general') {
    const seatIds = existing.seats.map((s) => s.seatId);
    const updatedEvent = await Event.findByIdAndUpdate(
      existing.event,
      {
        $set: {
          'seats.$[target].status': 'booked',
          'seats.$[target].lockedBy': null,
          'seats.$[target].lockExpiresAt': null
        }
      },
      {
        arrayFilters: [{ 'target._id': { $in: seatIds } }],
        new: true
      }
    );

    if (io && updatedEvent) {
      io.to(`event:${updatedEvent._id}`).emit('seats-updated', {
        eventId: updatedEvent._id,
        seats: updatedEvent.seats
      });
    }

    const user = await User.findById(existing.user);
    if (user && updatedEvent) {
      await pushInAppNotification(io, {
        user: user._id,
        title: `Booking Confirmed: ${updatedEvent.title}`,
        message: `Payment of ₹${existing.totalAmount} verified. Ticket Code: ${existing.qrToken}`,
        type: 'booking'
      });
    }

    return existing;
  }

  const [user, eventDoc] = await Promise.all([
    User.findById(existing.user),
    Event.findById(existing.event)
  ]);

  if (user && eventDoc) {
    await pushInAppNotification(io, {
      user: user._id,
      title: `Booking Confirmed: ${eventDoc.title}`,
      message: `Payment of ₹${existing.totalAmount} verified. Ticket Code: ${existing.qrToken}`,
      type: 'booking'
    });
  }

  return existing;
};

// POST /api/bookings/create-order (Protected)
const createOrder = async (req, res, next) => {
  try {
    const { eventId, seatIds, quantity = 1, promoCode: promoCodeInput } = req.body;
    if (!eventId) {
      return res.status(400).json({ message: 'Event ID is required' });
    }

    const event = await Event.findById(eventId);
    if (!event || event.status !== 'published') {
      return res.status(404).json({ message: 'Event not found' });
    }

    const useDemoMode = !isRazorpayConfigured() && process.env.NODE_ENV !== 'production';

    // Branch 1: General Admission (quantity-based, no seat numbers)
    if (event.bookingType === 'general') {
      const qty = Number(quantity);
      if (!Number.isInteger(qty) || qty < 1 || qty > 6) {
        return res.status(400).json({ message: 'Select between 1 and 6 tickets' });
      }

      const existingBookings = await Booking.find({
        user: req.user._id,
        event: event._id,
        status: 'confirmed'
      }).lean();
      const alreadyOwned = existingBookings.reduce((sum, b) => sum + (b.quantity || 1), 0);
      if (alreadyOwned + qty > 6) {
        return res.status(400).json({
          message: `Limit reached: you already have ${alreadyOwned} ticket(s). Max 6 allowed per user.`
        });
      }

      // Atomic decrement so concurrent requests can never oversell
      const updatedEvent = await Event.findOneAndUpdate(
        { _id: event._id, bookingType: 'general', availableTickets: { $gte: qty } },
        { $inc: { availableTickets: -qty } },
        { new: true }
      );

      if (!updatedEvent) {
        return res.status(409).json({ message: 'Not enough tickets remaining.' });
      }

      const io = req.app.get('io');
      if (io) {
        io.to(`event:${updatedEvent._id}`).emit('tickets-updated', {
          eventId: updatedEvent._id,
          availableTickets: updatedEvent.availableTickets
        });
      }

      const subtotal = qty * event.ticketPrice;
      const { promoCode, discountAmount } = await calculatePromoDiscount(promoCodeInput, subtotal, req.user._id);
      const totalAmount = Math.max(1, subtotal - discountAmount);

      const order = useDemoMode
        ? {
            id: `order_demo_${Date.now()}`,
            amount: Math.round(totalAmount * 100),
            currency: 'INR'
          }
        : await getRazorpayClient().orders.create({
            amount: Math.round(totalAmount * 100),
            currency: 'INR',
            receipt: `eb_${Date.now()}`
          });

      const booking = await Booking.create({
        user: req.user._id,
        event: event._id,
        bookingType: 'general',
        quantity: qty,
        seats: [],
        totalAmount,
        promoCode,
        discountAmount,
        currency: 'INR',
        status: 'pending',
        razorpayOrderId: order.id
      });

      return res.status(201).json({
        order,
        bookingId: booking._id,
        keyId: process.env.RAZORPAY_KEY_ID,
        demoMode: useDemoMode,
        discountAmount,
        totalAmount
      });
    }

    // Branch 2: Seat-Based Booking
    if (!Array.isArray(seatIds) || seatIds.length === 0) {
      return res.status(400).json({ message: 'Seat IDs are required' });
    }

    const now = new Date();
    const objectSeatIds = seatIds.map((id) => new mongoose.Types.ObjectId(id));
    const selectedSeats = event.seats.filter((s) =>
      objectSeatIds.some((id) => id.equals(s._id))
    );

    if (selectedSeats.length !== objectSeatIds.length) {
      return res.status(404).json({ message: 'One or more seats not found' });
    }

    // Verify all seats are currently locked by this user and not expired
    const invalidSeat = selectedSeats.find(
      (s) =>
        s.status !== 'locked' ||
        !s.lockedBy ||
        !s.lockedBy.equals(req.user._id) ||
        !s.lockExpiresAt ||
        s.lockExpiresAt <= now
    );

    if (invalidSeat) {
      return res.status(409).json({
        message: 'Your seat hold has expired or seats are not locked by you. Please re-select seats.'
      });
    }

    // Calculate total amount strictly on the server (including optional promo discount)
    const subtotal = selectedSeats.reduce((sum, s) => sum + s.price, 0);
    const { promoCode, discountAmount } = await calculatePromoDiscount(promoCodeInput, subtotal, req.user._id);
    const totalAmount = Math.max(1, subtotal - discountAmount);

    const order = useDemoMode
      ? {
          id: `order_demo_${Date.now()}`,
          amount: Math.round(totalAmount * 100),
          currency: 'INR'
        }
      : await getRazorpayClient().orders.create({
          amount: Math.round(totalAmount * 100), // paise
          currency: 'INR',
          receipt: `eb_${Date.now()}`
        });

    const booking = await Booking.create({
      user: req.user._id,
      event: event._id,
      bookingType: 'seated',
      quantity: selectedSeats.length,
      seats: selectedSeats.map((s) => ({
        seatId: s._id,
        seatNumber: s.seatNumber,
        tier: s.tier,
        price: s.price
      })),
      totalAmount,
      promoCode,
      discountAmount,
      currency: 'INR',
      status: 'pending',
      razorpayOrderId: order.id
    });

    res.status(201).json({
      order,
      bookingId: booking._id,
      keyId: process.env.RAZORPAY_KEY_ID,
      demoMode: useDemoMode,
      discountAmount,
      totalAmount
    });
  } catch (error) {
    next(error);
  }
};

// POST /api/bookings/verify-payment (Protected)
const verifyPayment = async (req, res, next) => {
  try {
    const { razorpay_order_id, razorpay_payment_id, razorpay_signature, demoMode } = req.body;

    if (demoMode && !isRazorpayConfigured() && process.env.NODE_ENV !== 'production') {
      const booking = await confirmBookingByOrderId({
        orderId: razorpay_order_id,
        paymentId: razorpay_payment_id || `pay_demo_${Date.now()}`,
        signature: 'demo_signature',
        io: req.app.get('io')
      });
      return res.status(200).json({ message: 'Demo payment confirmed', booking });
    }

    if (!razorpay_order_id || !razorpay_payment_id || !razorpay_signature) {
      return res.status(400).json({ message: 'Missing Razorpay payment verification fields' });
    }

    const expectedSignature = crypto
      .createHmac('sha256', process.env.RAZORPAY_KEY_SECRET)
      .update(`${razorpay_order_id}|${razorpay_payment_id}`)
      .digest('hex');

    if (expectedSignature !== razorpay_signature) {
      return res.status(400).json({ message: 'Invalid payment signature' });
    }

    const booking = await confirmBookingByOrderId({
      orderId: razorpay_order_id,
      paymentId: razorpay_payment_id,
      signature: razorpay_signature,
      io: req.app.get('io')
    });

    res.status(200).json({ message: 'Payment verified and booking confirmed', booking });
  } catch (error) {
    next(error);
  }
};

// POST /api/bookings/payment-failed (Protected)
const markPaymentFailed = async (req, res, next) => {
  try {
    const { bookingId, reason } = req.body;
    if (!bookingId) {
      return res.status(400).json({ message: 'Booking ID is required' });
    }

    const booking = await Booking.findOne({ _id: bookingId, user: req.user._id });
    if (!booking || booking.status === 'confirmed') {
      return res.status(200).json({ ok: true });
    }

    booking.status = 'cancelled';
    booking.paymentStatus = 'failed';
    booking.failureReason = reason || 'Payment failed or cancelled by user';
    booking.cancelledAt = new Date();
    await booking.save();

    const io = req.app.get('io');
    if (booking.bookingType === 'general') {
      const updatedEvent = await Event.findByIdAndUpdate(
        booking.event,
        { $inc: { availableTickets: booking.quantity || 1 } },
        { new: true }
      );
      if (io && updatedEvent) {
        io.to(`event:${updatedEvent._id}`).emit('tickets-updated', {
          eventId: updatedEvent._id,
          availableTickets: updatedEvent.availableTickets
        });
      }
    } else if (booking.seats?.length > 0) {
      const seatIds = booking.seats.map((s) => s.seatId);
      const updatedEvent = await Event.findByIdAndUpdate(
        booking.event,
        {
          $set: {
            'seats.$[target].status': 'available',
            'seats.$[target].lockedBy': null,
            'seats.$[target].lockExpiresAt': null
          }
        },
        { arrayFilters: [{ 'target._id': { $in: seatIds } }], new: true }
      );
      if (io && updatedEvent) {
        io.to(`event:${updatedEvent._id}`).emit('seats-updated', {
          eventId: updatedEvent._id,
          seats: updatedEvent.seats
        });
      }
    }

    Notification.create({
      user: req.user._id,
      title: 'Payment Failed',
      message: `${booking.failureReason}. Seats have been released.`,
      type: 'payment'
    }).catch(() => {});

    res.status(200).json({ message: 'Payment failure recorded and seats released', booking });
  } catch (error) {
    next(error);
  }
};

// POST /api/payments/webhook (Public - Razorpay Server-to-Server)
const razorpayWebhook = async (req, res, next) => {
  try {
    const signature = req.headers['x-razorpay-signature'];
    const secret = process.env.RAZORPAY_WEBHOOK_SECRET;

    if (!signature || !secret || !req.rawBody) {
      return res.status(400).json({ message: 'Missing webhook signature or secret' });
    }

    const expectedSignature = crypto
      .createHmac('sha256', secret)
      .update(req.rawBody)
      .digest('hex');

    if (expectedSignature !== signature) {
      return res.status(400).json({ message: 'Invalid webhook signature' });
    }

    const eventType = req.body.event;
    const paymentEntity = req.body.payload?.payment?.entity;

    if ((eventType === 'payment.captured' || eventType === 'order.paid') && paymentEntity?.order_id && paymentEntity?.id) {
      await confirmBookingByOrderId({
        orderId: paymentEntity.order_id,
        paymentId: paymentEntity.id,
        io: req.app.get('io')
      });
    } else if (eventType === 'payment.failed' && paymentEntity?.order_id) {
      const booking = await Booking.findOne({ razorpayOrderId: paymentEntity.order_id });
      if (booking && booking.status === 'pending') {
        booking.status = 'cancelled';
        booking.paymentStatus = 'failed';
        booking.failureReason = paymentEntity.error_description || 'Payment failed at gateway';
        booking.cancelledAt = new Date();
        await booking.save();
      }
    } else if (eventType === 'refund.processed') {
      const refundEntity = req.body.payload?.refund?.entity;
      if (refundEntity?.payment_id) {
        await Booking.findOneAndUpdate(
          { razorpayPaymentId: refundEntity.payment_id },
          {
            $set: {
              status: 'refunded',
              paymentStatus: 'refunded',
              refundId: refundEntity.id,
              refundAmount: Math.round((refundEntity.amount || 0) / 100)
            }
          }
        );
      }
    }

    res.status(200).json({ status: 'ok' });
  } catch (error) {
    next(error);
  }
};

// GET /api/bookings/my (Protected)
const getMyBookings = async (req, res, next) => {
  try {
    const bookings = await Booking.find({ user: req.user._id })
      .populate('event', 'title venue city date imageUrl category')
      .sort({ createdAt: -1 });

    res.status(200).json({ bookings });
  } catch (error) {
    next(error);
  }
};

// POST /api/bookings/:id/cancel (Protected)
const cancelBooking = async (req, res, next) => {
  try {
    const booking = await Booking.findById(req.params.id);
    if (!booking) {
      return res.status(404).json({ message: 'Booking not found' });
    }

    if (!booking.user.equals(req.user._id) && req.user.role !== 'admin') {
      return res.status(403).json({ message: 'Not authorized to cancel this booking' });
    }

    if (booking.status !== 'confirmed') {
      return res.status(400).json({ message: `Cannot cancel a ${booking.status} booking` });
    }

    // Trigger Razorpay refund for real paid bookings
    if (
      isRazorpayConfigured() &&
      booking.razorpayPaymentId &&
      !booking.razorpayPaymentId.startsWith('pay_demo_')
    ) {
      const refund = await getRazorpayClient().payments.refund(booking.razorpayPaymentId, {
        amount: Math.round(booking.totalAmount * 100)
      });
      booking.refundId = refund.id;
      booking.refundAmount = booking.totalAmount;
      booking.status = 'refunded';
      booking.paymentStatus = 'refunded';
    } else {
      booking.status = 'cancelled';
    }

    booking.cancelledAt = new Date();
    await booking.save();

    let updatedEvent = null;
    const io = req.app.get('io');

    await pushInAppNotification(io, {
      user: booking.user,
      title: `Booking ${booking.status === 'refunded' ? 'Refunded' : 'Cancelled'}`,
      message: `Booking ${booking._id} for ₹${booking.totalAmount} was ${booking.status}.`,
      type: 'refund'
    });

    if (booking.bookingType === 'general') {
      updatedEvent = await Event.findByIdAndUpdate(
        booking.event,
        { $inc: { availableTickets: booking.quantity || 1 } },
        { new: true }
      );
      if (io && updatedEvent) {
        io.to(`event:${updatedEvent._id}`).emit('tickets-updated', {
          eventId: updatedEvent._id,
          availableTickets: updatedEvent.availableTickets
        });
      }
    } else {
      const seatIds = booking.seats.map((s) => s.seatId);
      updatedEvent = await Event.findByIdAndUpdate(
        booking.event,
        {
          $set: {
            'seats.$[target].status': 'available',
            'seats.$[target].lockedBy': null,
            'seats.$[target].lockExpiresAt': null
          }
        },
        {
          arrayFilters: [{ 'target._id': { $in: seatIds } }],
          new: true
        }
      );

      if (io && updatedEvent) {
        io.to(`event:${updatedEvent._id}`).emit('seats-updated', {
          eventId: updatedEvent._id,
          seats: updatedEvent.seats
        });
      }
    }

    // Notify waitlisted users in-app that seats are available again
    if (updatedEvent) {
      const waitlistEntries = await Waitlist.find({ event: updatedEvent._id, notified: false });
      for (const entry of waitlistEntries) {
        await pushInAppNotification(io, {
          user: entry.user,
          title: `Seats Available: ${updatedEvent.title}`,
          message: `Seats just opened up at ${updatedEvent.venue}. Book now!`,
          type: 'booking'
        });
        entry.notified = true;
        await entry.save();
      }
    }

    res.status(200).json({ message: 'Booking cancelled and seats released', booking });
  } catch (error) {
    next(error);
  }
};

// POST /api/bookings/waitlist/:eventId (Protected)
const joinWaitlist = async (req, res, next) => {
  try {
    const event = await Event.findById(req.params.eventId);
    if (!event) {
      return res.status(404).json({ message: 'Event not found' });
    }

    await Waitlist.findOneAndUpdate(
      { event: event._id, user: req.user._id },
      { event: event._id, user: req.user._id, email: req.user.email, notified: false },
      { upsert: true, new: true }
    );

    res.status(200).json({ message: 'Added to waitlist. You will be notified if seats open up.' });
  } catch (error) {
    next(error);
  }
};

// POST /api/bookings/check-in (Admin)
const checkInTicket = async (req, res, next) => {
  try {
    const { qrToken } = req.body;
    if (!qrToken) {
      return res.status(400).json({ message: 'QR token is required' });
    }

    // Atomic one-time check-in: prevents duplicate entry from screenshots
    const booking = await Booking.findOneAndUpdate(
      { qrToken: qrToken.trim(), status: 'confirmed', isCheckedIn: false },
      { $set: { isCheckedIn: true, checkedInAt: new Date() } },
      { new: true }
    )
      .populate('user', 'username email')
      .populate('event', 'title venue date');

    if (!booking) {
      const existing = await Booking.findOne({ qrToken: qrToken.trim() });
      if (existing?.isCheckedIn) {
        return res.status(409).json({
          message: `Ticket already checked in at ${new Date(existing.checkedInAt).toLocaleString()}`
        });
      }
      return res.status(404).json({ message: 'Invalid or unconfirmed ticket QR token' });
    }

    res.status(200).json({ message: 'Check-in successful', booking });
  } catch (error) {
    next(error);
  }
};

// GET /api/bookings/analytics (Admin)
const getAdminAnalytics = async (_req, res, next) => {
  try {
    const confirmedBookings = await Booking.find({ status: 'confirmed' })
      .populate('event', 'title date seats')
      .lean();

    const totalRevenue = confirmedBookings.reduce((sum, b) => sum + b.totalAmount, 0);
    const totalTicketsSold = confirmedBookings.reduce(
      (sum, b) => sum + (b.bookingType === 'general' ? b.quantity || 1 : b.seats.length),
      0
    );
    const checkedInCount = confirmedBookings.filter((b) => b.isCheckedIn).length;

    const eventMap = {};
    for (const b of confirmedBookings) {
      if (!b.event) continue;
      const id = String(b.event._id);
      if (!eventMap[id]) {
        eventMap[id] = {
          eventId: id,
          title: b.event.title,
          date: b.event.date,
          totalSeats: b.event.seats?.length || b.event.totalTickets || 0,
          ticketsSold: 0,
          revenue: 0,
          checkedIn: 0
        };
      }
      eventMap[id].ticketsSold += b.bookingType === 'general' ? b.quantity || 1 : b.seats.length;
      eventMap[id].revenue += b.totalAmount;
      if (b.isCheckedIn) eventMap[id].checkedIn += 1;
    }

    res.status(200).json({
      summary: {
        totalRevenue,
        confirmedBookings: confirmedBookings.length,
        totalTicketsSold,
        checkedInCount
      },
      events: Object.values(eventMap)
    });
  } catch (error) {
    next(error);
  }
};

// POST /api/bookings/promo/validate (Protected)
const validatePromoCode = async (req, res, next) => {
  try {
    const { code, subtotal } = req.body;
    const { promoCode, discountAmount } = await calculatePromoDiscount(
      code,
      Number(subtotal || 0),
      req.user._id
    );
    res.status(200).json({
      valid: true,
      promoCode,
      discountAmount,
      finalAmount: Math.max(1, Number(subtotal || 0) - discountAmount)
    });
  } catch (error) {
    next(error);
  }
};

// POST /api/bookings/promo (Admin)
const createPromoCode = async (req, res, next) => {
  try {
    const {
      code,
      discountType,
      discountValue,
      maxDiscount,
      minOrderAmount,
      maxUses,
      maxUsesPerUser,
      expiresAt,
      isActive
    } = req.body;

    if (!code || !discountType || !discountValue || !expiresAt) {
      return res.status(400).json({ message: 'Code, type, value, and expiry date are required' });
    }

    const promo = await PromoCode.create({
      code,
      discountType,
      discountValue: Number(discountValue),
      maxDiscount: maxDiscount ? Number(maxDiscount) : null,
      minOrderAmount: minOrderAmount ? Number(minOrderAmount) : 0,
      maxUses: maxUses ? Number(maxUses) : 100,
      maxUsesPerUser: maxUsesPerUser ? Number(maxUsesPerUser) : 1,
      expiresAt: new Date(expiresAt),
      isActive: isActive !== false
    });

    await pushInAppNotification(req.app.get('io'), {
      user: null,
      title: `New Offer: ${promo.code}`,
      message: `Use ${promo.code} for ${promo.discountType === 'percent' ? `${promo.discountValue}% off` : `₹${promo.discountValue} off`}!`,
      type: 'promo'
    });

    res.status(201).json({ promo });
  } catch (error) {
    next(error);
  }
};

// GET /api/bookings/promo/public (Public - Available Offers)
const getPublicOffers = async (_req, res, next) => {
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

// GET /api/bookings/promo (Admin)
const getPromoCodes = async (_req, res, next) => {
  try {
    const promos = await PromoCode.find().sort({ createdAt: -1 });
    res.status(200).json({ promos });
  } catch (error) {
    next(error);
  }
};

module.exports = {
  createOrder,
  verifyPayment,
  markPaymentFailed,
  razorpayWebhook,
  confirmBookingByOrderId,
  getMyBookings,
  cancelBooking,
  joinWaitlist,
  checkInTicket,
  getAdminAnalytics,
  validatePromoCode,
  createPromoCode,
  getPromoCodes,
  getPublicOffers
};
