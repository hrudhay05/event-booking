const crypto = require('crypto');
const jwt = require('jsonwebtoken');
const User = require('../models/User');
const { sendOtpEmail } = require('../utils/emailService');

const isEmailOtpEnabled = () => process.env.ENABLE_EMAIL_OTP === 'true';

const hashOtp = (otp) => crypto.createHash('sha256').update(String(otp)).digest('hex');

const generateOtp = () => String(crypto.randomInt(100000, 999999));

const generateToken = (id) =>
  jwt.sign({ id }, process.env.JWT_SECRET, { expiresIn: '7d' });

const sendAuthResponse = (user, statusCode, res) => {
  const token = generateToken(user._id);
  const isProd = process.env.NODE_ENV === 'production';

  res.cookie('token', token, {
    httpOnly: true,
    secure: isProd,
    sameSite: isProd ? 'none' : 'lax',
    maxAge: 7 * 24 * 60 * 60 * 1000
  });

  res.status(statusCode).json({
    token,
    user: {
      id: user._id,
      username: user.username,
      email: user.email,
      role: user.role,
      isVerified: user.isVerified
    }
  });
};

// POST /api/auth/register
const register = async (req, res, next) => {
  try {
    const { username, email, password } = req.body;

    if (
      typeof username !== 'string' ||
      typeof email !== 'string' ||
      typeof password !== 'string' ||
      !username.trim() ||
      !email.trim() ||
      !password
    ) {
      return res.status(400).json({ message: 'Valid username, email, and password are required' });
    }

    const existingUser = await User.findOne({
      $or: [{ email: email.toLowerCase() }, { username: username.trim() }]
    });

    if (existingUser) {
      return res.status(409).json({ message: 'Username or email already in use' });
    }

    if (!isEmailOtpEnabled()) {
      const user = await User.create({
        username,
        email,
        password,
        isVerified: true
      });
      return sendAuthResponse(user, 201, res);
    }

    const otp = generateOtp();
    const user = await User.create({
      username,
      email,
      password,
      isVerified: false,
      otp: hashOtp(otp),
      otpExpires: new Date(Date.now() + 10 * 60 * 1000),
      otpPurpose: 'register'
    });

    await sendOtpEmail({ to: user.email, otp, purpose: 'register' });
    res.status(201).json({
      requiresOtp: true,
      message: 'OTP sent to your email. Please verify to complete registration.'
    });
  } catch (error) {
    next(error);
  }
};

// POST /api/auth/verify-otp
const verifyOtp = async (req, res, next) => {
  try {
    if (!isEmailOtpEnabled()) {
      return res.status(503).json({ message: 'Email OTP is currently paused.' });
    }

    const { email, otp } = req.body;
    if (!email || !otp) {
      return res.status(400).json({ message: 'Email and OTP are required' });
    }

    const user = await User.findOne({ email: email.toLowerCase() }).select(
      '+otp +otpExpires +otpPurpose'
    );

    if (
      !user ||
      user.otpPurpose !== 'register' ||
      !user.otpExpires ||
      user.otpExpires <= new Date() ||
      user.otp !== hashOtp(otp)
    ) {
      return res.status(400).json({ message: 'Invalid or expired OTP' });
    }

    user.isVerified = true;
    user.otp = undefined;
    user.otpExpires = undefined;
    user.otpPurpose = null;
    await user.save();

    sendAuthResponse(user, 200, res);
  } catch (error) {
    next(error);
  }
};

// POST /api/auth/forgot-password
const forgotPassword = async (req, res, next) => {
  try {
    if (!isEmailOtpEnabled()) {
      return res.status(503).json({
        message: 'Forgot Password via Email OTP is currently paused. Set ENABLE_EMAIL_OTP=true in .env to enable it.'
      });
    }

    const { email } = req.body;
    if (!email) {
      return res.status(400).json({ message: 'Email is required' });
    }

    const user = await User.findOne({ email: email.toLowerCase() });
    if (!user) {
      return res.status(200).json({ message: 'If that email exists, a reset OTP has been sent.' });
    }

    const otp = generateOtp();
    user.otp = hashOtp(otp);
    user.otpExpires = new Date(Date.now() + 10 * 60 * 1000);
    user.otpPurpose = 'reset';
    await user.save();

    await sendOtpEmail({ to: user.email, otp, purpose: 'reset' });
    res.status(200).json({ message: 'Password reset OTP sent to your email.' });
  } catch (error) {
    next(error);
  }
};

// POST /api/auth/reset-password
const resetPassword = async (req, res, next) => {
  try {
    if (!isEmailOtpEnabled()) {
      return res.status(503).json({
        message: 'Password reset via Email OTP is currently paused.'
      });
    }

    const { email, otp, newPassword } = req.body;
    if (!email || !otp || !newPassword) {
      return res.status(400).json({ message: 'Email, OTP, and new password are required' });
    }

    const user = await User.findOne({ email: email.toLowerCase() }).select(
      '+otp +otpExpires +otpPurpose'
    );

    if (
      !user ||
      user.otpPurpose !== 'reset' ||
      !user.otpExpires ||
      user.otpExpires <= new Date() ||
      user.otp !== hashOtp(otp)
    ) {
      return res.status(400).json({ message: 'Invalid or expired reset OTP' });
    }

    user.password = newPassword;
    user.otp = undefined;
    user.otpExpires = undefined;
    user.otpPurpose = null;
    await user.save();

    res.status(200).json({ message: 'Password reset successful. Please sign in.' });
  } catch (error) {
    next(error);
  }
};

// POST /api/auth/login
const login = async (req, res, next) => {
  try {
    const { email, password } = req.body;

    if (typeof email !== 'string' || typeof password !== 'string' || !email.trim() || !password) {
      return res.status(400).json({ message: 'Valid email and password are required' });
    }

    const user = await User.findOne({ email: email.toLowerCase() }).select('+password');

    if (!user || !(await user.comparePassword(password))) {
      return res.status(401).json({ message: 'Invalid email or password' });
    }

    if (isEmailOtpEnabled() && !user.isVerified) {
      return res.status(403).json({ message: 'Please verify your email OTP before logging in.' });
    }

    sendAuthResponse(user, 200, res);
  } catch (error) {
    next(error);
  }
};

// POST /api/auth/logout
const logout = (_req, res) => {
  const isProd = process.env.NODE_ENV === 'production';

  res.clearCookie('token', {
    httpOnly: true,
    secure: isProd,
    sameSite: isProd ? 'none' : 'lax'
  });

  res.status(200).json({ message: 'Logged out successfully' });
};

// GET /api/auth/me
const getMe = (req, res) => {
  res.status(200).json({
    user: {
      id: req.user._id,
      username: req.user.username,
      email: req.user.email,
      role: req.user.role,
      isVerified: req.user.isVerified
    }
  });
};

module.exports = {
  register,
  verifyOtp,
  forgotPassword,
  resetPassword,
  login,
  logout,
  getMe
};
