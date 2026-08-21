import React, { useState, useEffect } from 'react';
import BookCard from '../components/BookCard';

export default function Home() {
  const [books, setBooks] = useState([]);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    // Simulate API call
    const fetchBooks = async () => {
      setIsLoading(true);
      // In real app: await api.get('/api/books')
      const mockBooks = [
        {
          id: 1,
          title: "The Silent Patient",
          author: "Alex Michaelides",
          coverImage: "https://example.com/silent-patient.jpg",
          rating: 4.7,
          price: "$18.99",
          accessibilitySummary: "Book cover of The Silent Patient by Alex Michaelides, available for purchase"
        },
        {
          id: 2,
          title: "Becoming",
          author: "Michelle Obama",
          coverImage: "https://example.com/becoming.jpg",
          rating: 4.5,
          price: "$15.99",
          accessibilitySummary: "Book cover of Becoming by Michelle Obama, available for purchase"
        },
        {
          id: 3,
          title: "The Midnight Library",
          author: "Matt Haig",
          coverImage: "https://example.com/midnight-library.jpg",
          rating: 4.3,
          price: "$14.99",
          accessibilitySummary: "Book cover of The Midnight Library by Matt Haig, available for purchase"
        }
      ];
      setBooks(mockBooks);
      setIsLoading(false);
    };

    fetchBooks();
  }, []);

  return (
    <div className="home-page">
      <h1 className="page-title" aria-level={1}>Discover Your Next Read</h1>
      
      {isLoading ? (
        <div className="loading-spinner" aria-live="polite">
          Loading books...
        </div>
      ) : (
        <div className="book-grid">
          {books.map(book => (
            <BookCard 
              key={book.id} 
              {...book} 
            />
          ))}
        </div>
      )}
    </div>
  );
}
