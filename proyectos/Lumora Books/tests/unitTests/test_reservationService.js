import ReservationService from '../../src/services/reservationService';

describe('Reservation Service', () => {
  let reservationService;

  beforeEach(() => {
    global.fetch = jest.fn();
    reservationService = new ReservationService();
  });

  it('should fetch all reservations successfully', async () => {
    global.fetch.mockResolvedValue({
      ok: true,
      json: () => Promise.resolve({ data: [{ id: '1', bookTitle: 'Test' }] })
    });
    
    const result = await reservationService.getReservations();

    expect(fetch).toHaveBeenCalledWith('/api/reservations');
    expect(result.data.length).toBe(1);
  });

  it('should fail to add a reservation if the API returns an error status', async () => {
    global.fetch.mockResolvedValue({ ok: false, statusText: 'Error' });

    try {
      await reservationService.addReservation({});
    } catch (error) {
      expect(error.message).toBe('Failed to create reservation.');
    }
  });
});
