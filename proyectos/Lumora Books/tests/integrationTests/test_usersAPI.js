import request from 'supertest';
import usersRouter from '../../src/api/users';

describe('Users API Integration Tests', () => {
  let app;

  beforeEach(() => {
    const express = require('express');
    app = express();
    app.use(express.json());
    app.use('/api/users', usersRouter);
  });

  it('should return all users successfully', async () => {
    const response = await request(app)
      .get('/api/users')
      .expect(200);

    expect(response.body.data).toBeInstanceOf(Array);
  });

  it('should create a new user successfully', async () => {
    const response = await request(app)
      .post('/api/users')
      .send({ name: 'Test User', email: 'test@example.com' })
      .expect(201);

    expect(response.body.name).toBe('Test User');
  });
});
