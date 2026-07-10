import React from 'react';

const ReservationList = ({ reservations }) => {
  return (
    <div>
      {reservations.map(reservation => (
        <div key={reservation.id}>
          <h3>Book Title: {reservation.bookTitle}</h3>
          <p>User Name: {reservation.userName}</p>
          <p>Date Reserved: {reservation.dateReserved}</p>
        </div>
      ))}
    </div>
  );
};

export default ReservationList;
