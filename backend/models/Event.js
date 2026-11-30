const mongoose = require('mongoose');

const seatSchema = new mongoose.Schema({
  seatNumber: {
    type: String,
    required: true,
    trim: true
  },
  row: {
    type: String,
    required: true,
    trim: true
  },
  col: {
    type: Number,
    required: true
  },
  tier: {
    type: String,
    enum: ['VIP', 'Premium', 'Regular'],
    default: 'Regular'
  },
  price: {
    type: Number,
    required: true,
    min: 0
  },
  status: {
    type: String,
    enum: ['available', 'locked', 'booked'],
    default: 'available'
  },
  lockedBy: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    default: null
  },
  lockExpiresAt: {
    type: Date,
    default: null
  }
});

const eventSchema = new mongoose.Schema(
  {
    title: {
      type: String,
      required: [true, 'Event title is required'],
      trim: true
    },
    description: {
      type: String,
      required: [true, 'Event description is required'],
      trim: true
    },
    category: {
      type: String,
      enum: ['Concert', 'Conference', 'Workshop', 'Sports', 'Theater', 'Comedy', 'Other'],
      default: 'Other'
    },
    venue: {
      type: String,
      required: [true, 'Venue is required'],
      trim: true
    },
    city: {
      type: String,
      required: [true, 'City is required'],
      trim: true
    },
    date: {
      type: Date,
      required: [true, 'Event date is required']
    },
    endDate: {
      type: Date,
      default: null
    },
    imageUrl: {
      type: String,
      default: ''
    },
    organizer: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true
    },
    status: {
      type: String,
      enum: ['draft', 'published', 'cancelled'],
      default: 'published'
    },
    isFeatured: {
      type: Boolean,
      default: false
    },
    showtime: {
      type: String,
      default: ''
    },
    bookingType: {
      type: String,
      enum: ['seated', 'general'],
      default: 'seated'
    },
    totalTickets: {
      type: Number,
      default: 0,
      min: 0
    },
    availableTickets: {
      type: Number,
      default: 0,
      min: 0
    },
    ticketPrice: {
      type: Number,
      default: 0,
      min: 0
    },
    rows: {
      type: Number,
      default: 5
    },
    cols: {
      type: Number,
      default: 8
    },
    seats: [seatSchema]
  },
  { timestamps: true }
);

eventSchema.index({ category: 1, city: 1, date: 1, status: 1 });
eventSchema.index({ isFeatured: 1, status: 1, date: 1 });
eventSchema.index({ title: 'text', description: 'text', venue: 'text', city: 'text' });

module.exports = mongoose.model('Event', eventSchema);
