const mongoose = require('mongoose');

const promoCardSchema = new mongoose.Schema(
  {
    title: { type: String, required: true, trim: true },
    description: { type: String, default: '', trim: true },
    imageUrl: { type: String, required: true, trim: true },
    redirectUrl: { type: String, default: '/', trim: true },
    startDate: { type: Date, default: Date.now },
    expiryDate: { type: Date, default: null },
    displayOrder: { type: Number, default: 0 },
    isActive: { type: Boolean, default: true }
  },
  { timestamps: true }
);

promoCardSchema.index({ isActive: 1, displayOrder: 1 });

module.exports = mongoose.model('PromoCard', promoCardSchema);
