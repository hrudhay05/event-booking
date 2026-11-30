/**
 * In-memory FIFO Virtual Waiting Room per event.
 * Limits simultaneous active booking sessions (`QUEUE_MAX_ACTIVE`) and
 * admits queued users automatically in First-Come, First-Served order.
 */
const rooms = new Map();

const getMaxActive = () => Math.max(1, Number(process.env.QUEUE_MAX_ACTIVE || 20));

const getRoom = (eventId) => {
  const key = String(eventId);
  if (!rooms.has(key)) {
    rooms.set(key, { active: new Set(), queue: [] });
  }
  return rooms.get(key);
};

const notifyQueuePositions = (io, room) => {
  room.queue.forEach((sid, idx) => {
    io.to(sid).emit('queue-status', {
      admitted: false,
      position: idx + 1,
      totalWaiting: room.queue.length,
      activeCount: room.active.size
    });
  });
};

const enterWaitingRoom = (io, eventId, socketId) => {
  const room = getRoom(eventId);
  const maxActive = getMaxActive();

  if (room.active.has(socketId) || room.active.size < maxActive) {
    room.active.add(socketId);
    io.to(socketId).emit('queue-status', {
      admitted: true,
      position: 0,
      totalWaiting: room.queue.length,
      activeCount: room.active.size
    });
    return;
  }

  if (!room.queue.includes(socketId)) {
    room.queue.push(socketId);
  }
  notifyQueuePositions(io, room);
};

const leaveWaitingRoom = (io, eventId, socketId) => {
  const key = String(eventId);
  const room = rooms.get(key);
  if (!room) return;

  room.active.delete(socketId);
  room.queue = room.queue.filter((sid) => sid !== socketId);

  const maxActive = getMaxActive();
  while (room.active.size < maxActive && room.queue.length > 0) {
    const nextSocketId = room.queue.shift();
    room.active.add(nextSocketId);
    io.to(nextSocketId).emit('queue-status', {
      admitted: true,
      position: 0,
      totalWaiting: room.queue.length,
      activeCount: room.active.size
    });
  }

  notifyQueuePositions(io, room);
  if (room.active.size === 0 && room.queue.length === 0) {
    rooms.delete(key);
  }
};

const leaveAllWaitingRooms = (io, socketId) => {
  for (const eventId of Array.from(rooms.keys())) {
    leaveWaitingRoom(io, eventId, socketId);
  }
};

module.exports = { enterWaitingRoom, leaveWaitingRoom, leaveAllWaitingRooms };
