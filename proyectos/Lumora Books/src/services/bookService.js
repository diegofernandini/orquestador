class BookService {
  constructor() {
    if (!BookService.instance) {
      this.bookModel = require('../models/BookModel');
      BookService.instance = this;
    }
    return BookService.instance;
  }

  async getAllBooks() {
    try {
      const books = await this.bookModel.find();
      return books;
    } catch (err) {
      throw new Error('Failed to fetch books from the database.');
    }
  }
}

const bookServiceInstance = new BookService();

module.exports = bookServiceInstance;
