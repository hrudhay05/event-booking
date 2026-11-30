const Event = require('../models/Event');

/**
 * Periodically releases expired seat locks and notifies connected clients
 * in the corresponding event room via Socket.IO.
 */
const releaseExpiredLocks = async (io) => {
  const now = new Date();
  const eventsWithExpiredLocks = await Event.find({
    seats: {
      $elemMatch: {
        status: 'locked',
        lockExpiresAt: { $lte: now }
      }
    }
  });

  for (const event of eventsWithExpiredLocks) {
    const releasedSeatIds = [];

    for (const seat of event.seats) {
      if (seat.status === 'locked' && seat.lockExpiresAt && seat.lockExpiresAt <= now) {
        seat.status = 'available';
        seat.lockedBy = null;
        seat.lockExpiresAt = null;
        releasedSeatIds.push(seat._id);
      }
    }

    if (releasedSeatIds.length > 0) {
      await event.save();
      if (io) {
        io.to(`event:${event._id}`).emit('seats-updated', {
          eventId: event._id,
          seats: event.seats
        });
      }
    }
  }
};

const startSeatLockCleaner = (io, intervalMs = 30000) => {
  const timer = setInterval(() => {
    releaseExpiredLocks(io).catch((err) => {
      console.error('Seat lock cleanup error:', err.message);
    });
  }, intervalMs);

  // Allow Node to exit cleanly if only this timer is active
  if (timer.unref) timer.unref();
  return timer;
};

module.exports = { releaseExpiredLocks, startSeatLockCleaner };
