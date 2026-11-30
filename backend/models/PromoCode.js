const mongoose = require('mongoose');

const promoCodeSchema = new mongoose.Schema(
  {
    code: {
      type: String,
      required: [true, 'Promo code is required'],
      unique: true,
      uppercase: true,
      trim: true
    },
    discountType: {
      type: String,
      enum: ['percent', 'flat'],
      required: true
    },
    discountValue: {
      type: Number,
      required: true,
      min: 1
    },
    maxDiscount: {
      type: Number,
      default: null // Optional cap for percentage discounts (e.g., 20% off up to ₹300)
    },
    minOrderAmount: {
      type: Number,
      default: 0
    },
    maxUses: {
      type: Number,
      default: 100
    },
    maxUsesPerUser: {
      type: Number,
      default: 1
    },
    usedCount: {
      type: Number,
      default: 0
    },
    expiresAt: {
      type: Date,
      required: true
    },
    isActive: {
      type: Boolean,
      default: true
    }
  },
  { timestamps: true }
);

module.exports = mongoose.model('PromoCode', promoCodeSchema);
