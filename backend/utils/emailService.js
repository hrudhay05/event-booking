const nodemailer = require('nodemailer');

const isSmtpConfigured = () =>
  Boolean(
    process.env.SMTP_USER &&
      process.env.SMTP_PASS &&
      !process.env.SMTP_USER.includes('your_email') &&
      !process.env.SMTP_PASS.includes('your_')
  );

const createTransporter = () =>
  nodemailer.createTransport({
    host: process.env.SMTP_HOST || 'smtp.gmail.com',
    port: Number(process.env.SMTP_PORT || 587),
    secure: false,
    auth: {
      user: process.env.SMTP_USER,
      pass: process.env.SMTP_PASS
    }
  });

const sendTicketEmail = async ({ to, username, event, booking }) => {
  if (!isSmtpConfigured()) {
    console.log(`[Email skipped - SMTP not configured] Ticket confirmation for ${to} (${booking.qrToken})`);
    return;
  }

  const transporter = createTransporter();
  const seatList = booking.seats.map((s) => `${s.seatNumber} (${s.tier})`).join(', ');

  await transporter.sendMail({
    from: `"EventBook" <${process.env.SMTP_USER}>`,
    to,
    subject: `Your Tickets for ${event.title}`,
    html: `
      <h2>Booking Confirmed!</h2>
      <p>Hi ${username},</p>
      <p>Your tickets for <strong>${event.title}</strong> are confirmed.</p>
      <ul>
        <li><strong>Venue:</strong> ${event.venue}, ${event.city}</li>
        <li><strong>Date:</strong> ${new Date(event.date).toLocaleString()}</li>
        <li><strong>Seats:</strong> ${seatList}</li>
        <li><strong>Total Paid:</strong> ₹${booking.totalAmount}</li>
        <li><strong>Ticket Code:</strong> ${booking.qrToken}</li>
      </ul>
      <p>Show your QR code in the EventBook app at the venue entrance.</p>
    `
  });
};

const sendWaitlistNotification = async ({ to, event }) => {
  if (!isSmtpConfigured()) {
    console.log(`[Email skipped - SMTP not configured] Waitlist alert for ${to} (${event.title})`);
    return;
  }

  const transporter = createTransporter();
  await transporter.sendMail({
    from: `"EventBook" <${process.env.SMTP_USER}>`,
    to,
    subject: `Seats Available Now: ${event.title}`,
    html: `
      <h2>Good news!</h2>
      <p>Seats just opened up for <strong>${event.title}</strong> at ${event.venue}, ${event.city}.</p>
      <p>Visit EventBook now to grab your seats before they sell out again.</p>
    `
  });
};

const sendOtpEmail = async ({ to, otp, purpose }) => {
  if (!isSmtpConfigured()) {
    console.log(`[Email skipped - SMTP not configured] OTP (${purpose}) for ${to}: ${otp}`);
    return;
  }

  const label = purpose === 'reset' ? 'Password Reset' : 'Account Verification';
  const transporter = createTransporter();
  await transporter.sendMail({
    from: `"EventBook" <${process.env.SMTP_USER}>`,
    to,
    subject: `EventBook ${label} OTP`,
    html: `
      <h2>${label}</h2>
      <p>Your one-time verification code is:</p>
      <h1 style="letter-spacing: 6px;">${otp}</h1>
      <p>This code expires in 10 minutes. Never share it with anyone.</p>
    `
  });
};

module.exports = { sendTicketEmail, sendWaitlistNotification, sendOtpEmail };
