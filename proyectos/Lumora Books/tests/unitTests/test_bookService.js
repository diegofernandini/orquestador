import BookService from '../../src/services/bookService';

describe('Book Service', () => {
  let bookService;

  beforeEach(() => {
    global.fetch = jest.fn();
    bookService = new BookService();
  });

  it('should fetch all books successfully', async () => {
    global.fetch.mockResolvedValue({
      ok: true,
      json: () => Promise.resolve({ data: [{ id: '1', title: 'Test' }] })
    });
    
    const result = await bookService.getBooks();

    expect(fetch).toHaveBeenCalledWith('/api/books');
    expect(result.data.length).toBe(1);
  });

  it('should fail to add a book if the API returns an error status', async () => {
    global.fetch.mockResolvedValue({ ok: false, statusText: 'Error' });

    try {
      await bookService.addBook({});
    } catch (error) {
      expect(error.message).toBe('Failed to create book.');
    }
  });
});
