const mongoose = require('mongoose');
const Event = require('../models/Event');
const Booking = require('../models/Booking');
const PromoCard = require('../models/PromoCard');
const Review = require('../models/Review');

const LOCK_DURATION_MS = 5 * 60 * 1000; // 5 minutes
const MAX_SEATS_PER_USER = 6; // Anti-scalping limit per event

const buildSeatGrid = ({ rows = 5, cols = 8, pricing = {} }) => {
  const vipPrice = Number(pricing.VIP ?? 1500);
  const premiumPrice = Number(pricing.Premium ?? 900);
  const regularPrice = Number(pricing.Regular ?? 500);
  const seats = [];

  for (let r = 0; r < rows; r += 1) {
    const rowLabel = String.fromCharCode(65 + r); // A, B, C...
    let tier = 'Regular';
    let price = regularPrice;

    if (r === 0) {
      tier = 'VIP';
      price = vipPrice;
    } else if (r <= Math.floor(rows / 2)) {
      tier = 'Premium';
      price = premiumPrice;
    }

    for (let c = 1; c <= cols; c += 1) {
      seats.push({
        seatNumber: `${rowLabel}${c}`,
        row: rowLabel,
        col: c,
        tier,
        price,
        status: 'available'
      });
    }
  }

  return seats;
};

// GET /api/events
const getEvents = async (req, res, next) => {
  try {
    const { q, category, city, dateFrom, dateTo, minPrice, maxPrice } = req.query;
    const filter = { status: 'published' };

    if (category) filter.category = category;
    if (city) filter.city = new RegExp(city.trim(), 'i');

    if (dateFrom || dateTo) {
      filter.date = {};
      if (dateFrom) filter.date.$gte = new Date(dateFrom);
      if (dateTo) filter.date.$lte = new Date(dateTo);
    }

    if (q) {
      const regex = new RegExp(q.trim(), 'i');
      filter.$or = [{ title: regex }, { description: regex }, { venue: regex }, { city: regex }];
    }

    const events = await Event.find(filter).sort({ date: 1 }).lean();
    const now = new Date();

    const formatted = events
      .map((event) => {
        if (event.bookingType === 'general') {
          return {
            ...event,
            totalSeats: event.totalTickets || 0,
            availableSeats: event.availableTickets || 0,
            lowestPrice: event.ticketPrice || 0,
            highestPrice: event.ticketPrice || 0,
            seats: undefined
          };
        }

        const prices = event.seats.map((s) => s.price);
        const lowestPrice = prices.length ? Math.min(...prices) : 0;
        const highestPrice = prices.length ? Math.max(...prices) : 0;
        const availableSeats = event.seats.filter(
          (s) => s.status === 'available' || (s.status === 'locked' && s.lockExpiresAt <= now)
        ).length;

        return {
          ...event,
          totalSeats: event.seats.length,
          availableSeats,
          lowestPrice,
          highestPrice,
          seats: undefined
        };
      })
      .filter((event) => {
        if (minPrice !== undefined && event.highestPrice < Number(minPrice)) return false;
        if (maxPrice !== undefined && event.lowestPrice > Number(maxPrice)) return false;
        return true;
      });

    res.status(200).json({ events: formatted });
  } catch (error) {
    next(error);
  }
};

// GET /api/events/:id
const getEventById = async (req, res, next) => {
  try {
    const event = await Event.findById(req.params.id).populate('organizer', 'username email');
    if (!event) {
      return res.status(404).json({ message: 'Event not found' });
    }

    // Clear any expired locks on read so users see accurate availability
    const now = new Date();
    let changed = false;
    for (const seat of event.seats) {
      if (seat.status === 'locked' && seat.lockExpiresAt && seat.lockExpiresAt <= now) {
        seat.status = 'available';
        seat.lockedBy = null;
        seat.lockExpiresAt = null;
        changed = true;
      }
    }
    if (changed) {
      await event.save();
    }

    res.status(200).json({ event });
  } catch (error) {
    next(error);
  }
};

