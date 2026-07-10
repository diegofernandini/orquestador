import express from 'express';
const router = express.Router();

let users = [];

router.get('/', (req, res) => {
  res.status(200).json({ data: users });
});

router.post('/', (req, res) => {
  const { name, email } = req.body;
  const id = Date.now().toString(); // Simulate unique ID generation.
  const newUser = { id, name, email };
  users.push(newUser);
  res.status(201).json(newUser);
});

export default router;
