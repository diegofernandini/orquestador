import request from 'supertest';
import reservationsRouter from '../../src/api/reservations';

describe('Reservations API Integration Tests', () => {
  let app;

  beforeEach(() => {
    const express = require('express');
    app = express();
    app.use(express.json());
    app.use('/api/reservations', reservationsRouter);
  });

  it('should return all reservations successfully', async () => {
    const response = await request(app)
      .get('/api/reservations')
      .expect(200);

    expect(response.body.data).toBeInstanceOf(Array);
  });

  it('should create a new reservation successfully', async () => {
    const response = await request(app)
      .post('/api/reservations')
      .send({ bookTitle: 'Test Book', userName: 'User Name', dateReserved: 'Today' })
      .expect(201);

    expect(response.body.bookTitle).toBe('Test Book');
  });
});
