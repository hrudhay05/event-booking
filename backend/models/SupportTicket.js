const mongoose = require('mongoose');

const supportTicketSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    subject: { type: String, required: true, trim: true },
    message: { type: String, required: true, trim: true },
    status: {
      type: String,
      enum: ['open', 'in_progress', 'resolved'],
      default: 'open'
    },
    adminReply: { type: String, default: '' },
    repliedAt: { type: Date, default: null }
  },
  { timestamps: true }
);

supportTicketSchema.index({ user: 1, createdAt: -1 });

module.exports = mongoose.model('SupportTicket', supportTicketSchema);
