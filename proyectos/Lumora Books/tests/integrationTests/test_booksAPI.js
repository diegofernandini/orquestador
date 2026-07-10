import request from 'supertest';
import booksRouter from '../../src/api/books';

describe('Books API Integration Tests', () => {
  let app;

  beforeEach(() => {
    const express = require('express');
    app = express();
    app.use(express.json());
    app.use('/api/books', booksRouter);
  });

  it('should return all books successfully', async () => {
    const response = await request(app)
      .get('/api/books')
      .expect(200);

    expect(response.body.data).toBeInstanceOf(Array);
  });

  it('should create a new book successfully', async () => {
    const response = await request(app)
      .post('/api/books')
      .send({ title: 'Test Book', author: 'Author Name', description: 'Description' })
      .expect(201);

    expect(response.body.title).toBe('Test Book');
  });
});
