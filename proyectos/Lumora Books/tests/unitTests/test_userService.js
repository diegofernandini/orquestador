import UserService from '../../src/services/userService';

describe('User Service', () => {
  let userService;

  beforeEach(() => {
    global.fetch = jest.fn();
    userService = new UserService();
  });

  it('should fetch all users successfully', async () => {
    global.fetch.mockResolvedValue({
      ok: true,
      json: () => Promise.resolve({ data: [{ id: '1', name: 'Test' }] })
    });
    
    const result = await userService.getUsers();

    expect(fetch).toHaveBeenCalledWith('/api/users');
    expect(result.data.length).toBe(1);
  });

  it('should fail to add a user if the API returns an error status', async () => {
    global.fetch.mockResolvedValue({ ok: false, statusText: 'Error' });

    try {
      await userService.addUser({});
    } catch (error) {
      expect(error.message).toBe('Failed to create user.');
    }
  });
});