// POST /api/events (Admin)
const createEvent = async (req, res, next) => {
  try {
    const {
      title,
      description,
      category,
      venue,
      city,
      date,
      endDate,
      imageUrl,
      bookingType = 'seated',
      totalTickets,
      ticketPrice,
      rows,
      cols,
      pricing,
      seats
    } = req.body;

    if (!title || !description || !venue || !city || !date) {
      return res.status(400).json({ message: 'Title, description, venue, city, and date are required' });
    }

    if (bookingType === 'general') {
      const qty = Number(totalTickets || 0);
      const price = Number(ticketPrice || 0);
      if (qty < 1 || price < 1) {
        return res.status(400).json({ message: 'Total tickets and ticket price are required for General Admission' });
      }

      const event = await Event.create({
        title,
        description,
        category,
        venue,
        city,
        date,
        endDate: endDate || null,
        imageUrl: imageUrl || '',
        organizer: req.user._id,
        bookingType: 'general',
        totalTickets: qty,
        availableTickets: qty,
        ticketPrice: price,
        seats: []
      });

      return res.status(201).json({ event });
    }

    const generatedSeats = Array.isArray(seats) && seats.length > 0 ? seats : buildSeatGrid({ rows, cols, pricing });

    const event = await Event.create({
      title,
      description,
      category,
      venue,
      city,
      date,
      endDate: endDate || null,
      imageUrl: imageUrl || '',
      organizer: req.user._id,
      bookingType: 'seated',
      rows: rows || 5,
      cols: cols || 8,
      seats: generatedSeats
    });

    res.status(201).json({ event });
  } catch (error) {
    next(error);
  }
};

// PUT /api/events/:id (Admin)
const updateEvent = async (req, res, next) => {
  try {
    const allowedFields = [
      'title',
      'description',
      'category',
      'venue',
      'city',
      'date',
      'endDate',
      'imageUrl',
      'status',
      'isFeatured',
      'showtime',
      'ticketPrice',
      'totalTickets',
      'availableTickets'
    ];
    const updates = {};

    for (const field of allowedFields) {
      if (req.body[field] !== undefined) {
        updates[field] = req.body[field];
      }
    }

    const event = await Event.findByIdAndUpdate(req.params.id, updates, {
      new: true,
      runValidators: true
    });

    if (!event) {
      return res.status(404).json({ message: 'Event not found' });
    }

    res.status(200).json({ event });
  } catch (error) {
    next(error);
  }
};

// DELETE /api/events/:id (Admin)
const deleteEvent = async (req, res, next) => {
  try {
    const event = await Event.findByIdAndDelete(req.params.id);
    if (!event) {
      return res.status(404).json({ message: 'Event not found' });
    }
    res.status(200).json({ message: 'Event deleted successfully' });
  } catch (error) {
    next(error);
  }
};

// POST /api/events/:id/lock (Protected)
const lockSeats = async (req, res, next) => {
  try {
    const { seatIds } = req.body;
    if (!Array.isArray(seatIds) || seatIds.length === 0) {
      return res.status(400).json({ message: 'Please select at least one seat' });
    }

    if (seatIds.length > MAX_SEATS_PER_USER) {
      return res.status(400).json({
        message: `You can lock at most ${MAX_SEATS_PER_USER} seats per event`
      });
    }

    const existingBookings = await Booking.find({
      user: req.user._id,
      event: req.params.id,
      status: 'confirmed'
    }).lean();

    const alreadyBookedCount = existingBookings.reduce((sum, b) => sum + b.seats.length, 0);
    if (alreadyBookedCount + seatIds.length > MAX_SEATS_PER_USER) {
      return res.status(400).json({
        message: `Limit reached: you already booked ${alreadyBookedCount} seat(s). Max ${MAX_SEATS_PER_USER} seats allowed per user.`
      });
    }

    const objectSeatIds = seatIds.map((id) => new mongoose.Types.ObjectId(id));
    const now = new Date();
    const lockExpiresAt = new Date(now.getTime() + LOCK_DURATION_MS);

    // Atomic update: succeeds only if ALL requested seats are available, expired, or already locked by this user
    const updatedEvent = await Event.findOneAndUpdate(
      {
        _id: req.params.id,
        status: 'published',
        seats: {
          $not: {
            $elemMatch: {
              _id: { $in: objectSeatIds },
              $or: [
                { status: 'booked' },
                {
                  status: 'locked',
                  lockExpiresAt: { $gt: now },
                  lockedBy: { $ne: req.user._id }
                }
              ]
            }
          }
        }
      },
      {
        $set: {
          'seats.$[target].status': 'locked',
          'seats.$[target].lockedBy': req.user._id,
          'seats.$[target].lockExpiresAt': lockExpiresAt
        }
      },
      {
        arrayFilters: [{ 'target._id': { $in: objectSeatIds } }],
        new: true
      }
    );

    if (!updatedEvent) {
      return res.status(409).json({
        message: 'One or more selected seats are no longer available. Please choose different seats.'
      });
    }

    const lockedSeats = updatedEvent.seats.filter((s) =>
      objectSeatIds.some((id) => id.equals(s._id))
    );

    if (lockedSeats.length !== objectSeatIds.length) {
      return res.status(404).json({ message: 'One or more seats were not found in this event' });
    }

    const io = req.app.get('io');
    if (io) {
      io.to(`event:${updatedEvent._id}`).emit('seats-updated', {
        eventId: updatedEvent._id,
        seats: updatedEvent.seats
      });
    }

    res.status(200).json({
      message: 'Seats locked for 5 minutes',
      lockExpiresAt,
      lockedSeats,
      totalAmount: lockedSeats.reduce((sum, s) => sum + s.price, 0)
    });
  } catch (error) {
    next(error);
  }
};

