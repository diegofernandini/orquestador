import express from 'express';
const router = express.Router();

let books = [];

router.get('/', (req, res) => {
  res.status(200).json({ data: books });
});

router.post('/', (req, res) => {
  const { title, author, description } = req.body;
  const id = Date.now().toString(); // Simulate unique ID generation.
  const newBook = { id, title, author, description };
  books.push(newBook);
  res.status(201).json(newBook);
});

export default router;
