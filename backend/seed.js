const dotenv = require('dotenv');
const mongoose = require('mongoose');
const connectDB = require('./config/db');
const User = require('./models/User');
const Event = require('./models/Event');

dotenv.config();

const buildSeats = (rows, cols, pricing) => {
  const seats = [];
  for (let r = 0; r < rows; r += 1) {
    const rowLabel = String.fromCharCode(65 + r);
    const tier = r === 0 ? 'VIP' : r <= Math.floor(rows / 2) ? 'Premium' : 'Regular';
    const price = pricing[tier];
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

const seedData = async () => {
  await connectDB();

  await User.deleteMany({});
  await Event.deleteMany({});

  const admin = await User.create({
    username: 'admin',
    email: 'admin@eventbook.com',
    password: 'password123',
    role: 'admin',
    isVerified: true
  });

  await User.create({
    username: 'demo_user',
    email: 'user@eventbook.com',
    password: 'password123',
    role: 'user',
    isVerified: true
  });

  await User.create({
    username: 'checkin_staff',
    email: 'staff@eventbook.com',
    password: 'password123',
    role: 'checkin_staff',
    isVerified: true
  });

  const sampleEvents = [
    {
      title: 'Neon Nights Live Concert',
      description: 'An electrifying evening of synth-pop and live electronic music under the stars.',
      category: 'Concert',
      venue: 'Palace Grounds Arena',
      city: 'Bengaluru',
      date: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
      imageUrl: 'https://images.unsplash.com/photo-1501281668745-f7f57925c3b4?w=900',
      organizer: admin._id,
      bookingType: 'seated',
      rows: 5,
      cols: 8,
      seats: buildSeats(5, 8, { VIP: 1999, Premium: 1199, Regular: 699 })
    },
    {
      title: 'FutureStack Tech Summit',
      description: 'Full-day developer conference covering AI, Cloud Architecture, and Modern Web.',
      category: 'Conference',
      venue: 'HICC Convention Center',
      city: 'Hyderabad',
      date: new Date(Date.now() + 14 * 24 * 60 * 60 * 1000),
      imageUrl: 'https://images.unsplash.com/photo-1540575467063-178a50c2df87?w=900',
      organizer: admin._id,
      bookingType: 'general',
      totalTickets: 120,
      availableTickets: 120,
      ticketPrice: 899,
      seats: []
    },
    {
      title: 'Midnight Stand-Up Special',
      description: 'Back-to-back sets from India’s sharpest stand-up comedians.',
      category: 'Comedy',
      venue: 'Canvas Laugh Club',
      city: 'Mumbai',
      date: new Date(Date.now() + 5 * 24 * 60 * 60 * 1000),
      imageUrl: 'https://images.unsplash.com/photo-1585699324551-f6c309eedeca?w=900',
      organizer: admin._id,
      bookingType: 'seated',
      rows: 4,
      cols: 6,
      seats: buildSeats(4, 6, { VIP: 1299, Premium: 799, Regular: 499 })
    },
    {
      title: 'UI/UX & React Design Workshop',
      description: 'Hands-on weekend bootcamp for building fast, accessible web apps.',
      category: 'Workshop',
      venue: '91Springboard Hub',
      city: 'Delhi',
      date: new Date(Date.now() + 21 * 24 * 60 * 60 * 1000),
      imageUrl: 'https://images.unsplash.com/photo-1515187029135-18ee286d815b?w=900',
      organizer: admin._id,
      bookingType: 'general',
      totalTickets: 60,
      availableTickets: 60,
      ticketPrice: 599,
      seats: []
    }
  ];

  await Event.insertMany(sampleEvents);

  console.log('Seeded admin (admin@eventbook.com / password123), user (user@eventbook.com / password123), and 4 events.');
  await mongoose.disconnect();
};

seedData().catch((err) => {
  console.error('Seed error:', err);
  process.exit(1);
});
