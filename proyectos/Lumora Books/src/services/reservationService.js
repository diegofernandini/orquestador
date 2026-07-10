class ReservationService {
  constructor() {
    if (!ReservationService.instance) {
      this.reservationModel = require('../models/ReservationModel');
      ReservationService.instance = this;
    }
    return ReservationService.instance;
  }

  async createReservation(reservationData) {
    try {
      const reservation = new this.reservationModel(reservationData);
      await reservation.save();
      return reservation;
    } catch (error) {
      throw new Error('Error creating reservation.');
    }
  }
}

const reservationServiceInstance = new ReservationService();
module.exports = reservationServiceInstance;
