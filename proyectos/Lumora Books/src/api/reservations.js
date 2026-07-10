import express from 'express';
const router = express.Router();

let reservations = [];

router.get('/', (req, res) => {
  res.status(200).json({ data: reservations });
});

router.post('/', (req, res) => {
  const { bookTitle, userName, dateReserved } = req.body;
  const id = Date.now().toString(); // Simulate unique ID generation.
  const newReservation = { id, bookTitle, userName, dateReserved };
  reservations.push(newReservation);
  res.status(201).json(newReservation);
});

export default router;