// POST /api/events/:id/release (Protected)
const releaseSeats = async (req, res, next) => {
  try {
    const { seatIds } = req.body;
    const filterIds = Array.isArray(seatIds) && seatIds.length > 0
      ? seatIds.map((id) => new mongoose.Types.ObjectId(id))
      : null;

    const arrayFilter = filterIds
      ? { 'target._id': { $in: filterIds }, 'target.status': 'locked', 'target.lockedBy': req.user._id }
      : { 'target.status': 'locked', 'target.lockedBy': req.user._id };

    const updatedEvent = await Event.findByIdAndUpdate(
      req.params.id,
      {
        $set: {
          'seats.$[target].status': 'available',
          'seats.$[target].lockedBy': null,
          'seats.$[target].lockExpiresAt': null
        }
      },
      {
        arrayFilters: [arrayFilter],
        new: true
      }
    );

    if (!updatedEvent) {
      return res.status(404).json({ message: 'Event not found' });
    }

    const io = req.app.get('io');
    if (io) {
      io.to(`event:${updatedEvent._id}`).emit('seats-updated', {
        eventId: updatedEvent._id,
        seats: updatedEvent.seats
      });
    }

    res.status(200).json({ message: 'Seats released', seats: updatedEvent.seats });
  } catch (error) {
    next(error);
  }
};

// GET /api/events/:id/attendees (Admin)
const getEventAttendees = async (req, res, next) => {
  try {
    const bookings = await Booking.find({
      event: req.params.id,
      status: { $in: ['confirmed', 'cancelled', 'refunded'] }
    })
      .populate('user', 'username email')
      .sort({ createdAt: -1 })
      .lean();

    res.status(200).json({ attendees: bookings });
  } catch (error) {
    next(error);
  }
};

// GET /api/events/promo-cards (Public)
const getActivePromoCards = async (_req, res, next) => {
  try {
    const now = new Date();
    const cards = await PromoCard.find({
      isActive: true,
      startDate: { $lte: now },
      $or: [{ expiryDate: null }, { expiryDate: { $gte: now } }]
    })
      .sort({ displayOrder: 1, createdAt: -1 })
      .lean();

    res.status(200).json({ cards });
  } catch (error) {
    next(error);
  }
};

// GET /api/events/:id/reviews (Public)
const getEventReviews = async (req, res, next) => {
  try {
    const reviews = await Review.find({ event: req.params.id })
      .populate('user', 'username fullName avatarUrl')
      .sort({ createdAt: -1 })
      .lean();

    const avgRating =
      reviews.length > 0
        ? Number((reviews.reduce((sum, r) => sum + r.rating, 0) / reviews.length).toFixed(1))
        : 0;

    res.status(200).json({ reviews, avgRating, count: reviews.length });
  } catch (error) {
    next(error);
  }
};

// POST /api/events/:id/reviews (Protected - verified attendees only)
const createEventReview = async (req, res, next) => {
  try {
    const { rating, comment } = req.body;
    const numRating = Number(rating);
    if (!numRating || numRating < 1 || numRating > 5) {
      return res.status(400).json({ message: 'Rating between 1 and 5 is required' });
    }

    const hasBooking = await Booking.exists({
      user: req.user._id,
      event: req.params.id,
      status: 'confirmed'
    });

    if (!hasBooking) {
      return res.status(403).json({ message: 'Only verified attendees with a confirmed booking can review' });
    }

    const review = await Review.findOneAndUpdate(
      { user: req.user._id, event: req.params.id },
      { rating: numRating, comment: comment || '' },
      { upsert: true, new: true, runValidators: true }
    ).populate('user', 'username fullName');

    res.status(201).json({ review });
  } catch (error) {
    next(error);
  }
};

module.exports = {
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
};
