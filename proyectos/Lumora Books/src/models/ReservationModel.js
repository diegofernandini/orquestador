const mongoose = require('mongoose');

const reservationSchema = new mongoose.Schema({
  userId: { type: mongoose.Types.ObjectId, ref: 'User' },
  bookId: { type: mongoose.Types.ObjectId, ref: 'Book' },
  reservedAt: { type: Date, default: Date.now }
});

module.exports = mongoose.model('Reservation', reservationSchema);
