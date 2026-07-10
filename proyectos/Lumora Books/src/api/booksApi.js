const bookService = require('../services/bookService');

async function getBooks(req, res) {
  try {
    const books = await bookService.getAllBooks();
    return res.status(200).json({ data: books });
  } catch (error) {
    return res.status(500).json({ error: 'Error fetching books' });
  }
}

module.exports = { getBooks };
